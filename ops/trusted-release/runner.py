"""Detached VPS deployment runner. No SSH commands, build steps, DB, or worker access."""
import argparse
import contextlib
import fcntl
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import tempfile
import time

from github_app_reader import ReaderError, mint_read_token
from verify import (GitHub, MARKER, MAX_ZIP, Pin, Rejected, _check_main,
                    archive_bytes, check, git_sha, positive, verified_payload,
                    verify_code_only, verify_run)

HOST = Path("/opt/xreels-web")
STORE = Path("/var/lib/xreels-release")
CONFIG = Path("/etc/xreels-release/policy.json")
COMPOSE = HOST / "docker-compose.yml"
OVERRIDE = HOST / "xreels-release.compose.yml"
RUNTIME = "xreels-runtime:verified"
ENTRY = re.compile(rb'<script\b(?=[^>]*\btype="module")[^>]*\bsrc="(/assets/index-[A-Za-z0-9_-]{6,}\.js)"[^>]*>')
DOCKER = "/usr/bin/docker"


def trusted_dir(path):
    for directory in (path, *path.parents):
        info = directory.lstat()
        check(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022,
              "local deployment directory is not trusted")


def trusted_config_path(path):
    trusted_dir(path.parent)
    info = path.lstat()
    check(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022,
          "local release config must be root-owned and non-writable")
    return info


def local_config_file(path):
    trusted_config_path(path)
    return path.read_text()


def read_policy():
    value = json.loads(local_config_file(CONFIG))
    check(set(value) == {"apply_enabled", "workflow_id", "workflow_blob_sha",
                         "main_ruleset_id", "runtime_image_id", "compose_project",
                         "helper_tree_sha", "bootstrap_commit_sha"},
          "unknown deployment policy fields")
    check(type(value["apply_enabled"]) is bool and
          re.fullmatch(r"sha256:[0-9a-f]{64}", value["runtime_image_id"]) and
          re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,62}", value["compose_project"]),
          "invalid local deployment policy")
    if value["apply_enabled"]:
        positive(value["main_ruleset_id"])
    return (value["apply_enabled"], Pin(value["workflow_id"], value["workflow_blob_sha"],
                                       value["main_ruleset_id"],
                                       value["helper_tree_sha"], value["bootstrap_commit_sha"]),
            value["runtime_image_id"], value["compose_project"])


def atomic_json(path, value):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        json.dump(value, out)
        out.write("\n")
        out.flush()
        os.fsync(out.fileno())
    try:
        os.replace(tmp, path)
        sync_dir(path.parent)
    finally:
        tmp.unlink(missing_ok=True)


def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


