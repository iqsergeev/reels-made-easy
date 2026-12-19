"""Outbound-only verification of a GitHub Actions release, independent of workflow code."""
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tarfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile

from github_app_reader import GITHUB, REPO, REPO_ID, github_https_opener

OWNER_ID = 66902962
WORKFLOW = ".github/workflows/xreels-trusted-release.yml"
RELEASE_HELPERS = "ops/trusted-release"
# The only pre-existing Actions workflow before the first production bootstrap: PR #630.
FIRST_ROLLOUT_BASE = "5f4ec22c8bf2f58eadc1e5ed34adc51189fc7c2d"
FIRST_ROLLOUT_DRY_RUN = ".github/workflows/xreels-web-dry-run.yml"
FIRST_ROLLOUT_DRY_RUN_BLOB = "65fa5b9109be1dba31373438f379275ce312188d"
FIRST_ROLLOUT_DRY_RUN_FILES = {
    FIRST_ROLLOUT_DRY_RUN: FIRST_ROLLOUT_DRY_RUN_BLOB,
    "ops/web-dry-run/package.py": "0668efbe7515a5a3dacc8b7def40c64830736934",
    "ops/web-dry-run/smoke_node.py": "8b22845facda14723ea584a27fadbffb0c484abc",
}
CI_JOB = "xreels-web-exact"
PR_GATE = "xreels-web-pr-gate"
GITHUB_ACTIONS_APP_ID = 15368
CI_STEPS = ("Validate exact SHA", "Test release verifiers", "Typecheck and test web",
            "Build, package and smoke-test exact web", "Upload exact web artifact")
MAIN_RULES = {"pull_request", "non_fast_forward", "deletion"}
# Automatic releases cannot modify their dependency graph or the exact tests/config used as gates.
CI_TESTS = frozenset("src/test/" + name for name in (
    "mycontent-production-tab.test.tsx", "teleprompter.test.tsx", "image-studio.test.tsx",
    "video-studio.test.tsx", "carousel-draft-editing.test.tsx", "author-context.test.ts",
    "setup.ts"))
BUILD_INPUTS = {"package.json", "package-lock.json", "npm-shrinkwrap.json", "bun.lock",
                "bun.lockb", "yarn.lock", "pnpm-lock.yaml", "pnpm-workspace.yaml",
                "bunfig.toml", ".npmrc", ".yarnrc", ".yarnrc.yml", ".node-version", ".nvmrc"}
BUILD_CONFIG = re.compile(r"(?:vite|vitest|rolldown|nitro|postcss|tailwind|tsconfig)(?:[.-].*)?\Z")
MAX_AGE = timedelta(hours=4)
MAX_ZIP = 96 * 1024**2
MAX_EXPANDED = 384 * 1024**2
MAX_FILES = 10000
MARKER = "_xreels_release.txt"
SHA = re.compile(r"[0-9a-f]{40}\Z")
DIGEST = re.compile(r"[0-9a-f]{64}\Z")
API = GITHUB + "/repos/" + REPO


class Rejected(Exception):
    pass


def check(ok, text):
    if not ok:
        raise Rejected(text)


def git_sha(sha):
    check(isinstance(sha, str) and SHA.fullmatch(sha), "invalid commit SHA")
    return sha


def positive(number):
    check(type(number) is int and number > 0, "invalid numeric GitHub ID")
    return number


def utc(iso):
    check(isinstance(iso, str) and iso.endswith("Z"), "invalid clock value")
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00"))
    except ValueError as error:
        raise Rejected("invalid clock value") from error


class GitHub:
    def __init__(self, token=None):
        self.headers = {"Accept": "application/vnd.github+json",
                        "X-GitHub-Api-Version": "2022-11-28",
                        "User-Agent": "xreels-trusted-release/1"}
        if token:
            self.headers["Authorization"] = "Bearer " + token
        # The approved deployment host reaches GitHub directly; ignore inherited proxy/env.
        self.client = github_https_opener()

    def request(self, suffix):
        return urllib.request.Request(API + suffix, headers=self.headers)

    def _json(self, request):
        with self.client.open(request, timeout=12) as res:
            raw = res.read(4 * 1024**2 + 1)
        check(len(raw) <= 4 * 1024**2, "GitHub metadata too large")
        return json.loads(raw)

    def json(self, suffix):
        return self._json(self.request(suffix))

    def public_json(self, suffix):
        # PR provenance is public in this repository. Do not expand the read-only App token's scope.
        headers = {key: value for key, value in self.headers.items() if key.lower() != "authorization"}
        return self._json(urllib.request.Request(API + suffix, headers=headers))

    def zip(self, artifact_id, max_bytes):
        try:
            self.client.open(self.request(f"/actions/artifacts/{positive(artifact_id)}/zip"), timeout=12).close()
        except urllib.error.HTTPError as error:
            check(error.code == 302, "GitHub did not provide an artifact download")
            url = error.headers.get("Location", "")
            error.close()
        else:
            raise Rejected("unexpected artifact download response")
        parsed = urllib.parse.urlsplit(url)
        # GitHub's signed Azure blob redirect. Never pass the API token to the storage host.
        check(parsed.scheme == "https" and not parsed.username and not parsed.password
              and parsed.port in (None, 443) and
              re.fullmatch(r"[a-z0-9]+\.blob\.core\.windows\.net", parsed.hostname or ""),
              "unapproved artifact redirect")
        with self.client.open(urllib.request.Request(url), timeout=15) as res:
            raw = res.read(max_bytes + 1)
        check(0 < len(raw) <= max_bytes, "artifact download size mismatch")
        return raw


