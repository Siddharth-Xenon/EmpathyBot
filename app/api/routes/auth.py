"""Authentication routes: register, login, and current-user lookup."""

import logging
from typing import Any, Dict, Union

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.dependencies import get_current_user
from app.config import settings
from app.database import get_database
from app.models.user import (
    TokenResponse,
    UserInDB,
    UserLogin,
    UserRegister,
    UserResponse,
)
from app.services.auth_service import AuthService

logger = logging.getLogger(__name__)

router = APIRouter()


async def _auth_service() -> AuthService:
    db = await get_database()
    return AuthService(db)


def _to_user_response(user: Union[Dict[str, Any], UserInDB]) -> UserResponse:
    """Build the public user representation from a DB dict or UserInDB."""
    if isinstance(user, UserInDB):
        return UserResponse(
            id=user.id, email=user.email, name=user.name, created_at=user.created_at
        )
    return UserResponse(
        id=user["_id"],
        email=user["email"],
        name=user["name"],
        created_at=user["created_at"],
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new therapist account",
    description=(
        "Creates a therapist account and returns a JWT access token so the "
        "client is logged in immediately. Disabled when REGISTRATION_ENABLED=false."
    ),
    responses={
        403: {"description": "Registration is disabled."},
        409: {"description": "An account with this email already exists."},
    },
)
async def register(data: UserRegister) -> TokenResponse:
    if not settings.registration_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Registration is currently disabled.",
        )
    service = await _auth_service()
    try:
        user = await service.register(data)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))

    token = service.issue_token(user)
    return TokenResponse(access_token=token, user=_to_user_response(user))


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Log in and receive an access token",
    description="Validates email/password and returns a JWT access token.",
    responses={401: {"description": "Invalid credentials or disabled account."}},
)
async def login(data: UserLogin) -> TokenResponse:
    service = await _auth_service()
    try:
        user = await service.authenticate(data.email, data.password)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e)
        )

    token = service.issue_token(user)
    return TokenResponse(access_token=token, user=_to_user_response(user))


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get the currently authenticated therapist",
    description="Returns the account associated with the supplied bearer token.",
    responses={401: {"description": "Missing or invalid token."}},
)
async def me(current_user: UserInDB = Depends(get_current_user)) -> UserResponse:
    return _to_user_response(current_user)
