"""CI: package the standalone Node/Nitro output, not the repository or deployment config."""
import hashlib
import json
from pathlib import Path
import re
import sys
import tarfile

SHA = re.compile(r"[0-9a-f]{40}\Z")
MARKER = "_xreels_release.txt"


def mark_build(sha, public=Path("public")):
    if not SHA.fullmatch(sha):
        raise ValueError("invalid release SHA")
    # Nitro only serves indexed static assets. It must see the marker before building.
    with (public / MARKER).open("x") as marker:
        marker.write(sha + "\n")


def package(sha, out, source=Path(".output")):
    if not SHA.fullmatch(sha):
        raise ValueError("invalid release SHA")
    if json.loads((source / "nitro.json").read_text())["preset"] != "node-server":
        raise ValueError("not a node-server build")
    marker = source / "public" / MARKER
    if marker.is_symlink() or marker.read_text() != sha + "\n":
        raise ValueError("invalid build release marker")
    out.mkdir(parents=True, exist_ok=False)
    bundle = out / "site.tar.gz"
    with tarfile.open(bundle, "x:gz") as archive:
        for path in sorted(source.rglob("*")):
            relative = path.relative_to(source)
            # No env, private keys or arbitrary root files. No symlinks or special files.
            if relative.parts[0] not in {"public", "server", "package.json", "nitro.json"}:
                continue
            if any(part.startswith(".") or part.endswith((".key", ".pem", ".p12")) for part in relative.parts):
                raise ValueError("unexpected path in web build")
            if path.is_symlink() or not (path.is_dir() or path.is_file()):
                raise ValueError("unsupported web build member")
            # The VPS ignores archive modes, owner IDs and special metadata.
            archive.add(path, arcname=str(relative), recursive=False)
    with bundle.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    payload = {"schema": 1, "sha": sha, "service": "web", "sha256": digest}
    (out / "release.json").write_text(json.dumps(payload) + "\n")


if __name__ == "__main__":
    if sys.argv[1] == "--mark":
        mark_build(sys.argv[2])
    else:
        package(sys.argv[1], Path(sys.argv[2]))
