"""CI smoke for the real packaged Nitro local app; no Docker, remote credentials or production."""
from pathlib import Path
import hashlib
import http.client
import re
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from package import MARKER, unpack


ENTRY = re.compile(rb'<script\b(?=[^>]*\btype="module")[^>]*\bsrc="(/assets/index-[A-Za-z0-9_-]{6,}\.js)"[^>]*>')


class Rejected(Exception):
    pass


def check(ok, text):
    if not ok:
        raise Rejected(text)


class LocalServer:
    def __init__(self, port):
        self.port = port

    def _get(self, path, maximum, html=False):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=8)
        try:
            conn.request("GET", path, headers={"Accept-Encoding": "identity"})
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


def smoke(sha, bundle):
    with tempfile.TemporaryDirectory(prefix="xreels-real-nitro-") as directory:
        work = Path(directory)
        unpack(sha, bundle, work)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        node = shutil.which("node")
        if not node:
            raise RuntimeError("Node is not available")
        with subprocess.Popen([node, "server/index.mjs"], cwd=work, stdout=subprocess.DEVNULL,
                              stderr=subprocess.DEVNULL, env={
                                  "PATH": os.defpath, "PORT": str(port), "HOST": "127.0.0.1",
                                  "NODE_ENV": "production",
                                  "SUPABASE_URL": "http://127.0.0.1:1",
                                  "SUPABASE_PUBLISHABLE_KEY": "offline-test-key",
                              }) as process:
            try:
                last = None
                for _ in range(50):
                    if process.poll() is not None:
                        raise RuntimeError("packaged Node server failed to start")
                    try:
                        LocalServer(port).probe(sha, work)
                        print("packaged Nitro server: /, /login, exact SHA and entry asset verified")
                        return
                    except (OSError, Rejected) as error:
                        last = error if isinstance(error, Rejected) else None
                        time.sleep(0.1)
                raise RuntimeError("packaged Node server failed the health check") from last
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()


if __name__ == "__main__":
    smoke(sys.argv[1], Path(sys.argv[2]))
