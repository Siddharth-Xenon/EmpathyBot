"""Shared FastAPI dependencies: LLM provider, authentication, and owner-scoped services.

Authentication model
--------------------
Every data route depends on ``get_current_user`` (or ``get_current_user_id``),
which validates the ``Authorization: Bearer <jwt>`` header. The resolved
``user_id`` is the therapist who owns the data; the service providers below
construct services already scoped to that therapist, so route handlers never
have to remember to pass it.
"""

from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import get_database
from app.models.user import UserInDB
from app.repositories.user_repository import UserRepository
from app.security import JWTError, decode_access_token
from app.services.client_service import ClientService
from app.services.llm.base_llm import BaseLLM
from app.services.llm.gemini_service import GeminiService
from app.services.session_service import SessionService

# auto_error=False so a *missing* token returns our 401 (below) rather than the
# 403 HTTPBearer raises by default — keeps "not authenticated" consistent.
bearer_scheme = HTTPBearer(auto_error=False)

_CREDENTIALS_EXCEPTION = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
)


def get_llm_service() -> BaseLLM:
    return GeminiService()


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> UserInDB:
    """Resolve the authenticated therapist from the bearer token.

    Raises 401 if the token is missing, malformed, expired, or the user no
    longer exists / is disabled.
    """
    if credentials is None or not credentials.credentials:
        raise _CREDENTIALS_EXCEPTION
    try:
        payload = decode_access_token(credentials.credentials)
    except JWTError:
        raise _CREDENTIALS_EXCEPTION

    user_id = payload.get("sub")
    if not user_id:
        raise _CREDENTIALS_EXCEPTION

    db = await get_database()
    user = await UserRepository(db).get_by_id(user_id)
    if not user or not user.get("is_active", True):
        raise _CREDENTIALS_EXCEPTION

    return UserInDB(**user)


async def get_current_user_id(
    current_user: UserInDB = Depends(get_current_user),
) -> str:
    """Convenience dependency returning just the authenticated therapist's id."""
    return current_user.id


async def get_client_service(
    user_id: str = Depends(get_current_user_id),
) -> ClientService:
    """A ClientService scoped to the authenticated therapist."""
    db = await get_database()
    return ClientService(db, user_id)


async def get_session_service(
    user_id: str = Depends(get_current_user_id),
) -> SessionService:
    """A SessionService scoped to the authenticated therapist."""
    db = await get_database()
    return SessionService(db, user_id)
