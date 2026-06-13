
import asyncio
from datetime import datetime
from typing import Any, Dict, List

from fastapi import UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase
from bson import ObjectId
from google.cloud import storage

import logging

from app.config import settings
from app.repositories.session_repository import SessionRepository
from app.repositories.client_repository import ClientRepository
from app.repositories.artifact_repository import (
    TranscriptionRepository,
    ArtifactRepository,
)
from app.models.session import SessionCreate
from app.models.artifacts import ArtifactType
from app.services.transcription_service import TranscriptionService
from app.services.ai_features.base import IAServiceFeature
from app.services.ai_features.analysis_feature import AnalysisFeature
from app.services.ai_features.summarize_feature import SummarizeFeature
from app.services.ai_features.documentation_feature import DocumentationFeature

logger = logging.getLogger(__name__)

# GCS Bucket for audio storage
GCS_BUCKET_NAME = "empathy-audio-uploads-project-8ce44e60-1ef1-431b-b4f"

FEATURE_REGISTRY: Dict[str, IAServiceFeature] = {
    ArtifactType.ANALYSIS: AnalysisFeature(),
    ArtifactType.SUMMARY: SummarizeFeature(),
    ArtifactType.DOCUMENTATION: DocumentationFeature(),
}

# Strong references to in-flight background transcription tasks so the event
# loop's garbage collector cannot cancel them mid-run.
_BACKGROUND_TASKS: set = set()


