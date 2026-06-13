"""Authentication primitives: password hashing and JWT access tokens.

Self-contained so it can be imported by services, repositories, and the
FastAPI auth dependency without pulling in route/HTTP concerns.

Password hashing uses bcrypt directly (no passlib) to avoid the well-known
passlib/bcrypt 4.x version-detection incompatibility. JWTs are signed with
HS256 using ``JWT_SECRET`` from the environment.
"""

import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import bcrypt
from jose import JWTError, jwt

from app.config import settings

logger = logging.getLogger(__name__)

# bcrypt truncates anything past 72 bytes and bcrypt>=4 raises on longer input,
# so we cap the encoded password ourselves (standard practice).
_BCRYPT_MAX_BYTES = 72

# If JWT_SECRET is not configured we fall back to a per-process random secret so
# local development works out of the box. The trade-off — tokens are invalidated
# on every restart — is acceptable in dev and forces a real secret in production.
# A hardcoded fallback secret is deliberately NOT used, since anyone could forge
# tokens with it.
if settings.jwt_secret:
    _SIGNING_SECRET = settings.jwt_secret
else:
    _SIGNING_SECRET = secrets.token_hex(32)
    logger.warning(
        "JWT_SECRET is not set — using an ephemeral per-process secret. "
        "Tokens will not survive a restart. Set JWT_SECRET in production."
    )


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password with bcrypt. Returns a UTF-8 hash string."""
    digest = bcrypt.hashpw(
        plain_password.encode("utf-8")[:_BCRYPT_MAX_BYTES], bcrypt.gensalt()
    )
    return digest.decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Return True if ``plain_password`` matches the stored bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8")[:_BCRYPT_MAX_BYTES],
            hashed_password.encode("utf-8"),
        )
    except (ValueError, TypeError):
        return False


def create_access_token(subject: str, extra_claims: Optional[dict] = None) -> str:
    """Create a signed JWT access token.

    Args:
        subject: The token subject — the therapist's user id (goes into ``sub``).
        extra_claims: Optional additional claims (e.g. email) to embed.
    """
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": subject,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
    }
    if extra_claims:
        payload.update(extra_claims)
    return jwt.encode(payload, _SIGNING_SECRET, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT. Raises ``jose.JWTError`` if invalid/expired."""
    return jwt.decode(token, _SIGNING_SECRET, algorithms=[settings.jwt_algorithm])


__all__ = [
    "hash_password",
    "verify_password",
    "create_access_token",
    "decode_access_token",
    "JWTError",
]
