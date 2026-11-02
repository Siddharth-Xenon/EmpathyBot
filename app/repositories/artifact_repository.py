from datetime import datetime
from typing import Optional, List, Dict, Any
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase


class TranscriptionRepository:
    COLLECTION = "transcriptions"

    def __init__(self, db: AsyncIOMotorDatabase):
        self.collection = db[self.COLLECTION]

    async def create(
        self,
        session_id: str,
        provider: str,
        raw_audio_path: str,
        user_id: Optional[str] = None,
    ) -> str:
        doc = {
            "session_id": session_id,
            "user_id": user_id,
            "provider": provider,
            "transcript": [],
            "raw_audio_path": raw_audio_path,
            "status": "pending",
            "error": None,
            "created_at": datetime.utcnow(),
        }
        result = await self.collection.insert_one(doc)
        return str(result.inserted_id)

    async def update_transcript(
        self,
        transcription_id: str,
        transcript: list,
    ) -> bool:
        transcript_data = [t.model_dump() if hasattr(t, "model_dump") else t for t in transcript]
        result = await self.collection.update_one(
            {"_id": ObjectId(transcription_id)},
            {"$set": {"transcript": transcript_data, "status": "completed", "error": None}},
        )
        return result.modified_count > 0

    async def mark_failed(self, transcription_id: str, error: str) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(transcription_id)},
            {"$set": {"status": "failed", "error": error}},
        )
        return result.modified_count > 0

    async def get_by_id(self, transcription_id: str) -> Optional[dict]:
        try:
            oid = ObjectId(transcription_id)
        except Exception:
            return None
        doc = await self.collection.find_one({"_id": oid})
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc

    async def update_segment_text(
        self, session_id: str, segment_id: str, new_text: str
    ) -> bool:
        result = await self.collection.update_one(
            {"session_id": session_id, "transcript.id": segment_id},
            {"$set": {"transcript.$.text": new_text}},
        )
        return result.modified_count > 0

    async def get_by_session(self, session_id: str) -> Optional[dict]:
        doc = await self.collection.find_one(
            {"session_id": session_id},
            sort=[("created_at", -1)],
        )
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc


class ArtifactRepository:
    COLLECTION = "artifacts"

    def __init__(self, db: AsyncIOMotorDatabase):
        self.collection = db[self.COLLECTION]

    async def create(
        self,
        artifact_type: str,
        content: Dict[str, Any],
        session_id: Optional[str] = None,
        client_id: Optional[str] = None,
        user_id: Optional[str] = None,
        status: str = "completed",
        source_fingerprint: Optional[str] = None,
    ) -> str:
        doc = {
            "artifact_type": artifact_type,
            "content": content,
            "status": status,
            "created_at": datetime.utcnow(),
        }
        if session_id:
            doc["session_id"] = session_id
        if client_id:
            doc["client_id"] = client_id
        if user_id:
            doc["user_id"] = user_id
        # Fingerprint of the source data this artifact was derived from. Lets a
        # consumer detect when the underlying data has changed and the artifact
        # is stale (used by the pre-session brief to invalidate its cache).
        if source_fingerprint is not None:
            doc["source_fingerprint"] = source_fingerprint

        result = await self.collection.insert_one(doc)
        return str(result.inserted_id)

    async def get_by_session_and_type(
        self, session_id: str, artifact_type: str
    ) -> List[dict]:
        cursor = self.collection.find(
            {"session_id": session_id, "artifact_type": artifact_type}
        ).sort("created_at", -1)
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def get_by_client_and_type(
        self, client_id: str, artifact_type: str
    ) -> List[dict]:
        cursor = self.collection.find(
            {"client_id": client_id, "artifact_type": artifact_type}
        ).sort("created_at", -1)
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def list_by_session(self, session_id: str) -> List[dict]:
        cursor = self.collection.find({"session_id": session_id}).sort("created_at", -1)
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def get_by_session_and_type(
        self, session_id: str, artifact_type: str
    ) -> List[dict]:
        """Return all artifacts of a given type for a specific session."""
        cursor = self.collection.find(
            {"session_id": session_id, "artifact_type": artifact_type}
        ).sort("created_at", -1)
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def get_latest_by_client_and_type(
        self, session_ids: List[str], artifact_type: str
    ) -> Optional[dict]:
        """Find the most recent artifact of a given type across multiple sessions.

        Used by PreSessionBriefService to fetch the last summary for a client.
        """
        if not session_ids:
            return None
        doc = await self.collection.find_one(
            {"session_id": {"$in": session_ids}, "artifact_type": artifact_type},
            sort=[("created_at", -1)],
        )
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc

    async def delete(self, artifact_id: str) -> bool:
        """Delete a single artifact by its ID."""
        result = await self.collection.delete_one({"_id": ObjectId(artifact_id)})
        return result.deleted_count > 0

    async def update_content(self, artifact_id: str, content: Dict[str, Any]) -> bool:
        """Overwrite an artifact's ``content`` in place.

        Used by the Case Conceptualization PATCH flow (slice 05) to save
        therapist edits to the current version without creating a new version.
        """
        result = await self.collection.update_one(
            {"_id": ObjectId(artifact_id)}, {"$set": {"content": content}}
        )
        return result.modified_count > 0
