"""Package only standalone Node/Nitro build files for the web dry run."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tarfile

SHA = re.compile(r"[0-9a-f]{40}\Z")
MARKER = "_xreels_release.txt"
STATIC = {".css", ".js", ".jpg", ".png", ".webp", ".svg", ".woff2", ".ttf", ".mp3",
          ".mp4", ".ico", ".html", ".webmanifest", ".xml"}


def mark_build(sha, public=Path("public")):
    if not SHA.fullmatch(sha):
        raise ValueError("invalid SHA")
    # Nitro only indexes assets that exist before the build.
    with (public / MARKER).open("x") as marker:
        marker.write(sha + "\n")


def allowed(name):
    parts = name.split("/")
    if any(not p or p.startswith(".") or "\\" in p or not p.isprintable() for p in parts):
        return False
    suffix = PurePosixPath(name).suffix
    if parts[0] == "server":
        return suffix in {".js", ".mjs", ".cjs", ".node"} or parts[-1] == "package.json"
    if parts[0] == "public":
        return suffix in STATIC or name in {"public/" + MARKER, "public/robots.txt", "public/llms.txt"} or \
            bool(re.fullmatch(r"public/[0-9a-f]{32}\.txt", name))
    return name == "nitro.json"


def manifest(sha, bundle):
    if not SHA.fullmatch(sha) or not 0 < bundle.stat().st_size <= 96 * 1024**2:
        raise ValueError("invalid SHA or archive size")
    with bundle.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"schema": 1, "sha": sha, "service": "web", "sha256": digest}


def package(sha, out, source=Path(".output")):
    if source.is_symlink() or not source.is_dir():
        raise ValueError("expected local build directory")
    out.mkdir(parents=True, exist_ok=False)
    bundle = out / "site.tar.gz"
    with tarfile.open(bundle, "x:gz") as archive:
        for path in sorted(source.rglob("*")):
            name = path.relative_to(source).as_posix()
            if path.is_symlink():
                raise ValueError("unexpected symlink")
            if path.is_dir():
                continue
            if not path.is_file() or not allowed(name) or path.stat().st_nlink != 1:
                raise ValueError("unexpected build member")
            archive.add(path, arcname=name, recursive=False)
    (out / "release.json").write_text(json.dumps(manifest(sha, bundle)) + "\n")


def unpack(sha, out, dest):
    bundle = out / "site.tar.gz"
    if json.loads((out / "release.json").read_text()) != manifest(sha, bundle):
        raise ValueError("mismatched manifest")
    total = 0
    with tarfile.open(bundle, "r:gz") as archive:
        for i, member in enumerate(archive):
            total += member.size
            if (not allowed(member.name) or member.type not in (tarfile.REGTYPE, tarfile.AREGTYPE)
                    or i >= 10000 or member.size < 0 or total > 384 * 1024**2):
                raise ValueError("unapproved archive member")
            target = dest / member.name
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as file, archive.extractfile(member) as stream:
                shutil.copyfileobj(stream, file)
    if (not (dest / "server/index.mjs").is_file()
            or (dest / "public" / MARKER).read_bytes() != (sha + "\n").encode()
            or json.loads((dest / "nitro.json").read_text())["preset"] != "node-server"):
        raise ValueError("not the expected Node/Nitro build")


if __name__ == "__main__":
    if sys.argv[1] == "--mark":
        mark_build(sys.argv[2])
    else:
        package(sys.argv[1], Path(sys.argv[2]))
