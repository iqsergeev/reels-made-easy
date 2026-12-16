"""CI smoke for the real packaged Nitro local app; no Docker, remote credentials or production."""
from pathlib import Path
import io
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import zipfile

from runner import Host
from verify import Rejected, verified_payload


class IsolatedHost(Host):
    def __init__(self, port):
        self.port = port

    def _get(self, path, maximum, html=False):
        return self._get_loopback(self.port, path, maximum, html)


def smoke(sha, bundle):
    # Recreate the upload ZIP shape using only staged files; no Actions or CDN credentials.
    zipped = io.BytesIO()
    with zipfile.ZipFile(zipped, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name in ("release.json", "site.tar.gz"):
            archive.write(bundle / name, arcname=name)
    with tempfile.TemporaryDirectory(prefix="xreels-real-nitro-") as directory:
        work = Path(directory)
        verified_payload(zipped.getvalue(), sha, work)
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
                        IsolatedHost(port).probe(sha, work)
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