@dataclass(frozen=True)
class Pin:
    workflow_id: int
    workflow_blob_sha: str
    main_ruleset_id: int
    helper_tree_sha: str
    bootstrap_commit_sha: str

    def __post_init__(self):
        positive(self.workflow_id)
        git_sha(self.workflow_blob_sha)
        git_sha(self.helper_tree_sha)
        git_sha(self.bootstrap_commit_sha)
        check(type(self.main_ruleset_id) is int and self.main_ruleset_id >= 0,
              "invalid protected-main ruleset ID")


@dataclass(frozen=True)
class Verified:
    run_id: int
    sha: str
    package: dict
    pr: int | None = None


def _check_main(api, sha, pinned):
    main = api.json("/git/ref/heads/main")
    check(main.get("ref") == "refs/heads/main" and main.get("object", {}).get("type") == "commit"
          and main["object"]["sha"] == sha, "candidate is not current main")
    wf = api.json(f"/contents/{WORKFLOW}?ref={sha}")
    check(wf.get("type") == "file" and wf.get("path") == WORKFLOW
          and wf.get("sha") == pinned.workflow_blob_sha, "workflow content not registered on server")
    # Git tree identity pins every helper, including additional unittest files
    # or Python modules that could otherwise execute in the approved workflow.
    parent = api.json(f"/contents/ops?ref={sha}")
    check(isinstance(parent, list), "release helpers parent listing was incomplete")
    matches = [item for item in parent if item.get("path") == RELEASE_HELPERS]
    check(len(matches) == 1 and matches[0].get("type") == "dir"
          and matches[0].get("sha") == pinned.helper_tree_sha,
          "release helpers tree is not registered on server")


def _artifact(api, run, name, now, limit):
    body = api.json(f"/actions/runs/{run['id']}/artifacts?per_page=100")
    artifacts = body["artifacts"]
    check(body.get("total_count") == len(artifacts) <= 100, "incomplete artifact list")
    matches = [a for a in artifacts if a.get("name") == name]
    check(len(matches) == 1, "expected exactly one immutable artifact")
    a = matches[0]
    meta = a.get("workflow_run") or {}
    check(a.get("expired") is False and now < utc(a["expires_at"]) and
          now - MAX_AGE <= utc(a["created_at"]) <= now + timedelta(minutes=2) and
          meta.get("id") == run["id"] and meta.get("repository_id") == REPO_ID
          and meta.get("head_repository_id") == REPO_ID and
          meta.get("head_branch") == "main" and meta.get("head_sha") == run["head_sha"],
          "foreign, stale or expired artifact")
    check(type(a.get("size_in_bytes")) is int and 0 < a["size_in_bytes"] <= limit and
          re.fullmatch(r"sha256:[0-9a-f]{64}", a.get("digest", "")), "invalid artifact digest or size")
    positive(a.get("id"))
    return a


def archive_bytes(api, artifact, limit):
    raw = api.zip(artifact["id"], artifact["size_in_bytes"])
    check(len(raw) == artifact["size_in_bytes"] <= limit and
          "sha256:" + hashlib.sha256(raw).hexdigest() == artifact["digest"],
          "artifact download digest does not match GitHub")
    return raw


def zip_members(raw, expected):
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        members = archive.infolist()
        check(len(members) == len(expected) and {m.filename for m in members} == expected,
              "archive has unexpected members")
        for m in members:
            check(stat.S_IFMT(m.external_attr >> 16) in (0, stat.S_IFREG)
                  and not m.is_dir() and 0 < m.file_size <= (MAX_ZIP if m.filename == "site.tar.gz" else 4096),
                  "unapproved zip member")
        return {member.filename: archive.read(member) for member in members}


