from datetime import datetime, timedelta, timezone
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import MagicMock, patch
import urllib.error
import zipfile

from package import package
import runner
from runner import Deploy, Host, atomic_json, dry_run, pull
from verify import (CI_JOB, CI_STEPS, GITHUB_ACTIONS_APP_ID, MAIN_RULES, MARKER,
                    OWNER_ID, PR_GATE, REPO, REPO_ID, WORKFLOW, GitHub, Pin, Rejected,
                    archive_bytes, verify_code_only,
                    verified_payload, verify_run)

PREVIOUS = "a" * 40
HEAD = "b" * 40
POLICY = Pin(12, "c" * 40, 45, "d" * 40, "e" * 40)
RUN = 50


def zip_bytes(**files):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for path, data in files.items():
            z.writestr(path, data)
    return out.getvalue()


def website(path, sha):
    (path / "public/assets").mkdir(parents=True)
    (path / "server").mkdir()
    (path / "server/index.mjs").write_text("export default {};\n")
    (path / "public/assets/index-deadbeef.js").write_text("console.log('fixture');")
    (path / "public" / MARKER).write_text(sha + "\n")
    (path / "nitro.json").write_text('{"preset":"node-server"}')


def bundle(path):
    source = path / ".output"
    website(source, HEAD)
    stage = path / "build"
    package(HEAD, stage, source)
    return zip_bytes(**{p.name: p.read_bytes() for p in stage.iterdir()})


class API:
    def __init__(self, artifact):
        now = datetime.now(timezone.utc)
        self.now = now
        self.created = (now - timedelta(minutes=4)).isoformat().replace("+00:00", "Z")
        expires = (now + timedelta(hours=4)).isoformat().replace("+00:00", "Z")
        self.branch = {"ref": "refs/heads/main", "object": {"type": "commit", "sha": HEAD}}
        self.workflow = {"type": "file", "path": WORKFLOW, "sha": POLICY.workflow_blob_sha}
        self.ops = [{"type": "dir", "path": "ops/trusted-release", "sha": POLICY.helper_tree_sha}]
        self.run = {"id": RUN, "event": "push", "head_sha": HEAD, "head_branch": "main",
                    "run_attempt": 1, "workflow_id": POLICY.workflow_id, "path": WORKFLOW,
                    "status": "completed", "conclusion": "success", "repository": {"id": REPO_ID},
                    "head_repository": {"id": REPO_ID}, "actor": {"id": OWNER_ID},
                    "triggering_actor": {"id": OWNER_ID}, "created_at": self.created}
        self.repo = {"id": REPO_ID, "owner": {"id": OWNER_ID}, "default_branch": "main"}
        self.protected = {"name": "main", "protected": True, "commit": {"sha": HEAD}}
        origin = {"ruleset_id": POLICY.main_ruleset_id, "ruleset_source_type": "Repository",
                  "ruleset_source": REPO}
        self.rules = [{"type": kind, **origin} for kind in sorted(MAIN_RULES)] + [
            {"type": "required_status_checks", **origin, "parameters": {
                "strict_required_status_checks_policy": True, "do_not_enforce_on_create": False,
                "required_status_checks": [{"context": PR_GATE, "integration_id": GITHUB_ACTIONS_APP_ID}],
            }},
        ]
        self.pr = {"number": 630, "state": "closed", "merged": True, "merged_at": self.created,
                   "merge_commit_sha": HEAD, "merged_by": {"id": OWNER_ID},
                   "head": {"repo": {"id": REPO_ID}},
                   "base": {"ref": "main", "repo": {"id": REPO_ID}}}
        self.associated = [self.pr.copy()]
        self.job = {"id": 61, "run_id": RUN, "head_sha": HEAD, "name": CI_JOB,
                    "status": "completed", "conclusion": "success",
                    "steps": [{"name": name, "status": "completed", "conclusion": "success"}
                              for name in CI_STEPS]}
        self.jobs = [self.job, {**self.job, "id": 62, "name": PR_GATE, "conclusion": "skipped"}]
        self.payloads = {51: artifact}
        self.files = [{"name": "xreels-web-" + HEAD, "expired": False, "id": 51, "expires_at": expires,
                       "created_at": self.created, "digest": "sha256:" + hashlib.sha256(artifact).hexdigest(),
                       "size_in_bytes": len(artifact), "workflow_run": {
                           "id": RUN, "head_sha": HEAD, "head_branch": "main",
                           "repository_id": REPO_ID, "head_repository_id": REPO_ID}}]
        self.diff = {"status": "ahead", "merge_base_commit": {"sha": PREVIOUS}, "files": [{"filename": "src/index.ts"}]}
        self.zips = []

    def json(self, suffix):
        if suffix == "/git/ref/heads/main":
            return self.branch
        if suffix == f"/contents/{WORKFLOW}?ref={HEAD}":
            return self.workflow
        if suffix == f"/contents/ops?ref={HEAD}":
            return self.ops
        if suffix == f"/actions/runs/{RUN}":
            return self.run
        if suffix == "":
            return self.repo
        if suffix == "/branches/main":
            return self.protected
        if suffix == "/rules/branches/main?per_page=100":
            return self.rules
        if suffix == f"/actions/runs/{RUN}/attempts/1/jobs?per_page=100":
            return {"total_count": len(self.jobs), "jobs": self.jobs}
        if suffix == f"/actions/runs/{RUN}/artifacts?per_page=100":
            return {"total_count": len(self.files), "artifacts": self.files}
        if suffix == f"/compare/{PREVIOUS}...{HEAD}":
            return self.diff
        if suffix.startswith("/actions/workflows/"):
            return {"workflow_runs": [self.run]}
        raise AssertionError(suffix)

    def public_json(self, suffix):
        if suffix == f"/commits/{HEAD}/pulls?per_page=100":
            return self.associated
        if suffix == "/pulls/630":
            return self.pr
        raise AssertionError(suffix)

    def zip(self, artifact_id, max_bytes):
        self.zips.append(artifact_id)
        return self.payloads[artifact_id]