class Host:
    def __init__(self, *, image, project):
        self.image = image
        self.project = project
        # All paths and the web service are local constants, never workflow or CLI data.
        self.prefix = [DOCKER, "compose", "--project-directory", str(HOST),
                       "--project-name", project, "--env-file", str(HOST / ".env"),
                       "-f", str(COMPOSE), "-f", str(OVERRIDE)]

    def _docker(self, argv):
        # No inherited DOCKER_HOST/COMPOSE_FILE, no shell, and don't log dotenv values.
        return subprocess.run(argv, capture_output=True, text=True, timeout=70, check=True,
                              cwd=HOST, env={"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root"}).stdout

    def check_compose(self, model):
        web = model.get("services", {}).get("web", {})
        check(model.get("name") == self.project and web.get("container_name") == "xreels-web"
              and web.get("image") == RUNTIME and web.get("pull_policy") == "never"
              and web.get("command") == ["node", "/app/.output/server/index.mjs"]
              and not web.get("entrypoint"), "wrong fixed web runtime")
        check(web.get("user") == "1000:1000" and web.get("cap_drop") == ["ALL"]
              and web.get("security_opt") in (["no-new-privileges=true"], ["no-new-privileges"],
                                               ["no-new-privileges:true"]),
              "web lost the fixed nonroot/no-elevation boundary")
        check(not any(web.get(key) for key in ("privileged", "devices", "device_cgroup_rules",
                  "cap_add", "pid", "ipc", "cgroup", "cgroup_parent", "uts", "network_mode",
                  "use_api_socket", "userns_mode", "group_add", "runtime", "gpus", "sysctls",
                  "credential_spec", "post_start", "pre_stop", "volumes_from", "configs",
                  "secrets", "tmpfs", "develop", "external_links")),
              "web has unapproved host privileges or extra mounts")
        envs = web.get("env_file", [])
        check(len(envs) == 1 and (
            envs[0] == str(HOST / "runtime.env") or
            (isinstance(envs[0], dict) and envs[0].get("path") == str(HOST / "runtime.env")
             and envs[0].get("required", True) is True
             and set(envs[0]) <= {"path", "required"})
        ), "web environment file is not the fixed server-owned runtime.env")
        volumes = web.get("volumes", [])
        check(len(volumes) == 1 and volumes[0].get("type") == "bind"
              and volumes[0].get("source") == str(STORE / "current")
              and volumes[0].get("target") == "/app/.output"
              and volumes[0].get("read_only") is True
              and set(volumes[0]) <= {"type", "source", "target", "read_only", "bind"}
              and volumes[0].get("bind") in ({"create_host_path": False},
                                              {"create_host_path": False, "propagation": "rprivate"}),
              "web mounts are not restricted to the read-only verified release")
        ports = web.get("ports", [])
        check(len(ports) == 1 and ports[0].get("host_ip") == "127.0.0.1"
              and str(ports[0].get("published")) == "3000" and ports[0].get("target") == 3000
              and ports[0].get("protocol", "tcp") == "tcp", "web port is not localhost:3000")

    def check_runtime(self):
        trusted_config_path(COMPOSE)
        trusted_config_path(OVERRIDE)
        for name in (".env", "runtime.env"):
            check(not trusted_config_path(HOST / name).st_mode & 0o077,
                  "local environment files must be private")
        check(self._docker([DOCKER, "image", "inspect", "--format", "{{.Id}}", RUNTIME]).strip() == self.image,
              "pinned runtime image is missing or changed")
        # Do not resolve private runtime.env or log the Compose config.
        model = self._docker(self.prefix + ["config", "--no-env-resolution", "--format", "json", "web"])
        self.check_compose(json.loads(model))

    def activate(self):
        self.check_runtime()
        self._docker(self.prefix + ["up", "-d", "--no-deps", "--no-build",
                                    "--pull", "never", "--force-recreate", "web"])

    @staticmethod
    def _get(path, maximum, html=False):
        return Host._get_loopback(3000, path, maximum, html)

    @staticmethod
    def _get_loopback(port, path, maximum, html=False):
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=8)
        try:
            conn.request("GET", path, headers={"Host": "xreels.fun", "Accept-Encoding": "identity"})
            reply = conn.getresponse()
            check(reply.status == 200 and (not html or "text/html" in reply.getheader("content-type", "")),
                  "site probe did not return expected status/content type")
            content = reply.read(maximum + 1)
            check(len(content) <= maximum, "probe response too large")
            return content
        finally:
            conn.close()

    def probe(self, sha, release):
        marker = "/" + MARKER
        check(self._get(marker, 128) == (sha + "\n").encode(), "healthy site is not the selected version")
        home = self._get("/", 2 * 1024**2, html=True)
        login = self._get("/login", 2 * 1024**2, html=True)
        matches = sorted(set(ENTRY.findall(home)) & set(ENTRY.findall(login)))
        check(bool(matches), "home and login lack a common versioned entry asset")
        # Match the actual shipped bytes, not just 200 or the expected name.
        for raw in matches:
            path = raw.decode("ascii")
            asset = release / "public" / path.lstrip("/")
            if asset.is_file() and asset.stat().st_size <= 4 * 1024**2:
                with asset.open("rb") as stream:
                    digest = hashlib.file_digest(stream, "sha256").digest()
                if hashlib.sha256(self._get(path, 4 * 1024**2)).digest() == digest:
                    return
        raise Rejected("served entry asset does not match the selected release")

    def healthy(self, sha, release):
        for delay in (0, 1, 2, 4, 8, 8):
            time.sleep(delay)
            try:
                self.probe(sha, release)
                return
            except (OSError, http.client.HTTPException, Rejected):
                pass
        raise Rejected("site failed version and health verification")