def _check_protected_main(api, sha, pinned):
    ruleset_id = positive(pinned.main_ruleset_id)
    repo = api.json("")
    check(repo.get("id") == REPO_ID and repo.get("owner", {}).get("id") == OWNER_ID
          and repo.get("default_branch") == "main",
          "main is no longer the registered repository default")
    main = api.json("/branches/main")
    check(main.get("name") == "main" and main.get("protected") is True
          and main.get("commit", {}).get("sha") == sha, "main is unprotected or no longer current")
    # This GitHub endpoint lists ACTIVE rules applying to main; evaluate/disabled are omitted.
    rules = api.json("/rules/branches/main?per_page=100")
    check(isinstance(rules, list) and len(rules) < 100 and all(isinstance(rule, dict) for rule in rules),
          "active main rules were incomplete")
    registered = [rule for rule in rules if rule.get("ruleset_id") == ruleset_id
                  and rule.get("ruleset_source_type") == "Repository"
                  and rule.get("ruleset_source") == REPO]
    check(MAIN_RULES <= {rule.get("type") for rule in registered},
          "registered active pull-request/force-push/deletion main rules not found")
    status = [rule.get("parameters") or {} for rule in registered
              if rule.get("type") == "required_status_checks"]
    check(len(status) == 1 and status[0].get("strict_required_status_checks_policy") is True
          and status[0].get("do_not_enforce_on_create") is not True
          and {"context": PR_GATE, "integration_id": GITHUB_ACTIONS_APP_ID}
              in status[0].get("required_status_checks", []),
          "registered active strict GitHub Actions PR gate not found")


def _check_merged_by_owner(api, sha, started, now):
    prs = api.public_json(f"/commits/{sha}/pulls?per_page=100")
    check(isinstance(prs, list) and len(prs) < 100 and all(isinstance(pr, dict) for pr in prs),
          "associated public pull requests were incomplete")
    matches = [pr for pr in prs if pr.get("merge_commit_sha") == sha
               and pr.get("base", {}).get("ref") == "main"]
    check(len(matches) == 1, "exact main SHA was not published through one associated pull request")
    number = positive(matches[0].get("number"))
    pr = api.public_json(f"/pulls/{number}")
    check(pr.get("number") == number and pr.get("state") == "closed" and pr.get("merged") is True
          and pr.get("merge_commit_sha") == sha and pr.get("merged_by", {}).get("id") == OWNER_ID
          and pr.get("base", {}).get("ref") == "main"
          and (pr.get("base", {}).get("repo") or {}).get("id") == REPO_ID
          and (pr.get("head", {}).get("repo") or {}).get("id") == REPO_ID,
          "exact SHA was not merged to main from this repository by the registered owner")
    merged = utc(pr.get("merged_at"))
    check(now - MAX_AGE <= merged <= started + timedelta(minutes=2), "pull request merge is not timely")
    return number


def _check_exact_ci(api, run, sha):
    result = api.json(f"/actions/runs/{run['id']}/attempts/1/jobs?per_page=100")
    jobs = result.get("jobs")
    check(isinstance(jobs, list) and result.get("total_count") == len(jobs)
          and 1 <= len(jobs) <= 2 and all(isinstance(item, dict) for item in jobs)
          and len({item.get("name") for item in jobs}) == len(jobs)
          and all(item.get("name") == CI_JOB or (item.get("name") == PR_GATE
                  and item.get("status") == "completed" and item.get("conclusion") == "skipped")
                  for item in jobs), "unexpected first-attempt CI jobs")
    matching = [item for item in jobs if item.get("name") == CI_JOB]
    check(len(matching) == 1, "expected one complete first-attempt CI job")
    job = matching[0]
    check(job.get("name") == CI_JOB and job.get("run_id") == run["id"] and job.get("head_sha") == sha
          and job.get("status") == "completed" and job.get("conclusion") == "success",
          "trusted CI job was not successful for the exact revision")
    positive(job.get("id"))
    steps = job.get("steps")
    check(isinstance(steps, list), "CI step evidence unavailable")
    for step in CI_STEPS:
        matches = [item for item in steps if item.get("name") == step]
        check(len(matches) == 1 and matches[0].get("status") == "completed"
              and matches[0].get("conclusion") == "success", "a required exact CI step did not pass")


def verify_run(api, pinned, run_id, *, live, now=None):
    now = now or datetime.now(timezone.utc)
    run_id = positive(run_id)
    run = api.json(f"/actions/runs/{run_id}")
    sha = git_sha(run.get("head_sha"))
    event = run.get("event")
    started = utc(run.get("created_at"))
    check(run.get("id") == run_id and event in (("push",) if live else ("workflow_dispatch", "push"))
          and run.get("head_branch") == "main" and run.get("run_attempt") == 1
          and run.get("workflow_id") == pinned.workflow_id and run.get("path") in (
              WORKFLOW, WORKFLOW + "@main", WORKFLOW + "@refs/heads/main")
          and run.get("status") == "completed" and run.get("conclusion") == "success"
          and run.get("repository", {}).get("id") == REPO_ID
          and run.get("head_repository", {}).get("id") == REPO_ID
          and run.get("actor", {}).get("id") == OWNER_ID
          and run.get("triggering_actor", {}).get("id") == OWNER_ID
          and now - MAX_AGE <= started <= now + timedelta(minutes=2),
          "run is not a trusted exact main push (manual dispatch is dry-run only)" if live
          else "not a trusted current owner dry-run candidate")
    _check_main(api, sha, pinned)
    pr = None
    if live:
        _check_protected_main(api, sha, pinned)
        pr = _check_merged_by_owner(api, sha, started, now)
    _check_exact_ci(api, run, sha)
    return Verified(run_id, sha, _artifact(api, run, "xreels-web-" + sha, now, MAX_ZIP), pr)