class FakeHost:
    def __init__(self, bad=False):
        self.activations = 0
        self.bad = bad

    def check_runtime(self):
        pass

    def activate(self):
        self.activations += 1

    def healthy(self, sha, release):
        if sha == HEAD and self.bad:
            raise Rejected("fixture candidate unhealthy")
        if (release / "public" / MARKER).read_text() != sha + "\n":
            raise Rejected("fixture wrong version")


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="xreels-test-deploy-")
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.archive = bundle(self.root)
        self.api = API(self.archive)

    def test_manual_dry_run_no_host_state_and_cannot_authorize_deploy(self):
        self.api.run["event"] = "workflow_dispatch"
        self.api.protected["protected"] = False
        original = set(self.root.rglob("*"))
        with patch.object(runner.subprocess, "run", side_effect=AssertionError("dry run must not run Docker")), \
             patch.object(runner.Deploy, "apply", side_effect=AssertionError("dry run must not write deploy state")):
            self.assertEqual(dry_run(self.api, POLICY, RUN),
                             {"state": "verified_dry_run", "sha": HEAD, "run": RUN})
        self.assertEqual(self.api.zips, [51])
        self.assertEqual(set(self.root.rglob("*")), original)
        with self.assertRaisesRegex(Rejected, "manual dispatch is dry-run only"):
            verify_run(self.api, POLICY, RUN, live=True)

    def test_rejects_untrusted_sha_fork_workflow_and_rerun(self):
        run = self.api.run.copy()
        for key, invalid in {"head_sha": HEAD + "; id", "head_branch": "pull/1/merge",
                             "event": "pull_request_target", "path": ".github/workflows/other.yml",
                             "workflow_id": 666, "head_repository": {"id": 666},
                             "repository": {"id": 666}, "actor": {"id": 666},
                             "triggering_actor": {"id": 666}, "run_attempt": 2,
                             "conclusion": "failure", "created_at": "2022-01-01T00:00:00Z"}.items():
            self.api.run = {**run, key: invalid}
            with self.subTest(key=key), self.assertRaises(Rejected):
                verify_run(self.api, POLICY, RUN, live=True)
        self.api.run = run
        self.api.branch["object"]["sha"] = PREVIOUS
        with self.assertRaisesRegex(Rejected, "not current main"):
            verify_run(self.api, POLICY, RUN, live=True)
        self.api.branch["object"]["sha"] = HEAD
        self.api.workflow["sha"] = "d" * 40
        with self.assertRaisesRegex(Rejected, "not registered"):
            verify_run(self.api, POLICY, RUN, live=True)
        self.assertEqual(self.api.zips, [])

    def test_rejects_wrong_protection_pr_or_exact_ci(self):
        original_rules = self.api.rules
        for rules in ([], original_rules[:-1], [{**r, "ruleset_id": 666} for r in original_rules],
                      original_rules[:-1] + [{**original_rules[-1], "parameters": {
                          "strict_required_status_checks_policy": True,
                          "required_status_checks": [{"context": PR_GATE, "integration_id": 666}]}}]):
            self.api.rules = rules
            with self.subTest(rules=rules), self.assertRaisesRegex(Rejected, "registered active"):
                verify_run(self.api, POLICY, RUN, live=True)
        self.api.rules = original_rules
        self.api.protected["protected"] = False
        with self.assertRaisesRegex(Rejected, "unprotected"):
            verify_run(self.api, POLICY, RUN, live=True)
        self.api.protected["protected"] = True
        self.api.repo["default_branch"] = "other"
        with self.assertRaisesRegex(Rejected, "repository default"):
            verify_run(self.api, POLICY, RUN, live=True)
        self.api.repo["default_branch"] = "main"
        self.api.associated = []
        with self.assertRaisesRegex(Rejected, "associated pull request"):
            verify_run(self.api, POLICY, RUN, live=True)
        self.api.associated = [self.api.pr.copy()]
        pr = self.api.pr.copy()
        for key, value in (("merged", False), ("merge_commit_sha", PREVIOUS), ("merged_by", {"id": 666}),
                           ("base", {"ref": "other", "repo": {"id": REPO_ID}}),
                           ("head", {"repo": {"id": 666}}), ("number", 777)):
            self.api.pr = {**pr, key: value}
            with self.subTest(key=key), self.assertRaisesRegex(Rejected, "registered owner"):
                verify_run(self.api, POLICY, RUN, live=True)
        self.api.pr = pr
        job = self.api.job.copy()
        skip = self.api.jobs[1]
        for edit in ({"head_sha": PREVIOUS}, {"conclusion": "failure"}, {"name": "other"},
                     {"steps": [item for item in job["steps"] if item["name"] != "Typecheck and test web"]},
                     {"steps": [{**item, "conclusion": "skipped"} for item in job["steps"]]}):
            self.api.jobs = [{**job, **edit}, skip]
            with self.subTest(edit=edit), self.assertRaisesRegex(Rejected, "CI"):
                verify_run(self.api, POLICY, RUN, live=True)
        for jobs in ([job, {**skip, "conclusion": "success"}], [job, job],
                     [job, skip, {**skip, "name": "another"}], [skip]):
            self.api.jobs = jobs
            with self.subTest(jobs=jobs), self.assertRaisesRegex(Rejected, "first-attempt CI"):
                verify_run(self.api, POLICY, RUN, live=True)
        for jobs in ([job, skip], [job]):
            self.api.jobs = jobs
            self.assertEqual(verify_run(self.api, POLICY, RUN, live=True).pr, 630)
        self.assertEqual(self.api.zips, [])

    def test_rejects_bad_artifact(self):
        for key, bad in [("expired", True), ("expires_at", "2022-01-01T00:00:00Z"),
                         ("workflow_run", {"id": 51}), ("digest", "unknown")]:
            original = self.api.files[0][key]
            self.api.files[0][key] = bad
            with self.subTest(key=key), self.assertRaises(Rejected):
                verify_run(self.api, POLICY, RUN, live=True)
            self.api.files[0][key] = original
        matched = verify_run(self.api, POLICY, RUN, live=True)
        self.api.payloads[51] = self.archive[:-1] + b"!"
        with self.assertRaisesRegex(Rejected, "does not match"):
            archive_bytes(self.api, matched.package, 90_000)

    def test_rejects_non_web_manifest_and_archive_path_link_device(self):
        bad_recipe = {"sha": HEAD, "schema": 1, "service": "db", "command": ["arbitrary", "test"]}
        with self.assertRaisesRegex(Rejected, "invalid release manifest"):
            verified_payload(zip_bytes(**{"release.json": json.dumps(bad_recipe), "site.tar.gz": b"data"}),
                             HEAD, self.root / "ignored")
        raw = zip_bytes(**{"../ignored": b"data", "site.tar.gz": b"data"})
        with self.assertRaisesRegex(Rejected, "unexpected members"):
            verified_payload(raw, HEAD, self.root / "ignored")
        for path, kind in [("public/../escape", tarfile.REGTYPE), ("/tmp/file", tarfile.REGTYPE),
                           ("public/.env", tarfile.REGTYPE), ("public/escape", tarfile.SYMTYPE),
                           ("public/escape", tarfile.LNKTYPE), ("public/escape", tarfile.CHRTYPE)]:
            out = io.BytesIO()
            with tarfile.open(fileobj=out, mode="w:gz") as t:
                member = tarfile.TarInfo(path)
                member.type = kind
                t.addfile(member, io.BytesIO())
            payload = out.getvalue()
            meta = {"sha": HEAD, "schema": 1, "service": "web",
                    "sha256": hashlib.sha256(payload).hexdigest()}
            with self.subTest(path=path, kind=kind), self.assertRaisesRegex(Rejected, "tar member"):
                verified_payload(zip_bytes(**{"release.json": json.dumps(meta), "site.tar.gz": payload}),
                                 HEAD, self.root / "ignored")
            self.assertFalse((self.root / "ignored").exists())

    def test_blocks_migrations_unrelated_services_and_compare_truncation(self):
        verify_code_only(self.api, PREVIOUS, HEAD)
        for name in ("drizzle/migrations/x.sql", "supabase/config.toml", "worker/job.mjs", "voice-server/main.py", "path/Dockerfile"):
            self.api.diff["files"] = [{"filename": name}]
            with self.subTest(name=name), self.assertRaisesRegex(Rejected, "separate release"):
                verify_code_only(self.api, PREVIOUS, HEAD)
        self.api.diff["files"] = [{"filename": "src/a", "previous_filename": "worker/old"}]
        with self.assertRaisesRegex(Rejected, "separate release"):
            verify_code_only(self.api, PREVIOUS, HEAD)
        self.api.diff["files"] = [{"filename": "src/a"}] * 300
        with self.assertRaisesRegex(Rejected, "complete diff"):
            verify_code_only(self.api, PREVIOUS, HEAD)

    def test_auto_excludes_build_inputs_release_gate_tests_and_dep_renames(self):
        for name in ("package.json", "sub/BUN.LOCK", "vite.config.ts", "tsconfig.base.json",
                     "src/test/setup.ts", "src/test/teleprompter.test.tsx", ".npmrc", ".env.production"):
            self.api.diff["files"] = [{"filename": name}]
            with self.subTest(name=name), self.assertRaisesRegex(Rejected, "separate release"):
                verify_code_only(self.api, PREVIOUS, HEAD, pinned=POLICY)
        self.api.diff["files"] = [{"filename": "src/a.ts", "previous_filename": "bun.lock"}]
        with self.assertRaisesRegex(Rejected, "separate release"):
            verify_code_only(self.api, PREVIOUS, HEAD, pinned=POLICY)
        self.api.diff["files"] = [{"filename": "ops/other.py"}]
        with self.assertRaisesRegex(Rejected, "outside the web release scope"):
            verify_code_only(self.api, PREVIOUS, HEAD, pinned=POLICY)
        self.api.diff["files"] = [{"filename": "src/test/assistant-chat.test.tsx"}]
        verify_code_only(self.api, PREVIOUS, HEAD, pinned=POLICY)

    def test_requires_exact_helper_tree_even_on_dry_run(self):
        for ops in ([], self.api.ops * 2, [{"type": "file", "path": "ops/trusted-release",
                                          "sha": POLICY.helper_tree_sha}],
                    [{"type": "dir", "path": "ops/trusted-release", "sha": "9" * 40}]):
            self.api.ops = ops
            with self.subTest(ops=ops), self.assertRaisesRegex(Rejected, "helpers tree"):
                verify_run(self.api, POLICY, RUN, live=False)

    def test_only_exact_registered_bootstrap_can_change_these_deploy_helpers(self):
        self.api.diff["files"] = [{"filename": WORKFLOW}, {"filename": "ops/trusted-release/package.py"}]
        with self.assertRaisesRegex(Rejected, "registered bootstrap"):
            verify_code_only(self.api, PREVIOUS, HEAD, pinned=POLICY)
        pin = Pin(POLICY.workflow_id, POLICY.workflow_blob_sha, POLICY.main_ruleset_id,
                  POLICY.helper_tree_sha, HEAD)
        verify_code_only(self.api, PREVIOUS, HEAD, pinned=pin)
        for path in (".github/workflows/other.yml", "worker/unrelated.ts"):
            self.api.diff["files"].append({"filename": path})
            with self.subTest(path=path), self.assertRaises(Rejected):
                verify_code_only(self.api, PREVIOUS, HEAD, pinned=pin)
            self.api.diff["files"].pop()
        self.api.diff["files"] = [{"filename": "src/example.ts", "previous_filename": "ops/trusted-release/verify.py"}]
        with self.assertRaisesRegex(Rejected, "registered bootstrap"):
            verify_code_only(self.api, PREVIOUS, HEAD, pinned=POLICY)

    def test_only_exact_pr_630_workflow_is_allowed_once_from_live_baseline(self):
        # The real #630 compare entry against the real live 1.494 revision.
        baseline = "5f4ec22c8bf2f58eadc1e5ed34adc51189fc7c2d"
        dry_run_file = {"filename": ".github/workflows/xreels-web-dry-run.yml",
                        "status": "added", "sha": "65fa5b9109be1dba31373438f379275ce312188d"}
        bootstrap = POLICY.bootstrap_commit_sha
        api = MagicMock()
        api.json.return_value = {"status": "ahead", "merge_base_commit": {"sha": baseline},
                                 "files": [dry_run_file, {"filename": WORKFLOW},
                                           {"filename": "ops/trusted-release/verify.py"}]}
        verify_code_only(api, baseline, bootstrap, pinned=POLICY)
        api.json.assert_called_once_with(f"/compare/{baseline}...{bootstrap}")

        for edits in (
            {"sha": "f" * 40}, {"sha": None},
            {"status": "modified"}, {"status": "removed"}, {"status": "renamed"},
            {"previous_filename": ".github/workflows/moved.yml"},
            {"filename": ".github/workflows/other.yml"},
            {"filename": dry_run_file["filename"].upper()},
        ):
            api.json.return_value["files"] = [dict(dry_run_file, **edits)]
            with self.subTest(edits=edits), self.assertRaisesRegex(Rejected, "registered bootstrap"):
                verify_code_only(api, baseline, bootstrap, pinned=POLICY)

        api.json.return_value["files"] = [
            {"filename": "public/old.yml", "previous_filename": dry_run_file["filename"],
             "status": "renamed", "sha": dry_run_file["sha"]}]
        with self.assertRaisesRegex(Rejected, "registered bootstrap"):
            verify_code_only(api, baseline, bootstrap, pinned=POLICY)

        api.json.return_value["files"] = [dry_run_file, {"filename": ".github/workflows/other.yml"}]
        with self.assertRaisesRegex(Rejected, "registered bootstrap"):
            verify_code_only(api, baseline, bootstrap, pinned=POLICY)

        api.json.return_value["files"] = [dry_run_file]
        for old, new, pin in ((baseline, HEAD, POLICY), (baseline, bootstrap, None),
                              (PREVIOUS, bootstrap, POLICY), (bootstrap, HEAD, POLICY)):
            api.json.return_value["merge_base_commit"]["sha"] = old
            with self.subTest(old=old, new=new, pin=pin), self.assertRaisesRegex(Rejected, "registered bootstrap"):
                verify_code_only(api, old, new, pinned=pin)

        api.json.return_value["files"] = [{"filename": "src/index.ts"}]
        verify_code_only(api, bootstrap, HEAD, pinned=POLICY)

    def test_exact_pr_630_non_deploying_helpers_are_only_first_bootstrap_additions(self):
        baseline = "5f4ec22c8bf2f58eadc1e5ed34adc51189fc7c2d"
        bootstrap = POLICY.bootstrap_commit_sha
        api = MagicMock()
        entries = [
            {"filename": "ops/web-dry-run/package.py", "status": "added",
             "sha": "0668efbe7515a5a3dacc8b7def40c64830736934"},
            {"filename": "ops/web-dry-run/smoke_node.py", "status": "added",
             "sha": "8b22845facda14723ea584a27fadbffb0c484abc"},
        ]
        api.json.return_value = {"status": "ahead", "merge_base_commit": {"sha": baseline},
                                 "files": entries}
        verify_code_only(api, baseline, bootstrap, pinned=POLICY)
        for file in entries:
            for edits in ({"sha": "f" * 40}, {"status": "modified"},
                          {"filename": "ops/web-dry-run/other.py"},
                          {"previous_filename": "ops/renamed.py"}):
                api.json.return_value["files"] = [{**file, **edits}]
                with self.subTest(file=file, edits=edits), self.assertRaisesRegex(Rejected, "separate release"):
                    verify_code_only(api, baseline, bootstrap, pinned=POLICY)
        api.json.return_value["files"] = entries
        with self.assertRaisesRegex(Rejected, "separate release"):
            verify_code_only(api, baseline, HEAD, pinned=POLICY)

    def stage(self, host=None):
        store = self.root / "deployed"
        store.mkdir()
        (store / "receipts").mkdir()
        website(store / "releases" / PREVIOUS, PREVIOUS)
        d = Deploy(store, host or FakeHost())
        d.point(PREVIOUS)
        return d

    def test_pull_marks_success_and_no_replay_even_after_explicit_rollback(self):
        d = self.stage()
        self.assertEqual(pull(lambda: self.api, POLICY, d)["state"], "deployed")
        self.assertEqual(d.selected(), HEAD)
        self.assertFalse(d.pending.exists())
        self.assertEqual(json.loads(d.ack_path(HEAD).read_text())["state"], "deployed")
        self.assertEqual(pull(lambda: self.api, POLICY, d)["state"], "no_new_trusted_run")
        self.assertEqual(d.rollback_last()["restored"], PREVIOUS)
        self.assertEqual(d.selected(), PREVIOUS)
        self.assertEqual(json.loads(d.ack_path(HEAD).read_text())["state"], "rolled_back")
        self.assertEqual(pull(lambda: self.api, POLICY, d)["state"], "no_new_trusted_run")
        self.assertEqual(d.host.activations, 2)

    def test_health_failure_rolls_back_without_automatic_retry(self):
        d = self.stage(FakeHost(bad=True))
        self.assertEqual(pull(lambda: self.api, POLICY, d)["state"], "rolled_back")
        self.assertEqual(d.selected(), PREVIOUS)
        self.assertEqual(pull(lambda: self.api, POLICY, d)["state"], "no_new_trusted_run")
        self.assertEqual(d.host.activations, 2)

    def test_pending_release_recovers_before_authentication_even_on_failure(self):
        d = self.stage()
        website(d.releases / HEAD, HEAD)
        d.point(HEAD)
        atomic_json(d.pending, {"previous": PREVIOUS, "candidate": HEAD, "run": RUN})

        def auth_fails():
            self.assertEqual(d.selected(), PREVIOUS)
            self.assertFalse(d.pending.exists())
            self.assertEqual(d.host.activations, 1)
            with self.assertRaisesRegex(Rejected, "another"):
                with d.lock():
                    self.fail("minting must occur under the same release lock")
            raise runner.ReaderError("synthetic authentication failure")

        with self.assertRaisesRegex(runner.ReaderError, "synthetic authentication failure"):
            pull(auth_fails, POLICY, d)
        with d.lock():
            self.assertEqual(d.selected(), PREVIOUS)
            self.assertEqual(json.loads(d.ack_path(HEAD).read_text())["state"], "rolled_back")

    def test_apply_cli_passes_lazy_reader_to_locked_pull(self):
        with (patch.object(sys, "argv", ["runner.py", "--apply"]),
              patch.object(runner, "read_policy", return_value=(True, POLICY, "", "")),
              patch.object(runner, "trusted_dir"), patch.object(runner, "Deploy") as deploy,
              patch.object(runner, "pull", return_value={"state": "no_new_trusted_run"}) as poll,
              patch.object(runner, "read_github") as read_github, redirect_stdout(io.StringIO())):
            self.assertEqual(runner.main(), 0)
            read_github.assert_not_called()
            self.assertEqual(poll.call_args.args, (read_github, POLICY, deploy.return_value))

    def test_dispatched_dry_run_and_failure_path_do_not_unpack_or_activate(self):
        d = self.stage()
        self.api.run["event"] = "workflow_dispatch"
        self.assertRegex(pull(lambda: self.api, POLICY, d)["reason"], "manual dispatch")
        self.api.run["event"] = "push"
        self.api.diff["files"] = [{"filename": "bun.lock"}]
        self.assertRegex(pull(lambda: self.api, POLICY, d)["reason"], "separate release")
        self.assertEqual(self.api.zips, [])
        self.assertEqual(d.host.activations, 0)
        self.assertEqual(d.selected(), PREVIOUS)

    def test_main_change_after_verification_blocks_activation(self):
        d = self.stage()

        def move_main(api, artifact, maximum):
            raw = archive_bytes(api, artifact, maximum)
            self.api.branch["object"]["sha"] = PREVIOUS
            return raw

        with patch.object(runner, "archive_bytes", side_effect=move_main), \
             self.assertRaisesRegex(Rejected, "not current main"):
            pull(lambda: self.api, POLICY, d)
        self.assertEqual(d.host.activations, 0)
        self.assertEqual(d.selected(), PREVIOUS)
        self.assertFalse(d.pending.exists())

    def test_crash_recovers_from_local_journal_under_serial_lock(self):
        d = self.stage()
        website(d.releases / HEAD, HEAD)
        d.point(HEAD)
        atomic_json(d.pending, {"candidate": HEAD, "previous": PREVIOUS, "run": RUN})
        with d.lock():
            with self.assertRaisesRegex(Rejected, "another"):
                with d.lock():
                    self.fail("unexpected parallel deploy")
            d.recover()
        self.assertEqual(d.selected(), PREVIOUS)
        self.assertFalse(d.pending.exists())
        self.assertEqual(d.host.activations, 1)
        self.assertEqual(json.loads(d.ack_path(HEAD).read_text())["state"], "rolled_back")

    def test_compose_exact_web_only_and_no_arbitrary_shell(self):
        host = Host(image="sha256:" + "f" * 64, project="xreels-web")
        with patch.object(host, "check_runtime"), patch.object(runner.subprocess, "run") as call:
            host.activate()
        args, kwargs = call.call_args
        self.assertEqual(args[0], host.prefix + ["up", "-d", "--no-deps", "--no-build",
                                                "--pull", "never", "--force-recreate", "web"])
        self.assertNotIn("shell", kwargs)
        self.assertNotIn("DOCKER_HOST", kwargs["env"])

    def test_health_requires_exact_marker_entry_in_both_pages_and_asset_digest(self):
        release = self.root / "marker"
        website(release, HEAD)
        html = b'<script type="module" async="" src="/assets/index-deadbeef.js"></script>'
        values = {"/": html, "/login": html, "/" + MARKER: (HEAD + "\n").encode(),
                  "/assets/index-deadbeef.js": (release / "public/assets/index-deadbeef.js").read_bytes()}
        host = Host(image="sha256:" + "f" * 64, project="xreels-web")
        with patch.object(host, "_get", side_effect=lambda path, *_a, **_kw: values[path]):
            host.probe(HEAD, release)
            values["/login"] = b'<link rel="modulepreload" href="/assets/index-deadbeef.js">'
            with self.assertRaisesRegex(Rejected, "common versioned entry"):
                host.probe(HEAD, release)
            values["/login"] = html
            values["/assets/index-deadbeef.js"] = b"stale"
            with self.assertRaisesRegex(Rejected, "does not match"):
                host.probe(HEAD, release)

    def test_compose_preflight_blocks_host_mounts_privileged_service_and_other_ports(self):
        host = Host(image="sha256:" + "f" * 64, project="xreels-web")
        web = {"container_name": "xreels-web", "image": "xreels-runtime:verified", "pull_policy": "never",
               "command": ["node", "/app/.output/server/index.mjs"], "user": "1000:1000",
               "cap_drop": ["ALL"], "security_opt": ["no-new-privileges=true"],
               "env_file": [{"path": str(runner.HOST / "runtime.env"), "required": True}],
               "volumes": [{"type": "bind", "source": str(runner.STORE / "current"),
                            "target": "/app/.output", "read_only": True, "bind": {"create_host_path": False}}],
               "ports": [{"host_ip": "127.0.0.1", "target": 3000, "published": "3000"}]}
        host.check_compose({"name": "xreels-web", "services": {"web": web}})
        for variant in [{"privileged": True}, {"network_mode": "host"}, {"devices": ["/dev/test"]},
                        {"post_start": [{"command": "unexpected"}]}, {"ports": [{"host_ip": "0.0.0.0"}]},
                        {"volumes": [*web["volumes"], {"source": "/var/run/docker.sock"}]},
                        {"entrypoint": ["sh", "-c", "unexpected"]}, {"image": "unknown"},
                        {"user": "0:0"}, {"user": ""}, {"cap_drop": []}, {"cap_add": ["SYS_ADMIN"]},
                        {"security_opt": []}, {"security_opt": ["no-new-privileges=true", "seccomp=unconfined"]},
                        {"security_opt": ["no-new-privileges=false"]}, {"group_add": [0]},
                        {"configs": [{"source": "host-config"}]}, {"secrets": [{"source": "host-secret"}]},
                        {"tmpfs": ["/var/run"]}, {"userns_mode": "host"}, {"runtime": "another-runtime"},
                        {"volumes": [{**web["volumes"][0], "bind": {"create_host_path": False, "propagation": "rshared"}}]},
                        {"env_file": ["/arbitrary.env"]}, {"env_file": []},
                        {"env_file": [*web["env_file"], "/other.env"]}]:
            with self.subTest(variant=variant), self.assertRaises(Rejected):
                host.check_compose({"name": "xreels-web", "services": {"web": {**web, **variant}}})

    def test_public_provenance_never_sends_the_actions_token(self):
        git = GitHub(token="synthetic-only")
        with patch.object(git, "_json", return_value={}) as load:
            git.public_json("/pulls/630")
            self.assertIsNone(load.call_args.args[0].get_header("Authorization"))
            git.json("/actions/runs/50")
            self.assertEqual(load.call_args.args[0].get_header("Authorization"), "Bearer synthetic-only")

    def test_artifact_redirect_never_forwards_auth_or_follows_arbitrary_hosts(self):
        class Reply:
            def __enter__(self):
                return self
            def __exit__(self, *_args):
                return False
            def read(self, _limit):
                return b"fixture"
        git = GitHub(token="synthetic-only")
        route = "https://productionresultssa0.blob.core.windows.net/staging"
        redirect = urllib.error.HTTPError("https://api.github.com", 302, "redirect",
                                          {"Location": route}, io.BytesIO())
        git.client = MagicMock()
        git.client.open.side_effect = [redirect, Reply()]
        self.assertEqual(git.zip(51, 20), b"fixture")
        api_req = git.client.open.call_args_list[0].args[0]
        dest_req = git.client.open.call_args_list[1].args[0]
        self.assertEqual(api_req.get_header("Authorization"), "Bearer synthetic-only")
        self.assertIsNone(dest_req.get_header("Authorization"))
        for candidate in ["https://example.invalid/x", "http://file.blob.core.windows.net/x",
                          "https://file.blob.core.windows.net:1234/x"]:
            git.client.reset_mock()
            git.client.open.side_effect = urllib.error.HTTPError(
                "https://api.github.com", 302, "redirect", {"Location": candidate}, io.BytesIO())
            with self.subTest(candidate=candidate), self.assertRaisesRegex(Rejected, "redirect"):
                git.zip(51, 20)
            git.client.open.assert_called_once()

    def test_crash_after_ack_keeps_healthy_version_without_reactivating(self):
        d = self.stage()
        website(d.releases / HEAD, HEAD)
        d.point(HEAD)
        atomic_json(d.pending, {"candidate": HEAD, "previous": PREVIOUS, "run": RUN})
        atomic_json(d.ack_path(HEAD), {"state": "deployed", "sha": HEAD, "run": RUN,
                                      "previous": PREVIOUS})
        with d.lock():
            d.recover()
        self.assertEqual(d.selected(), HEAD)
        self.assertFalse(d.pending.exists())
        self.assertEqual(d.host.activations, 0)
