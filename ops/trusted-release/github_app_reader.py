"""Root-only, in-memory installation token for this one xReels repository."""
import base64
from datetime import datetime, timedelta, timezone
import json
import os
import re
import ssl
import stat
import subprocess
import urllib.error
import urllib.request

REPO = "iqsergeev/reels-made-easy"
REPO_ID = 1453749342
GITHUB = "https://api.github.com"
DIR_FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
FILE_FLAGS = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
PERMISSIONS = {"actions": "read", "contents": "read"}


class ReaderError(Exception):
    """Fixed, safe error messages only; never includes API response or credentials."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def github_https_opener():
    # Keep certificate trust and TLS key logging independent of environment.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_verify_locations(cafile="/etc/ssl/certs/ca-certificates.crt")
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect(),
                                      urllib.request.HTTPSHandler(context=context))


def _open_directory():
    if os.geteuid() != 0:
        raise ReaderError("GitHub App reader requires root")
    fd = os.open("/", DIR_FLAGS)
    try:
        # Use a no-follow descriptor walk through fixed, root-owned directories.
        for child in ("etc", "xreels-release-reader"):
            info = os.fstat(fd)
            if info.st_uid != 0 or info.st_mode & 0o022:
                raise ReaderError("GitHub App credentials directory is untrusted")
            child_fd = os.open(child, DIR_FLAGS, dir_fd=fd)
            os.close(fd)
            fd = child_fd
        info = os.fstat(fd)
        if info.st_uid != 0 or stat.S_IMODE(info.st_mode) != 0o700:
            raise ReaderError("GitHub App credentials directory must be root-only")
        return fd
    except BaseException:
        os.close(fd)
        raise


def _open_private_file(directory, name, maximum):
    fd = os.open(name, FILE_FLAGS, dir_fd=directory)
    try:
        info = os.fstat(fd)
        if (info.st_uid != 0 or not stat.S_ISREG(info.st_mode)
                or stat.S_IMODE(info.st_mode) != 0o600 or info.st_nlink != 1
                or not 0 < info.st_size <= maximum):
            raise ReaderError("GitHub App config/key must be a root-owned 0600 regular file")
        return fd
    except BaseException:
        os.close(fd)
        raise


def _b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def _app_jwt(app_id, key_fd, now):
    ts = int(now.timestamp())
    claims = {"iat": ts - 60, "exp": ts + 8 * 60, "iss": str(app_id)}
    unsigned = _b64(b'{"alg":"RS256","typ":"JWT"}') + b"." + _b64(json.dumps(claims).encode("ascii"))
    # Path/FD is not a secret. The key stays on its descriptor; claims and signature use pipes.
    signed = subprocess.run(
        ["/usr/bin/openssl", "dgst", "-sha256", "-sign", f"/proc/self/fd/{key_fd}", "-passin", "pass:"],
        input=unsigned, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True, timeout=5,
        env={"PATH": "/usr/bin:/bin", "OPENSSL_CONF": "/dev/null"}, pass_fds=(key_fd,),
    ).stdout
    return (unsigned + b"." + _b64(signed)).decode("ascii")


def _request_token(installation_id, jwt):
    request = urllib.request.Request(
        f"{GITHUB}/app/installations/{installation_id}/access_tokens",
        data=json.dumps({"repository_ids": [REPO_ID], "permissions": PERMISSIONS}).encode("ascii"),
        headers={"Accept": "application/vnd.github+json", "Content-Type": "application/json",
                 "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "xreels-release-reader/1",
                 "Authorization": "Bearer " + jwt}, method="POST",
    )
    maximum = 64 * 1024
    with github_https_opener().open(request, timeout=12) as response:
        if response.status != 201:
            raise ReaderError("GitHub did not issue an installation token")
        raw = response.read(maximum + 1)
    if len(raw) > maximum:
        raise ReaderError("GitHub App response too large")
    body = json.loads(raw)
    if not isinstance(body, dict):
        raise ReaderError("invalid GitHub App response")
    repositories = body.get("repositories")
    permissions = body.get("permissions")
    if (body.get("repository_selection") != "selected"
            or not isinstance(repositories, list) or len(repositories) != 1
            or not isinstance(repositories[0], dict) or type(repositories[0].get("id")) is not int
            or repositories[0]["id"] != REPO_ID or repositories[0].get("full_name") != REPO
            or permissions not in (PERMISSIONS, {**PERMISSIONS, "metadata": "read"})):
        raise ReaderError("GitHub App token scope does not match the fixed read-only repository")
    token, expiry = body.get("token"), body.get("expires_at")
    if (not isinstance(token, str) or not re.fullmatch(r"ghs_[A-Za-z0-9._-]{16,4096}", token)
            or not isinstance(expiry, str) or not expiry.endswith("Z")):
        raise ReaderError("GitHub App token or expiry is invalid")
    remaining = datetime.fromisoformat(expiry) - datetime.now(timezone.utc)
    if not timedelta(minutes=10) <= remaining <= timedelta(hours=1):
        raise ReaderError("GitHub App token must be fresh and valid for at most one hour")
    return token


def mint_read_token():
    """Return one verified installation token to the caller; never print/cache it."""
    try:
        directory = _open_directory()
        try:
            with os.fdopen(_open_private_file(directory, "app.json", 4096), "rb") as stream:
                raw = stream.read(4097)
            config = json.loads(raw)
            if (len(raw) > 4096 or not isinstance(config, dict)
                    or set(config) != {"app_id", "installation_id"}
                    or not all(type(v) is int and 0 < v < 2**63 for v in config.values())):
                raise ReaderError("GitHub App reader requires exact numeric IDs")
            key_fd = _open_private_file(directory, "app.pem", 64 * 1024)
            try:
                jwt = _app_jwt(config["app_id"], key_fd, datetime.now(timezone.utc))
            finally:
                os.close(key_fd)
        finally:
            os.close(directory)
        return _request_token(config["installation_id"], jwt)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        # Do not expose subprocess stderr, signed headers, or the GitHub response body.
        if isinstance(error, urllib.error.HTTPError):
            error.close()
        raise ReaderError("could not mint the read-only GitHub App token") from None
