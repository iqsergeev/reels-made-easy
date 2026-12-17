"""Reject a release if its .output browser chunks lack the approved public pair."""
import base64
import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit


def public_https(raw: str) -> bool:
    if not raw or re.search(r"\s|\\", raw):
        return False
    try:
        url = urlsplit(raw)
        return bool(
            url.scheme == "https" and url.hostname and not url.username and not url.password
            and "#" not in raw and "?" not in raw
        )
    except ValueError:
        return False


def public_key(key: str) -> bool:
    if not key or len(key) > 4096:
        return False
    if re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]{16,}", key):
        return True
    if not re.fullmatch(r"[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){2}", key):
        return False
    try:
        body = key.split(".")[1]
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        return isinstance(payload, dict) and payload.get("role") == "anon"
    except (ValueError, UnicodeError):
        return False


def literals(value: str) -> tuple[bytes, bytes, bytes]:
    return (
        json.dumps(value, ensure_ascii=False).encode("utf-8"),
        (chr(96) + value.replace(chr(96), chr(92) + chr(96)) + chr(96)).encode("utf-8"),
        ("'" + value.replace("'", "\\'") + "'").encode("utf-8"),
    )


def verify(root: Path) -> bool:
    url = os.environ.get("VITE_SUPABASE_URL", "")
    key = os.environ.get("VITE_SUPABASE_PUBLISHABLE_KEY", "")
    if not public_https(url) or not public_key(key) or root.is_symlink():
        return False
    urls, keys = literals(url), literals(key)
    # Both must be in the same client module. A mere HTTP 200, server-only config
    # or a key in an unrelated asset is not evidence of a usable client.
    for path in root.glob("*.js"):
        if not path.is_file() or path.is_symlink() or path.stat().st_size > 6 * 1024**2:
            continue
        asset = path.read_bytes()
        if (b'Missing Supabase environment variable(s):' in asset
                and any(value in asset for value in urls) and any(value in asset for value in keys)):
            return True
    return False


if __name__ == "__main__":
    if not verify(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".output/public/assets")):
        print("Rejected: approved public browser configuration was not verified in the client build.", file=sys.stderr)
        sys.exit(1)
    print("Public browser configuration verified in built client.")