class Deploy:
    def __init__(self, store, host):
        self.store = store
        self.host = host
        self.releases = store / "releases"
        self.receipts = store / "receipts"
        self.pending = store / "pending.json"
        self.current = store / "current"

    def path(self, sha):
        path = self.releases / git_sha(sha)
        check(path.is_dir() and not path.is_symlink() and
              (path / "public" / MARKER).read_bytes() == (sha + "\n").encode(),
              "baseline release directory or marker invalid")
        return path

    def selected(self):
        target = os.readlink(self.current)
        check(target.startswith("releases/"), "unknown baseline pointer")
        sha = git_sha(target.removeprefix("releases/"))
        self.path(sha)
        return sha

    def point(self, sha):
        self.path(sha)
        candidate = self.store / ".next"
        candidate.unlink(missing_ok=True)
        candidate.symlink_to("releases/" + sha, target_is_directory=True)
        os.replace(candidate, self.current)
        sync_dir(self.store)

    @contextlib.contextmanager
    def lock(self):
        fd = os.open(self.store / "deploy.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        try:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as e:
                raise Rejected("another verified release is in progress") from e
            yield
        finally:
            os.close(fd)

    def ack_path(self, sha):
        return self.receipts / (git_sha(sha) + ".json")

    def clear_pending(self):
        self.pending.unlink()
        sync_dir(self.store)

    def rollback(self, previous, candidate, run):
        # Rollback intentionally needs no GitHub connection.
        self.point(previous)
        self.host.activate()
        self.host.healthy(previous, self.path(previous))
        atomic_json(self.ack_path(candidate), {"state": "rolled_back", "sha": candidate, "run": run})
        self.clear_pending()

    def recover(self):
        if not self.pending.is_file():
            return
        pending = json.loads(self.pending.read_text())
        previous = git_sha(pending["previous"])
        candidate = git_sha(pending["candidate"])
        run = positive(pending["run"])
        if self.ack_path(candidate).is_file():
            ack = json.loads(self.ack_path(candidate).read_text())
            if ack == {"state": "deployed", "sha": candidate, "run": run, "previous": previous}:
                try:
                    check(self.selected() == candidate, "interrupted pointer update")
                    self.host.healthy(candidate, self.path(candidate))
                    self.clear_pending()
                    return
                except (Rejected, OSError):
                    pass
        self.rollback(previous, candidate, run)

    def apply(self, candidate, prepared, revalidate):
        # Called only under the lock after independent GitHub verification.
        check(not self.pending.exists(), "an incomplete release requires local recovery")
        previous = self.selected()
        if previous == candidate.sha or self.ack_path(candidate.sha).exists():
            return "already_processed"
        self.host.check_runtime()
        self.host.healthy(previous, self.path(previous))
        candidate_path = self.releases / candidate.sha
        check(not candidate_path.exists(), "an unacknowledged staging directory needs review")
        # The temporary unpack directory is on the SAME volume for atomic publishing.
        revalidate(previous, candidate.sha)
        atomic_json(self.pending, {"previous": previous, "candidate": candidate.sha, "run": candidate.run_id})
        prepared.rename(candidate_path)
        sync_dir(self.releases)
        try:
            self.point(candidate.sha)
            self.host.activate()
            self.host.healthy(candidate.sha, candidate_path)
        except (OSError, Rejected, subprocess.SubprocessError):
            self.rollback(previous, candidate.sha, candidate.run_id)
            return "rolled_back"
        atomic_json(self.ack_path(candidate.sha), {"state": "deployed", "sha": candidate.sha, "run": candidate.run_id, "previous": previous})
        self.clear_pending()
        return "deployed"

    def rollback_last(self):
        with self.lock():
            self.recover()
            candidate = self.selected()
            ack = json.loads(self.ack_path(candidate).read_text())
            check(ack.get("sha") == candidate and ack.get("state") == "deployed",
                  "no previous verified release available for rollback")
            previous = git_sha(ack.get("previous"))
            self.path(previous)
            run = positive(ack.get("run"))
            atomic_json(self.pending, {"previous": previous, "candidate": candidate, "run": run})
            self.rollback(previous, candidate, run)
            return {"state": "rolled_back", "sha": candidate, "restored": previous}


def dry_run(api, pinned, run_id):
    """Network reads and temporary scratch only; no Docker, release store or persistent state."""
    candidate = verify_run(api, pinned, run_id, live=False)
    raw = archive_bytes(api, candidate.package, MAX_ZIP)
    with tempfile.TemporaryDirectory(prefix="xreels-release-check-") as directory:
        verified_payload(raw, candidate.sha, Path(directory))
    return {"state": "verified_dry_run", "sha": candidate.sha, "run": candidate.run_id}


def pull(api_factory, pinned, rollout):
    # Recover the local journal before making any network request, including credentials.
    with rollout.lock():
        rollout.recover()
        api = api_factory()
        head = git_sha(api.json("/git/ref/heads/main")["object"]["sha"])
        listing = api.json(f"/actions/workflows/{pinned.workflow_id}/runs"
                           f"?branch=main&event=push&status=success&head_sha={head}&per_page=10")
        previous = rollout.selected()
        rejected = None
        for run in listing["workflow_runs"]:
            sha = git_sha(run.get("head_sha"))
            if sha != head or sha == previous or rollout.ack_path(sha).exists():
                continue
            try:
                candidate = verify_run(api, pinned, run.get("id"), live=True)
                verify_code_only(api, previous, candidate.sha, pinned=pinned)
            except Rejected as error:
                rejected = str(error)
                continue  # Manual, expired, unprotected and non-web changes are not release requests.
            raw = archive_bytes(api, candidate.package, MAX_ZIP)
            with tempfile.TemporaryDirectory(prefix=".staging-", dir=rollout.releases) as directory:
                dest = Path(directory) / "web"
                dest.mkdir(mode=0o755)
                verified_payload(raw, candidate.sha, dest)

                def revalidate(old, new):
                    again = verify_run(api, pinned, candidate.run_id, live=True)
                    check(again == candidate, "release changed before applying")
                    verify_code_only(api, old, new, pinned=pinned)
                    _check_main(api, new, pinned)

                outcome = rollout.apply(candidate, dest, revalidate)
                return {"state": outcome, "sha": candidate.sha, "run": candidate.run_id, "pr": candidate.pr}
        state = {"state": "no_new_trusted_run"}
        if rejected:
            state.update(sha=head, reason=rejected)
        return state


def read_github():
    return GitHub(token=mint_read_token())


def main():
    parser = argparse.ArgumentParser(allow_abbrev=False)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", type=int, metavar="GITHUB_RUN_ID")
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--rollback-last", action="store_true")
    args = parser.parse_args()
    try:
        enabled, pinned, image, project = read_policy()
        if args.apply:
            check(enabled, "live releases disabled in local policy")
        if args.apply or args.rollback_last:
            for directory in (STORE, STORE / "releases", STORE / "receipts"):
                trusted_dir(directory)
        if args.rollback_last:
            result = Deploy(STORE, Host(image=image, project=project)).rollback_last()
        elif args.apply:
            result = pull(read_github, pinned, Deploy(STORE, Host(image=image, project=project)))
        else:
            result = dry_run(read_github(), pinned, args.dry_run)
        print(json.dumps(result, sort_keys=True))
    except (Rejected, ReaderError) as e:
        print(json.dumps({"state": "refused", "reason": str(e)}))
        return 2
    except Exception as e:
        # HTTP exceptions can include signed URLs, and subprocess output may contain private data.
        print(json.dumps({"state": "blocked", "error_kind": type(e).__name__}))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
