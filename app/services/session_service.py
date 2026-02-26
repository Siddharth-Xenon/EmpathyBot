import os
import shutil
from datetime import datetime
from typing import Any, Dict, List

from fastapi import UploadFile
from motor.motor_asyncio import AsyncIOMotorDatabase
from bson import ObjectId

from app.config import settings
from app.repositories.session_repository import SessionRepository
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

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

FEATURE_REGISTRY: Dict[str, IAServiceFeature] = {
    ArtifactType.ANALYSIS: AnalysisFeature(),
    ArtifactType.SUMMARY: SummarizeFeature(),
    ArtifactType.DOCUMENTATION: DocumentationFeature(),
}


class SessionService:
    def __init__(self, db: AsyncIOMotorDatabase):
        self.session_repo = SessionRepository(db)
        self.transcription_repo = TranscriptionRepository(db)
        self.artifact_repo = ArtifactRepository(db)
        self.transcription_service = TranscriptionService()

    async def create_session(self, data: SessionCreate) -> Dict[str, Any]:
        session_id = await self.session_repo.create(data)
        session = await self.session_repo.get_by_id(session_id)
        return session

    async def list_sessions(self) -> List[Dict[str, Any]]:
        return await self.session_repo.list_all()

    async def get_session(self, session_id: str) -> Dict[str, Any] | None:
        return await self.session_repo.get_by_id(session_id)

    async def get_transcript(self, session_id: str) -> Dict[str, Any] | None:
        return await self.transcription_repo.get_by_session(session_id)

    async def upload_audio(self, session_id: str, file: UploadFile) -> Dict[str, Any]:
        session = await self.session_repo.get_by_id(session_id)
        if not session:
            raise ValueError(f"Session {session_id} not found")

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        filename = f"{timestamp}_{file.filename}"
        file_path = os.path.join(UPLOAD_DIR, filename)

        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        await self.session_repo.update_audio_path(session_id, file_path)

        # Create transcription record
        transcription_id = await self.transcription_repo.create(
            session_id=session_id,
            provider=settings.transcription_provider,
            raw_audio_path=file_path,
        )

        # Run transcription synchronously (provider is sync)
        transcript = self.transcription_service.transcribe_file(file_path)
        await self.transcription_repo.update_transcript(transcription_id, transcript)
        await self.session_repo.update_status(session_id, "transcribed")

        return {
            "session_id": session_id,
            "transcription_id": transcription_id,
            "audio_path": file_path,
            "provider": settings.transcription_provider,
            "transcript": transcript,
        }

    async def run_feature(
        self, session_id: str, feature_name: str, template_id: str | None = None
    ) -> Dict[str, Any]:
        if feature_name not in FEATURE_REGISTRY:
            raise ValueError(
                f"Unknown feature: '{feature_name}'. "
                f"Available: {list(FEATURE_REGISTRY.keys())}"
            )

        session = await self.session_repo.get_by_id(session_id)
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

        if template_id:
            db = self.session_repo.collection.database
            template = await db["templates"].find_one({"_id": ObjectId(template_id)})
            if template:
                template["_id"] = str(template["_id"])
                session_metadata["template"] = template

        content = await feature.execute(transcription["transcript"], session_metadata)

        artifact_id = await self.artifact_repo.create(
            session_id=session_id,
            artifact_type=feature_name,
            content=content,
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
        if artifact_type:
            return await self.artifact_repo.get_by_session_and_type(
                session_id, artifact_type
            )
        return await self.artifact_repo.list_by_session(session_id)
