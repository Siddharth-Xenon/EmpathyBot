
import asyncio
import re
from datetime import datetime, timedelta
from typing import Any, Dict, List

from fastapi import UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase
from bson import ObjectId
from google.cloud import storage

from app.config import settings
from app.repositories.session_repository import SessionRepository
from app.repositories.client_repository import ClientRepository
from app.repositories.artifact_repository import (
    TranscriptionRepository,
    ArtifactRepository,
)
from app.models.session import SessionCreate
from app.models.artifacts import ArtifactType
from app.services import gcs_service
from app.services.transcription_queue import (
    TranscriptionQueue,
    build_transcription_queue,
)
from app.services.ai_features.base import IAServiceFeature
from app.services.ai_features.analysis_feature import AnalysisFeature
from app.services.ai_features.summarize_feature import SummarizeFeature
from app.services.ai_features.documentation_feature import DocumentationFeature


class AudioUploadNotFoundError(ValueError):
    """Session/transcription is missing or owned by another therapist (404)."""


class AudioUploadValidationError(ValueError):
    """A direct-upload request is invalid (400)."""


FEATURE_REGISTRY: Dict[str, IAServiceFeature] = {
    ArtifactType.ANALYSIS: AnalysisFeature(),
    ArtifactType.SUMMARY: SummarizeFeature(),
    ArtifactType.DOCUMENTATION: DocumentationFeature(),
}


