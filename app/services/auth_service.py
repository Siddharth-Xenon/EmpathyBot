"""Business logic for therapist authentication: register, login, token issue."""

from typing import Any, Dict

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.models.user import UserRegister
from app.repositories.user_repository import UserRepository
from app.security import create_access_token, hash_password, verify_password


class AuthService:
    """Handles account creation and credential verification."""

    def __init__(self, db: AsyncIOMotorDatabase):
        self.users = UserRepository(db)

    async def register(self, data: UserRegister) -> Dict[str, Any]:
        """Create a new therapist account.

        Raises:
            ValueError: If an account with the email already exists.
        """
        existing = await self.users.get_by_email(data.email)
        if existing:
            raise ValueError("An account with this email already exists")

        try:
            user_id = await self.users.create(
                email=data.email,
                name=data.name,
                hashed_password=hash_password(data.password),
            )
        except DuplicateKeyError:
            # Lost a race against a concurrent registration with the same email.
            raise ValueError("An account with this email already exists")

        user = await self.users.get_by_id(user_id)
        if not user:
            raise ValueError("Failed to create account")
        return user

    async def authenticate(self, email: str, password: str) -> Dict[str, Any]:
        """Verify credentials and return the user document.

        Raises:
            ValueError: If credentials are invalid or the account is disabled.
        """
        user = await self.users.get_by_email(email)
        # Verify against the stored hash even when the user is missing would be
        # ideal for timing-attack resistance, but a simple check is fine for MVP.
        if not user or not verify_password(password, user["hashed_password"]):
            raise ValueError("Invalid email or password")
        if not user.get("is_active", True):
            raise ValueError("This account has been disabled")
        return user

    def issue_token(self, user: Dict[str, Any]) -> str:
        """Issue a signed JWT access token for an authenticated user."""
        return create_access_token(
            subject=user["_id"], extra_claims={"email": user["email"]}
        )
