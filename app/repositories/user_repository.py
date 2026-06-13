"""Repository for the `users` collection (therapist accounts)."""

from datetime import datetime
from typing import Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase


class UserRepository:
    """All database operations for therapist user accounts."""

    COLLECTION = "users"

    def __init__(self, db: AsyncIOMotorDatabase):
        self.collection = db[self.COLLECTION]

    async def ensure_indexes(self) -> None:
        """Create the unique index on email. Safe to call repeatedly."""
        await self.collection.create_index("email", unique=True)

    async def get_by_email(self, email: str) -> Optional[dict]:
        """Look up a user by email (case-insensitive — emails stored lowercased)."""
        doc = await self.collection.find_one({"email": email.lower()})
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc

    async def get_by_id(self, user_id: str) -> Optional[dict]:
        """Look up a user by their id. Returns None for malformed ids."""
        try:
            oid = ObjectId(user_id)
        except Exception:
            return None
        doc = await self.collection.find_one({"_id": oid})
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc

    async def create(self, email: str, name: str, hashed_password: str) -> str:
        """Insert a new user and return its id. Email is stored lowercased."""
        doc = {
            "email": email.lower(),
            "name": name,
            "hashed_password": hashed_password,
            "is_active": True,
            "created_at": datetime.utcnow(),
        }
        result = await self.collection.insert_one(doc)
        return str(result.inserted_id)