class SessionService:
    """Orchestrates therapy sessions for a single therapist (``user_id``).

    Ownership is enforced at every entry point: session lookups are scoped to
    ``user_id``, and operations that touch child collections (transcripts,
    artifacts) first verify the parent session is owned by this therapist.
    """

    def __init__(
        self,
        db: AsyncIOMotorDatabase,
        user_id: str,
        queue: TranscriptionQueue | None = None,
    ):
        self.user_id = user_id
        self.session_repo = SessionRepository(db)
        self.transcription_repo = TranscriptionRepository(db)
        self.artifact_repo = ArtifactRepository(db)
        self.client_repo = ClientRepository(db)
        self.queue = queue or build_transcription_queue(db)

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

        # Object keys are {user_id}/{session_id}/{timestamp}_{sanitized_filename}
        # so fallback uploads land in the same owner-scoped prefix as direct ones.
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        safe_filename = re.sub(r"[^A-Za-z0-9._-]", "_", file.filename or "audio")
        filename = f"{self.user_id}/{session_id}/{timestamp}_{safe_filename}"

        # Upload directly to Google Cloud Storage
        storage_client = storage.Client()
        bucket = storage_client.bucket(settings.gcs_bucket_name)
        blob = bucket.blob(filename)

        # Upload from file-like object (in a thread — the GCS client is blocking)
        await asyncio.to_thread(
            blob.upload_from_file, file.file, content_type=file.content_type
        )

        # The stored path is now the GCS URI
        gcs_uri = f"gs://{settings.gcs_bucket_name}/{filename}"

        await self.session_repo.update_audio_path(session_id, gcs_uri)

        # Create the transcription record, mark it ready, and hand it to the
        # durable queue. The worker submits/polls Sarvam and the client polls
        # GET /sessions/{id}/transcriptions/{transcription_id} for the result.
        transcription_id = await self.transcription_repo.create(
            session_id=session_id,
            provider=settings.transcription_provider,
            raw_audio_path=gcs_uri,
            user_id=self.user_id,
        )
        await self.transcription_repo.mark_queued(transcription_id)
        await self.queue.enqueue(transcription_id)

        return {
            "session_id": session_id,
            "transcription_id": transcription_id,
            "audio_path": gcs_uri,
            "provider": settings.transcription_provider,
            "transcription_status": "queued",
        }

    async def create_audio_upload_url(
        self,
        session_id: str,
        filename: str,
        content_type: str,
        size_bytes: int,
    ) -> Dict[str, Any]:
        """Create a pending transcription and a signed PUT URL for direct upload.

        The browser uploads the audio straight to GCS; ``finalize_audio_upload``
        then verifies the object and hands the job to the durable queue. This
        bypasses the Cloud Run request-size limit for long recordings.
        """
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            raise AudioUploadNotFoundError(f"Session {session_id} not found")

        normalized_content_type = content_type.strip().lower()
        if normalized_content_type not in gcs_service.ALLOWED_AUDIO_CONTENT_TYPES:
            raise AudioUploadValidationError(
                f"Unsupported audio content type: {content_type}"
            )
        if size_bytes <= 0 or size_bytes > settings.max_audio_upload_bytes:
            raise AudioUploadValidationError(
                "Audio file must be between 1 and "
                f"{settings.max_audio_upload_bytes} bytes"
            )

        # Object keys are {user_id}/{session_id}/{timestamp}_{sanitized_filename}
        # so audio never lands in another therapist's prefix.
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        safe_filename = re.sub(r"[^A-Za-z0-9._-]", "_", filename)
        object_name = f"{self.user_id}/{session_id}/{timestamp}_{safe_filename}"
        gs_uri = f"gs://{settings.gcs_bucket_name}/{object_name}"

        upload_url = await asyncio.to_thread(
            gcs_service.generate_signed_put_url,
            gs_uri,
            content_type.strip(),
            settings.audio_upload_url_ttl_seconds,
            # Sign the client's declared size so the browser's
            # x-goog-content-length-range header matches the signature.
            size_bytes,
        )

        transcription_id = await self.transcription_repo.create(
            session_id=session_id,
            provider=settings.transcription_provider,
            raw_audio_path=gs_uri,
            user_id=self.user_id,
        )

        return {
            "upload_url": upload_url,
            "gs_uri": gs_uri,
            "transcription_id": transcription_id,
            "expires_at": datetime.utcnow()
            + timedelta(seconds=settings.audio_upload_url_ttl_seconds),
        }

    async def finalize_audio_upload(
        self, session_id: str, transcription_id: str
    ) -> Dict[str, Any]:
        """Verify the directly uploaded object and enqueue its transcription."""
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            raise AudioUploadNotFoundError(f"Session {session_id} not found")

        transcription = await self.transcription_repo.get_by_id(transcription_id)
        if not transcription or transcription.get("session_id") != session_id:
            raise AudioUploadNotFoundError(
                f"Transcription {transcription_id} not found for session {session_id}"
            )

        status = transcription.get("status")
        if status != "pending":
            # A re-sent finalize (e.g. the browser lost the first response) must
            # not reset a job that is already queued or running.
            if status in {"queued", "submitting", "provider_processing", "completed"}:
                return {
                    "status": "accepted",
                    "session_id": session_id,
                    "transcription_id": transcription_id,
                    "provider": transcription.get("provider"),
                    "transcription_status": status,
                }
            raise AudioUploadValidationError(
                f"Transcription {transcription_id} is not awaiting an upload"
            )

        gs_uri = transcription.get("raw_audio_path") or ""
        if not gs_uri.startswith("gs://"):
            raise AudioUploadValidationError(
                "Transcription has no uploaded audio object"
            )

        metadata = await asyncio.to_thread(gcs_service.get_object_metadata, gs_uri)
        if not metadata:
            raise AudioUploadValidationError(
                "Uploaded audio object was not found in storage"
            )

        size = metadata.get("size")
        if size is None or size <= 0 or size > settings.max_audio_upload_bytes:
            raise AudioUploadValidationError(
                "Uploaded audio object is empty or exceeds the size limit"
            )

        stored_content_type = (
            (metadata.get("content_type") or "").split(";")[0].strip().lower()
        )
        if stored_content_type not in gcs_service.ALLOWED_AUDIO_CONTENT_TYPES:
            raise AudioUploadValidationError(
                f"Unsupported audio content type: {metadata.get('content_type')}"
            )

        await self.session_repo.update_audio_path(session_id, gs_uri)
        await self.transcription_repo.mark_queued(transcription_id)
        await self.queue.enqueue(transcription_id)

        return {
            "status": "accepted",
            "session_id": session_id,
            "transcription_id": transcription_id,
            "provider": transcription.get("provider"),
            "transcription_status": "queued",
        }

    async def retry_transcription(
        self, session_id: str, transcription_id: str
    ) -> Dict[str, Any]:
        session = await self.session_repo.get_by_id(session_id, self.user_id)
        if not session:
            raise ValueError(f"Session {session_id} not found")

        transcription = await self.transcription_repo.get_by_id(transcription_id)
        if not transcription or transcription.get("session_id") != session_id:
            raise ValueError(
                f"Transcription {transcription_id} not found for session {session_id}"
            )

        if transcription.get("status") != "failed":
            raise ValueError("Only failed transcriptions can be retried")

        reset = await self.transcription_repo.reset_for_retry(transcription_id)
        if not reset:
            raise ValueError("Transcription could not be reset for retry")

        await self.queue.enqueue(transcription_id)
        return {
            "status": "accepted",
            "session_id": session_id,
            "transcription_id": transcription_id,
            "transcription_status": "queued",
        }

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