class SessionService:
    """Orchestrates therapy sessions for a single therapist (``user_id``).

    Ownership is enforced at every entry point: session lookups are scoped to
    ``user_id``, and operations that touch child collections (transcripts,
    artifacts) first verify the parent session is owned by this therapist.
    """

    def __init__(self, db: AsyncIOMotorDatabase, user_id: str):
        self.user_id = user_id
        self.session_repo = SessionRepository(db)
        self.transcription_repo = TranscriptionRepository(db)
        self.artifact_repo = ArtifactRepository(db)
        self.client_repo = ClientRepository(db)
        self.transcription_service = TranscriptionService()

    async def create_session(self, data: SessionCreate) -> Dict[str, Any]:
        if data.client_id:
            # Validate client exists, is owned by this therapist, and auto-populate name
            client = await self.client_repo.get_by_id(data.client_id, self.user_id)
            if not client:
                raise ValueError(f"Client with ID {data.client_id} not found")
            data.client_name = client.get("name")
        elif not data.client_name:
            raise ValueError("Either client_id or client_name must be provided")

        session_id = await self.session_repo.create(data, self.user_id)
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        return session

    async def list_sessions(self, include_archived: bool = False) -> List[Dict[str, Any]]:
        return await self.session_repo.list_all(
            self.user_id, include_archived=include_archived
        )

    async def get_session(self, session_id: str) -> Dict[str, Any] | None:
        return await self.session_repo.get_by_id(session_id, self.user_id)

    async def archive_session(self, session_id: str) -> Dict[str, Any]:
        """Soft delete a session. It is hidden from lists but can be restored."""
        archived = await self.session_repo.set_archived(session_id, self.user_id, True)
        if not archived:
            raise ValueError(f"Session {session_id} not found")
        return await self.session_repo.get_by_id(session_id, self.user_id)

    async def restore_session(self, session_id: str) -> Dict[str, Any]:
        """Restore a previously archived session."""
        restored = await self.session_repo.set_archived(session_id, self.user_id, False)
        if not restored:
            raise ValueError(f"Session {session_id} not found")
        return await self.session_repo.get_by_id(session_id, self.user_id)

    async def get_transcript(self, session_id: str) -> Dict[str, Any] | None:
        # Only expose transcripts for sessions this therapist owns.
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            return None
        return await self.transcription_repo.get_by_session(session_id)

    async def update_transcript_segment(
        self, session_id: str, segment_id: str, text: str
    ) -> bool:
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            raise ValueError(f"Session {session_id} not found")
        updated = await self.transcription_repo.update_segment_text(
            session_id, segment_id, text
        )
        if not updated:
            raise ValueError(
                f"Segment {segment_id} not found in session {session_id}"
            )
        return True

    async def upload_audio(self, session_id: str, file: UploadFile) -> Dict[str, Any]:
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            raise ValueError(f"Session {session_id} not found")

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        filename = f"{timestamp}_{file.filename}"

        # Upload directly to Google Cloud Storage
        storage_client = storage.Client()
        bucket = storage_client.bucket(GCS_BUCKET_NAME)
        blob = bucket.blob(filename)

        # Upload from file-like object (in a thread — the GCS client is blocking)
        await asyncio.to_thread(
            blob.upload_from_file, file.file, content_type=file.content_type
        )

        # The stored path is now the GCS URI
        gcs_uri = f"gs://{GCS_BUCKET_NAME}/{filename}"

        await self.session_repo.update_audio_path(session_id, gcs_uri)

        # Create transcription record (stamped with the owning therapist)
        transcription_id = await self.transcription_repo.create(
            session_id=session_id,
            provider=settings.transcription_provider,
            raw_audio_path=gcs_uri,
            user_id=self.user_id,
        )

        # Kick off transcription in the background and return immediately.
        # Sarvam batch jobs can take up to 15 minutes; the client polls
        # GET /sessions/{id}/transcriptions/{transcription_id} for the result.
        task = asyncio.create_task(
            self._run_transcription_job(session, session_id, transcription_id, gcs_uri)
        )
        _BACKGROUND_TASKS.add(task)
        task.add_done_callback(_BACKGROUND_TASKS.discard)

        return {
            "session_id": session_id,
            "transcription_id": transcription_id,
            "audio_path": gcs_uri,
            "provider": settings.transcription_provider,
            "transcription_status": "pending",
        }

    async def _run_transcription_job(
        self,
        session: Dict[str, Any],
        session_id: str,
        transcription_id: str,
        gcs_uri: str,
    ) -> None:
        """Background job: transcribe the audio, store the result, extract memories.

        Any failure marks the transcription record as `failed` with the error
        message so the polling client can surface it.
        """
        try:
            # Run transcription in a thread to avoid blocking the event loop
            transcript = await asyncio.to_thread(
                self.transcription_service.transcribe_file, gcs_uri
            )
            await self.transcription_repo.update_transcript(transcription_id, transcript)
            await self.session_repo.update_status(session_id, "transcribed")
        except Exception as e:
            logger.exception(
                "Transcription failed for session %s (transcription %s)",
                session_id,
                transcription_id,
            )
            await self.transcription_repo.mark_failed(transcription_id, str(e))
            return

        # Auto-extract memories if mem0 is enabled and session has a client_id.
        # Fire-and-forget: memory extraction must never block or fail the transcription flow.
        if settings.mem0_enabled and session.get("client_id"):
            try:
                from app.services.memory_service import MemoryService

                memory_service = MemoryService()
                await memory_service.add_from_transcript(
                    client_id=session["client_id"],
                    transcript=transcript,
                    session_id=session_id,
                    session_date=str(session.get("session_date", "")),
                )
            except Exception as e:
                logger.warning(
                    "Memory extraction failed for session %s: %s",
                    session_id,
                    e,
                )

    async def get_transcription_status(
        self, session_id: str, transcription_id: str
    ) -> Dict[str, Any] | None:
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            return None
        transcription = await self.transcription_repo.get_by_id(transcription_id)
        if not transcription or transcription.get("session_id") != session_id:
            return None
        return transcription

    async def run_feature(
        self, session_id: str, feature_name: str, template_id: str | None = None
    ) -> Dict[str, Any]:
        if feature_name not in FEATURE_REGISTRY:
            raise ValueError(
                f"Unknown feature: '{feature_name}'. "
                f"Available: {list(FEATURE_REGISTRY.keys())}"
            )

        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            raise ValueError(f"Session {session_id} not found")

        transcription = await self.transcription_repo.get_by_session(session_id)
        if not transcription or transcription.get("status") != "completed":
            raise ValueError(
                f"No completed transcription found for session {session_id}. "
                "Upload and transcribe audio first."
            )

        feature = FEATURE_REGISTRY[feature_name]
        session_metadata = {
            "session_id": session_id,
            "client_name": session.get("client_name"),
            "session_date": str(session.get("session_date", "")),
        }

        # Inject client clinical context for context-aware AI features
        if session.get("client_id"):
            client = await self.client_repo.get_by_id(session["client_id"], self.user_id)
            if client:
                session_metadata["client_context"] = {
                    "diagnosis": client.get("diagnosis", []),
                    "treatment_modality": client.get("treatment_modality"),
                    "pronouns": client.get("pronouns"),
                    "risk_flags": client.get("risk_flags", []),
                }

        if template_id:
            db = self.session_repo.collection.database
            # Templates are owned per-therapist; only the owner's template applies.
            template = await db["templates"].find_one(
                {"_id": ObjectId(template_id), "user_id": self.user_id}
            )
            if template:
                template["_id"] = str(template["_id"])
                session_metadata["template"] = template

        content = await feature.execute(transcription["transcript"], session_metadata)

        artifact_id = await self.artifact_repo.create(
            session_id=session_id,
            artifact_type=feature_name,
            content=content,
            user_id=self.user_id,
        )

        return {
            "artifact_id": artifact_id,
            "session_id": session_id,
            "feature": feature_name,
            "content": content,
        }

    async def get_artifacts(
        self, session_id: str, artifact_type: str | None = None
    ) -> List[Dict[str, Any]]:
        # Only return artifacts for sessions this therapist owns.
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            return []
        if artifact_type:
            return await self.artifact_repo.get_by_session_and_type(
                session_id, artifact_type
            )
        return await self.artifact_repo.list_by_session(session_id)

    async def update_session_notes(
        self, session_id: str, notes: str | None
    ) -> None:
        found = await self.session_repo.update_notes(session_id, self.user_id, notes)
        if not found:
            raise ValueError(f"Session {session_id} not found")
