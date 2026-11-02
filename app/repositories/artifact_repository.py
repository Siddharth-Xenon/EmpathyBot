from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ReturnDocument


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
            "attempts": 0,
            "poll_attempts": 0,
            "provider_job_id": None,
            "provider_state": None,
            "next_poll_at": None,
            "last_error": None,
            "queued_at": None,
            "started_at": None,
            "finished_at": None,
            "lease_expires_at": None,
            "poll_lease_expires_at": None,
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

    async def mark_queued(self, transcription_id: str) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(transcription_id)},
            {
                "$set": {
                    "status": "queued",
                    "queued_at": datetime.utcnow(),
                    "error": None,
                    "provider_job_id": None,
                    "provider_state": None,
                    "next_poll_at": None,
                    "lease_expires_at": None,
                    "poll_lease_expires_at": None,
                }
            },
        )
        return result.matched_count > 0

    async def claim_for_submission(
        self, transcription_id: str, lease_seconds: int
    ) -> Optional[dict]:
        now = datetime.utcnow()
        doc = await self.collection.find_one_and_update(
            {"_id": ObjectId(transcription_id), "status": "queued"},
            {
                "$set": {
                    "status": "submitting",
                    "started_at": now,
                    "lease_expires_at": now + timedelta(seconds=lease_seconds),
                    "error": None,
                    "last_error": None,
                },
                "$inc": {"attempts": 1},
            },
            return_document=ReturnDocument.AFTER,
        )
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc

    async def mark_provider_processing(
        self,
        transcription_id: str,
        provider_job_id: str,
        provider_state: str,
        next_poll_at: datetime,
    ) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(transcription_id), "status": "submitting"},
            {
                "$set": {
                    "status": "provider_processing",
                    "provider_job_id": provider_job_id,
                    "provider_state": provider_state,
                    "next_poll_at": next_poll_at,
                    "lease_expires_at": None,
                    "poll_lease_expires_at": None,
                    "error": None,
                    "last_error": None,
                }
            },
        )
        return result.matched_count > 0

    async def claim_for_poll(
        self, transcription_id: str, lease_seconds: int
    ) -> Optional[dict]:
        now = datetime.utcnow()
        doc = await self.collection.find_one_and_update(
            {
                "_id": ObjectId(transcription_id),
                "status": "provider_processing",
                "$or": [
                    {"poll_lease_expires_at": None},
                    {"poll_lease_expires_at": {"$lt": now}},
                ],
            },
            {
                "$set": {
                    "poll_lease_expires_at": now + timedelta(seconds=lease_seconds)
                },
                "$inc": {"poll_attempts": 1},
            },
            return_document=ReturnDocument.AFTER,
        )
        if doc:
            doc["_id"] = str(doc["_id"])
        return doc

    async def release_poll(
        self,
        transcription_id: str,
        provider_state: str,
        next_poll_at: datetime,
    ) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(transcription_id), "status": "provider_processing"},
            {
                "$set": {
                    "poll_lease_expires_at": None,
                    "provider_state": provider_state,
                    "next_poll_at": next_poll_at,
                }
            },
        )
        return result.matched_count > 0

    async def mark_completed(self, transcription_id: str, transcript: list) -> bool:
        transcript_data = [
            t.model_dump() if hasattr(t, "model_dump") else t for t in transcript
        ]
        now = datetime.utcnow()
        result = await self.collection.update_one(
            {
                "_id": ObjectId(transcription_id),
                "status": {"$nin": ["completed", "failed"]},
            },
            {
                "$set": {
                    "transcript": transcript_data,
                    "status": "completed",
                    "provider_state": "completed",
                    "error": None,
                    "last_error": None,
                    "finished_at": now,
                    "lease_expires_at": None,
                    "poll_lease_expires_at": None,
                }
            },
        )
        return result.matched_count > 0

    async def mark_failed_terminal(self, transcription_id: str, error: str) -> bool:
        now = datetime.utcnow()
        result = await self.collection.update_one(
            {
                "_id": ObjectId(transcription_id),
                "status": {"$nin": ["completed", "failed"]},
            },
            {
                "$set": {
                    "status": "failed",
                    "provider_state": "failed",
                    "error": error,
                    "last_error": error,
                    "finished_at": now,
                    "lease_expires_at": None,
                    "poll_lease_expires_at": None,
                }
            },
        )
        return result.matched_count > 0

    async def reset_for_retry(self, transcription_id: str) -> bool:
        result = await self.collection.update_one(
            {"_id": ObjectId(transcription_id), "status": "failed"},
            {
                "$set": {
                    "status": "queued",
                    "queued_at": datetime.utcnow(),
                    "attempts": 0,
                    "poll_attempts": 0,
                    "provider_job_id": None,
                    "provider_state": None,
                    "next_poll_at": None,
                    "last_error": None,
                    "error": None,
                    "lease_expires_at": None,
                    "poll_lease_expires_at": None,
                    "started_at": None,
                    "finished_at": None,
                }
            },
        )
        return result.matched_count > 0

    async def list_due_polls(self, now: datetime, limit: int) -> List[dict]:
        cursor = (
            self.collection.find(
                {"status": "provider_processing", "next_poll_at": {"$lte": now}}
            )
            .sort("next_poll_at", 1)
            .limit(limit)
        )
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def list_stale_submissions(self, now: datetime, limit: int) -> List[dict]:
        cursor = (
            self.collection.find(
                {"status": "submitting", "lease_expires_at": {"$lt": now}}
            )
            .sort("lease_expires_at", 1)
            .limit(limit)
        )
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def list_stale_queued(
        self, older_than: datetime, limit: int
    ) -> List[dict]:
        cursor = (
            self.collection.find(
                {"status": "queued", "queued_at": {"$lt": older_than}}
            )
            .sort("queued_at", 1)
            .limit(limit)
        )
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results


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
