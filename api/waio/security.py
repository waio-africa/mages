"""Passwords, access codes and signed session tokens — standard library only."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import warnings

_SECRET = os.getenv("WAIO_SECRET", "")
if not _SECRET:
    # Dev fallback: sessions are invalidated on every restart. Set WAIO_SECRET in production.
    _SECRET = secrets.token_hex(32)
    warnings.warn("WAIO_SECRET is not set; using a random per-process secret (dev only).")

STUDENT_TTL = 60 * 60 * 24 * 30  # 30 days
STAFF_TTL = 60 * 60 * 24 * 7  # 7 days
RESET_TTL = 60 * 30  # 30 minutes

# Access-code alphabet without look-alikes (0/O, 1/I/L).
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


# ─── Passwords (coaches / admins) ───
def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 210_000)
    return f"pbkdf2_sha256$210000${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iters, salt_hex, digest_hex = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), int(iters))
        return hmac.compare_digest(digest.hex(), digest_hex)
    except (ValueError, AttributeError):
        return False


# ─── Student access codes ───
def normalize_code(code: str) -> str:
    return "".join(code.split()).upper()


def hash_code(code: str) -> str:
    """Codes are looked up by hash so a database leak does not expose working codes."""
    return hmac.new(_code_pepper(), normalize_code(code).encode(), hashlib.sha256).hexdigest()


def _code_pepper() -> bytes:
    # Separate from the session secret so rotating sessions does not invalidate codes.
    return os.getenv("WAIO_CODE_PEPPER", "waio-access-code-v1").encode()


def generate_code(country_code: str) -> str:
    """e.g. ML-7KQ4-X9P2 (≈ 40 bits of entropy)."""
    body = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(8))
    return f"{country_code.upper()}-{body[:4]}-{body[4:]}"


# ─── Session tokens (HMAC-SHA256 signed, JWT-like) ───
def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def issue_token(user_id: str, role: str, ttl: int, demo: bool = False) -> str:
    payload = {"sub": user_id, "role": role, "exp": int(time.time()) + ttl}
    if demo:
        payload["demo"] = True
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    sig = _b64(hmac.new(_SECRET.encode(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def read_token(token: str) -> dict | None:
    try:
        body, sig = token.split(".")
        expected = _b64(hmac.new(_SECRET.encode(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        payload = json.loads(_unb64(body))
        if payload.get("exp", 0) < time.time():
            return None
        if payload.get("purpose"):
            return None
        return payload
    except (ValueError, json.JSONDecodeError):
        return None


def password_fingerprint(password_hash: str) -> str:
    """Short digest of the current password hash so changing the password invalidates old reset links."""
    return hashlib.sha256((password_hash or "").encode()).hexdigest()[:16]


def issue_reset_token(user_id: str, password_hash: str, ttl: int = RESET_TTL) -> str:
    payload = {
        "sub": user_id,
        "purpose": "pw_reset",
        "fp": password_fingerprint(password_hash),
        "exp": int(time.time()) + ttl,
    }
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    sig = _b64(hmac.new(_SECRET.encode(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def read_reset_token(token: str) -> dict | None:
    try:
        body, sig = token.split(".")
        expected = _b64(hmac.new(_SECRET.encode(), body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        payload = json.loads(_unb64(body))
        if payload.get("purpose") != "pw_reset":
            return None
        if payload.get("exp", 0) < time.time():
            return None
        return payload
    except (ValueError, json.JSONDecodeError):
        return None
