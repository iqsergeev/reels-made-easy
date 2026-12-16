from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
import base64
import io
import json
import os
from pathlib import Path
import ssl
import stat
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request

import github_app_reader as reader
import runner


# Deliberately fake. No test makes a network request or opens real App credentials.
JWT = "synthetic.header.signature"
TOKEN = "ghs_synthetic_token_for_tests_only"


def timestamp(minutes):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")


def token_response(**overrides):
    return {"token": TOKEN, "expires_at": timestamp(59),
            "repository_selection": "selected", "repositories": [
                {"id": 1453749342, "full_name": "iqsergeev/reels-made-easy"}],
            "permissions": {"actions": "read", "contents": "read", "metadata": "read"}, **overrides}


def fake_response(opener, data, status=201):
    stream = io.BytesIO(json.dumps(data).encode("ascii"))
    stream.status = status
    opener.return_value.open.return_value = stream


def signature_part(encoded):
    return base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))


class ReaderTest(unittest.TestCase):
    def test_post_scopes_request_and_validates_actual_short_lived_grant(self):
        with patch.object(reader, "github_https_opener") as opener:
            fake_response(opener, token_response())
            self.assertEqual(reader._request_token(456, JWT), TOKEN)
        args, kwargs = opener.return_value.open.call_args
        self.assertEqual(len(args), 1)
        request = args[0]
        self.assertEqual(kwargs, {"timeout": 12})
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.full_url, "https://api.github.com/app/installations/456/access_tokens")
        self.assertEqual(request.get_header("Authorization"), "Bearer " + JWT)
        self.assertEqual(json.loads(request.data),
                         {"repository_ids": [1453749342], "permissions": {"actions": "read", "contents": "read"}})

    def test_rejects_malformed_broad_or_expired_grants(self):
        changes = (
            {"permissions": {"actions": "write", "contents": "read"}},
            {"permissions": {"actions": "read", "contents": "read", "issues": "read"}},
            {"permissions": {"actions": "read"}},
            {"repositories": [{"id": 1453749343, "full_name": "iqsergeev/reels-made-easy"}]},
            {"repositories": [{"id": 1453749342, "full_name": "other/repo"}]},
            {"repositories": []}, {"repositories": token_response()["repositories"] * 2},
            {"repository_selection": "all"}, {"token": JWT}, {"token": TOKEN + "\r\n"},
            {"expires_at": timestamp(-1)}, {"expires_at": timestamp(61)}, {"expires_at": timestamp(1)},
            {"token": None}, {"expires_at": None}, {"repositories": None},
        )
        with patch.object(reader, "github_https_opener") as opener:
            for change in changes:
                fake_response(opener, token_response(**change))
                with self.subTest(change=change), self.assertRaises(reader.ReaderError):
                    reader._request_token(456, JWT)
            fake_response(opener, token_response(), status=302)
            with self.assertRaisesRegex(reader.ReaderError, "did not issue"):
                reader._request_token(456, JWT)
            fake_response(opener, token_response(extra="z" * 65000 + "z" * 1000))
            with self.assertRaisesRegex(reader.ReaderError, "too large"):
                reader._request_token(456, JWT)

    def test_fixed_transport_does_not_redirect_use_proxies_or_enable_tls_key_logging(self):
        with patch.dict(os.environ, {"HTTPS_PROXY": "https://example.invalid", "SSL_KEY_LOG_FILE": "/outside",
                                     "SSLKEYLOGFILE": "/outside", "SSL_CERT_FILE": "/outside"}):
            opener = reader.github_https_opener()
        no_redirect = next(h for h in opener.handlers if isinstance(h, reader.NoRedirect))
        self.assertIsNone(no_redirect.redirect_request(None, None, 302, "", {}, "https://example.invalid"))
        self.assertFalse(any(isinstance(h, urllib.request.ProxyHandler) and h.proxies for h in opener.handlers))
        tls = next(h for h in opener.handlers if isinstance(h, urllib.request.HTTPSHandler))
        self.assertEqual(tls._context.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(tls._context.check_hostname)
        self.assertIsNone(tls._context.keylog_filename)

    def test_refuses_nonroot_untrusted_key_mode_and_symlinks(self):
        with patch.object(os, "geteuid", return_value=1000), patch.object(os, "open") as access:
            with self.assertRaisesRegex(reader.ReaderError, "requires root"):
                reader._open_directory()
            access.assert_not_called()
        for uid, mode, nlink in ((1000, 0o600, 1), (0, 0o644, 1), (0, 0o600, 2)):
            with (patch.object(os, "open", return_value=200) as access,
                  patch.object(os, "fstat", return_value=SimpleNamespace(
                      st_uid=uid, st_mode=stat.S_IFREG | mode, st_nlink=nlink, st_size=1)),
                  patch.object(os, "close") as close):
                with self.assertRaisesRegex(reader.ReaderError, "root-owned 0600"):
                    reader._open_private_file(110, "app.pem", 4096)
                close.assert_called_once_with(200)
                self.assertEqual(access.call_args.kwargs, {"dir_fd": 110})
                self.assertTrue(access.call_args.args[1] & os.O_NOFOLLOW)
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            (folder / "app.pem").symlink_to("elsewhere")
            fd = os.open(work, reader.DIR_FLAGS)
            try:
                with self.assertRaises(OSError):
                    reader._open_private_file(fd, "app.pem", 4096)
            finally:
                os.close(fd)

    def test_local_key_fd_signs_rs256_during_synthetic_mint_without_secrets_in_subprocess_args(self):
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            pem, pub, signature = [folder / name for name in ("app.pem", "app.pub", "signature")]
            openssl = "/usr/bin/openssl"
            subprocess.run([openssl, "genpkey", "-algorithm", "RSA", "-out", str(pem),
                            "-pkeyopt", "rsa_keygen_bits:2048"], check=True, stderr=subprocess.DEVNULL)
            subprocess.run([openssl, "pkey", "-in", str(pem), "-pubout", "-out", str(pub)], check=True)
            (folder / "app.json").write_text('{"app_id":123,"installation_id":456}')
            fd = os.open(work, reader.DIR_FLAGS)
            real_open = os.open
            def fixture_open(directory, name, maximum):
                self.assertIn(name, {"app.json", "app.pem"})
                return real_open(name, reader.FILE_FLAGS, dir_fd=directory)
            with (patch.object(reader, "_open_directory", return_value=fd),
                  patch.object(reader, "_open_private_file", side_effect=fixture_open),
                  patch.object(reader, "github_https_opener") as opener,
                  patch.object(subprocess, "run", wraps=subprocess.run) as spawn):
                fake_response(opener, token_response())
                self.assertEqual(reader.mint_read_token(), TOKEN)
            request = opener.return_value.open.call_args.args[0]
            authorization = request.get_header("Authorization")
            token = authorization.removeprefix("Bearer ")
            header, claims, signed = token.split(".")
            self.assertEqual(json.loads(signature_part(header)), {"alg": "RS256", "typ": "JWT"})
            data = json.loads(signature_part(claims))
            self.assertEqual(data["iss"], "123")
            self.assertEqual(data["exp"] - data["iat"], 540)
            self.assertTrue(data["iat"] < datetime.now(timezone.utc).timestamp() < data["exp"])
            self.assertEqual(request.full_url, "https://api.github.com/app/installations/456/access_tokens")
            args, kw = spawn.call_args
            self.assertEqual(kw["input"], f"{header}.{claims}".encode("ascii"))
            self.assertIn(f"/proc/self/fd/{kw['pass_fds'][0]}", args[0])
            self.assertNotIn(TOKEN, " ".join(args[0]))
            self.assertNotIn(token, " ".join(args[0]))
            self.assertNotIn(str(pem), " ".join(args[0]))
            self.assertNotIn("SSLKEYLOGFILE", kw["env"])
            signature.write_bytes(signature_part(signed))
            subprocess.run([openssl, "dgst", "-sha256", "-verify", str(pub), "-signature", str(signature)],
                           input=kw["input"], check=True, capture_output=True)
            with self.assertRaises(OSError):
                os.fstat(fd)

    def test_safe_failure_closes_http_error_without_exposing_its_contents(self):
        err = urllib.error.HTTPError("https://api.github.com", 401, TOKEN, {}, io.BytesIO(TOKEN.encode()))
        with patch.object(reader, "_open_directory", side_effect=err):
            with self.assertRaisesRegex(reader.ReaderError, "^could not mint the read-only GitHub App token$") as caught:
                reader.mint_read_token()
        self.assertIsNone(caught.exception.__cause__)
        self.assertTrue(err.fp.closed)
        self.assertNotIn(TOKEN, str(caught.exception))

    def test_enabled_runner_passes_lazy_reader_to_locked_pull(self):
        with (patch.object(sys, "argv", ["runner.py", "--apply"]),
              patch.object(runner, "read_policy", return_value=(True, "pin", "", "")),
              patch.object(runner, "trusted_dir"), patch.object(runner, "Deploy") as deploy,
              patch.object(runner, "pull", return_value={"state": "no_new_approved_run"}) as pull,
              patch.object(runner, "mint_read_token", return_value=TOKEN) as mint,
              patch.object(runner, "GitHub") as gh, redirect_stdout(io.StringIO())):
            self.assertEqual(runner.main(), 0)
            mint.assert_not_called()
            gh.assert_not_called()
            factory, pin, state = pull.call_args.args
            self.assertEqual(pin, "pin")
            self.assertIs(state, deploy.return_value)
            self.assertIs(factory(), gh.return_value)
            mint.assert_called_once_with()
            gh.assert_called_once_with(token=TOKEN)

    def test_runner_requires_minted_token_for_dry_run_and_does_not_mint_when_apply_disabled(self):
        with (patch.object(runner, "read_policy", return_value=(False, "pin", "", "")),
              patch.object(runner, "mint_read_token", return_value=TOKEN) as mint,
              patch.object(runner, "GitHub") as gh,
              patch.object(runner, "dry_run", return_value={"state": "verified_dry_run"}) as dry,
              redirect_stdout(io.StringIO()) as output):
            with patch.object(sys, "argv", ["runner.py", "--apply"]):
                self.assertEqual(runner.main(), 2)
                mint.assert_not_called()
                gh.assert_not_called()
            with patch.object(sys, "argv", ["runner.py", "--dry-run", "1"]):
                self.assertEqual(runner.main(), 0)
                mint.assert_called_once_with()
                gh.assert_called_once_with(token=TOKEN)
                dry.assert_called_once_with(gh.return_value, "pin", 1)
                mint.side_effect = reader.ReaderError("not configured")
                self.assertEqual(runner.main(), 2)
                self.assertEqual(gh.call_count, 1)
            self.assertNotIn(TOKEN, output.getvalue())


if __name__ == "__main__":
    unittest.main()
