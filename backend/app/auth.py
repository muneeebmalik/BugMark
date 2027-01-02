"""JWT auth (HS256) + password hashing, no extra dependencies.

Tokens carry iss/aud/iat/exp/jti and a token-version (tv) claim. Bumping a
user's tokenVersion in the DB revokes every outstanding token (logout /
role change), which a purely stateless JWT cannot do on its own.
"""

import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time

_log = logging.getLogger("bugmark.auth")
_env = os.environ.get("BUGMARK_ENV", "development").strip().lower()
SECRET = os.environ.get("BUGMARK_SECRET", "")
if SECRET and len(SECRET) < 32:
    raise RuntimeError("BUGMARK_SECRET must be at least 32 characters")
if _env in ("prod", "production"):
    if not SECRET:
        raise RuntimeError(
            "BUGMARK_SECRET must be set to at least 32 characters in production")
elif not SECRET:
    # Never fall back to a known string: the Docker image used to ship
    # without BUGMARK_ENV=production, so anyone who had read this file
    # could forge a token for any account. A per-process random secret
    # keeps local dev working and is useless to an attacker; tokens
    # simply stop verifying when the process restarts.
    SECRET = secrets.token_hex(32)
    _log.warning("BUGMARK_SECRET is not set; using a random per-process "
                 "secret. Tokens will not survive a restart. Set "
                 "BUGMARK_SECRET (>=32 chars) for anything real.")

ISSUER = "bugmark-api"
AUDIENCE = "bugmark-dashboard"
PBKDF2_ITERATIONS = 600_000  # OWASP guidance for PBKDF2-HMAC-SHA256
LEGACY_ITERATIONS = 120_000  # hashes created before the bump still verify


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(),
                                 bytes.fromhex(salt), PBKDF2_ITERATIONS)
    return f"pbkdf2${PBKDF2_ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        parts = stored.split("$")
        if parts[0] == "pbkdf2":
            iterations, salt, expected = int(parts[1]), parts[2], parts[3]
        else:  # legacy "salt$digest" format
            iterations, salt, expected = LEGACY_ITERATIONS, parts[0], parts[1]
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(),
                                     bytes.fromhex(salt), iterations)
    except (ValueError, IndexError):
        return False
    return hmac.compare_digest(digest.hex(), expected)


def create_token(email: str, role: str = "member", hours: int = 24,
                 token_version: int = 0) -> str:
    now = int(time.time())
    header = _b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = _b64(json.dumps({
        "sub": email, "role": role, "iss": ISSUER, "aud": AUDIENCE,
        "iat": now, "exp": now + hours * 3600,
        "jti": secrets.token_hex(8), "tv": token_version,
    }).encode())
    signature = _b64(hmac.new(SECRET.encode(), f"{header}.{payload}".encode(),
                              hashlib.sha256).digest())
    return f"{header}.{payload}.{signature}"


def verify_token(token: str) -> dict | None:
    try:
        header, payload, signature = token.split(".")
        if json.loads(_unb64(header)).get("alg") != "HS256":
            return None
        expected = _b64(hmac.new(SECRET.encode(), f"{header}.{payload}".encode(),
                                 hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        claims = json.loads(_unb64(payload))
        if claims.get("iss") != ISSUER or claims.get("aud") != AUDIENCE:
            return None
        if claims.get("exp", 0) < time.time():
            return None
        return claims
    except Exception:
        return None
