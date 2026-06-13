from datetime import datetime
from typing import Optional, List
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.session import SessionCreate


class SessionRepository:
    """Database operations for the sessions collection.

    User-facing reads, lists, and mutations are scoped to a ``user_id`` (the
    owning therapist). Internal status/audio-path updates are keyed only by
    ``_id`` because they run inside flows that have already verified ownership.
    """
    COLLECTION = "sessions"

    def __init__(self, db: AsyncIOMotorDatabase):
        self.collection = db[self.COLLECTION]

    async def create(self, data: SessionCreate, user_id: str) -> str:
        doc = {
            "user_id": user_id,
            "client_name": data.client_name,
            "client_id": data.client_id,
            "session_date": data.session_date or datetime.utcnow(),
            "notes": data.notes,
            "audio_file_path": None,
            "status": "created",
            "is_archived": False,
            "archived_at": None,
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow(),
        }
        result = await self.collection.insert_one(doc)
        return str(result.inserted_id)

    async def get_by_id(self, session_id: str, user_id: str) -> Optional[dict]:
        try:
            doc = await self.collection.find_one(
                {"_id": ObjectId(session_id), "user_id": user_id}
            )
        except Exception:
            return None
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc

    async def list_all(
        self, user_id: str, limit: int = 50, include_archived: bool = False
    ) -> List[dict]:
        # $ne: True also matches legacy docs that predate the is_archived field
        query: dict = {"user_id": user_id}
        if not include_archived:
            query["is_archived"] = {"$ne": True}
        cursor = self.collection.find(query).sort("created_at", -1).limit(limit)
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def update_audio_path(self, session_id: str, audio_path: str) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(session_id)},
            {
                "$set": {
                    "audio_file_path": audio_path,
                    "status": "audio_uploaded",
                    "updated_at": datetime.utcnow(),
                }
            },
        )
        return result.modified_count > 0

    async def update_status(self, session_id: str, status: str) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(session_id)},
            {"$set": {"status": status, "updated_at": datetime.utcnow()}},
        )
        return result.modified_count > 0

    async def update_notes(self, session_id: str, user_id: str, notes: str | None) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(session_id), "user_id": user_id},
            {"$set": {"notes": notes, "updated_at": datetime.utcnow()}},
        )
        return result.matched_count > 0

    async def set_archived(self, session_id: str, user_id: str, archived: bool) -> bool:
        """Soft delete (archive) or restore a session owned by ``user_id``."""
        result = await self.collection.update_one(
            {"_id": ObjectId(session_id), "user_id": user_id},
            {
                "$set": {
                    "is_archived": archived,
                    "archived_at": datetime.utcnow() if archived else None,
                    "updated_at": datetime.utcnow(),
                }
            },
        )
        return result.matched_count > 0

    async def list_by_client(
        self, client_id: str, user_id: str, limit: int = 50, include_archived: bool = False
    ) -> List[dict]:
        query: dict = {"client_id": client_id, "user_id": user_id}
        if not include_archived:
            query["is_archived"] = {"$ne": True}
        cursor = self.collection.find(query).sort("created_at", -1).limit(limit)
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def get_previous_session(
        self, client_id: str, user_id: str, before_session_id: str
    ) -> Optional[dict]:
        """Return the client's most recent session created before the given session.

        Used by PreSessionBriefService to find "last session" context.
        """
        current = await self.get_by_id(before_session_id, user_id)
        if not current:
            return None
        cursor = self.collection.find(
            {
                "client_id": client_id,
                "user_id": user_id,
                "_id": {"$ne": ObjectId(before_session_id)},
                "created_at": {"$lt": current["created_at"]},
                "is_archived": {"$ne": True},
            }
        ).sort("created_at", -1).limit(1)

        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            return doc
        return None