def verify_code_only(api, previous, candidate, *, pinned=None):
    old, new = git_sha(previous), git_sha(candidate)
    if old == new:
        return
    comparison = api.json(f"/compare/{old}...{new}")
    files = comparison.get("files", [])
    check(comparison.get("status") == "ahead"
          and comparison.get("merge_base_commit", {}).get("sha") == old
          and 0 < len(files) < 300, "candidate ancestry or complete diff not verified")
    bootstrap = pinned is not None and new == pinned.bootstrap_commit_sha
    for item in files:
        filename = item["filename"]
        previous_filename = item.get("previous_filename") or ""
        for path in (filename, previous_filename):
            lower = path.lower()
            tooling = lower in (".github", RELEASE_HELPERS) or lower.startswith(
                (".github/", RELEASE_HELPERS + "/"))
            bootstrap_tooling = bootstrap and (path == WORKFLOW or path.startswith(RELEASE_HELPERS + "/"))
            first_dry_run = (bootstrap and old == FIRST_ROLLOUT_BASE
                             and path == filename and path in FIRST_ROLLOUT_DRY_RUN_FILES
                             and item.get("status") == "added" and not previous_filename
                             and item.get("sha") == FIRST_ROLLOUT_DRY_RUN_FILES[path])
            check(not tooling or bootstrap_tooling or first_dry_run,
                  "deployment tooling changes require a registered bootstrap commit")
            check(not lower.startswith(("drizzle/", "supabase/", "worker/", "voice-server/", "infra/"))
                  and not any(x in lower for x in ("docker-compose", "compose.yml", "compose.yaml", "dockerfile")),
                  "infra, worker or schema changes require a separate release")
            name = PurePosixPath(lower).name
            check(lower not in CI_TESTS and name not in BUILD_INPUTS
                  and not BUILD_CONFIG.fullmatch(name) and not name.startswith(".env"),
                  "dependencies, build or release-gate tests require a separate release")
            check(not path or bootstrap_tooling or first_dry_run
                  or lower in ("readme.md", "license", "changelog.md")
                  or lower.startswith(("src/", "public/", "docs/", "e2e/")),
                  "files outside the web release scope require a separate release")


def verified_payload(raw, sha, dest):
    """Fixed archive shape. Manually copy file content; never extract shell commands, links or modes."""
    contents = zip_members(raw, {"release.json", "site.tar.gz"})
    check(len(contents["release.json"]) <= 4096, "oversized release manifest")
    manifest = json.loads(contents["release.json"])
    payload = contents["site.tar.gz"]
    check(manifest == {"schema": 1, "sha": git_sha(sha), "service": "web",
                       "sha256": hashlib.sha256(payload).hexdigest()}, "invalid release manifest")
    total = 0
    names = set()
    with tarfile.open(fileobj=io.BytesIO(payload), mode="r:gz") as archive:
        for item in archive:
            parts = item.name.split("/")
            path = PurePosixPath(item.name)
            check(parts[0] in ("server", "public", "package.json", "nitro.json") and
                  (parts[0] not in ("package.json", "nitro.json") or len(parts) == 1)
                  and all(p and not p.startswith(".") and "\\" not in p and
                          not p.endswith((".key", ".pem", ".p12")) for p in parts)
                  and not any(ord(ch) < 32 or ord(ch) == 127 for ch in item.name)
                  and item.name not in names and len(names) < MAX_FILES
                  and item.type in (tarfile.DIRTYPE, tarfile.REGTYPE, tarfile.AREGTYPE), "unapproved tar member")
            check(item.size >= 0 and item.size <= MAX_EXPANDED - total, "excessive archive inflation")
            total += item.size
            names.add(item.name)
            target = dest.joinpath(*path.parts)
            if item.isdir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open("xb") as out, archive.extractfile(item) as source:
                    shutil.copyfileobj(source, out, length=256 * 1024)
    check((dest / "server/index.mjs").is_file() and
          (dest / "public" / MARKER).read_bytes() == (sha + "\n").encode()
          and json.loads((dest / "nitro.json").read_text())["preset"] == "node-server",
          "package has no matching Node/Nitro service")
