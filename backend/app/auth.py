"""Minimal JWT auth (HS256) + password hashing, no extra dependencies."""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time

import logging

_log = logging.getLogger("bugmark.auth")
_env = os.environ.get("BUGMARK_ENV", "development").strip().lower()
SECRET = os.environ.get("BUGMARK_SECRET", "").strip()
if _env in ("prod", "production"):
    if len(SECRET) < 32:
        raise RuntimeError(
            "BUGMARK_SECRET must be set to at least 32 characters in production")
elif not SECRET:
    # Dev only: ephemeral-per-process fallback would break tokens on restart,
    # so keep a clearly-labelled dev value and warn loudly.
    SECRET = "dev-secret-change-me"
    _log.warning("BUGMARK_SECRET is not set; using insecure development secret. "
                 "Set BUGMARK_SECRET (>=32 chars) and BUGMARK_ENV=production in prod.")


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 120_000)
    return f"{salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, expected = stored.split("$", 1)
    except ValueError:
        return False
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 120_000)
    return hmac.compare_digest(digest.hex(), expected)


def create_token(email: str, role: str = "member", hours: int = 72) -> str:
    header = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = _b64(json.dumps({
        "sub": email, "role": role, "exp": int(time.time()) + hours * 3600,
    }).encode())
    signature = _b64(hmac.new(SECRET.encode(), f"{header}.{payload}".encode(),
                              hashlib.sha256).digest())
    return f"{header}.{payload}.{signature}"


def verify_token(token: str) -> dict | None:
    try:
        header, payload, signature = token.split(".")
        expected = _b64(hmac.new(SECRET.encode(), f"{header}.{payload}".encode(),
                                 hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        claims = json.loads(_unb64(payload))
        if claims.get("exp", 0) < time.time():
            return None
        return claims
    except Exception:
        return None
