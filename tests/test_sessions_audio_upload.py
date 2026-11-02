"""Tests that session audio uploads enqueue a durable transcription job."""

import io
from uuid import uuid4

import pytest
from bson import ObjectId

from app.database import get_database
from app.models.session import SessionCreate
from app.services.session_service import SessionService
from app.services.transcription_queue import TranscriptionQueue


class _FakeUpload:
    def __init__(self):
        self.filename = "session.webm"
        self.content_type = "audio/webm"
        self.file = io.BytesIO(b"fake audio")


class _FakeBlob:
    def upload_from_file(self, file, content_type=None):
        return None


class _FakeBucket:
    def blob(self, name):
        return _FakeBlob()


class _FakeStorageClient:
    def bucket(self, name):
        return _FakeBucket()


class _FakeTranscriptionService:
    """Prevents the old in-process path from calling a real provider."""

    def transcribe_file(self, audio_file_path):
        return []


class _RecordingQueue(TranscriptionQueue):
    def __init__(self):
        self.calls = []

    async def enqueue(self, transcription_id, delay_seconds=0):
        self.calls.append((transcription_id, delay_seconds))


@pytest.mark.asyncio
async def test_upload_enqueues_once_and_returns_queued(monkeypatch):
    db = await get_database()
    user_id = f"upload-test-{uuid4().hex}"
    queue = _RecordingQueue()
    service = SessionService(db, user_id, queue=queue)
    monkeypatch.setattr(
        service,
        "transcription_service",
        _FakeTranscriptionService(),
        raising=False,
    )
    session = await service.create_session(SessionCreate(client_name="Test Client"))
    session_id = session["_id"]

    monkeypatch.setattr(
        "app.services.session_service.storage.Client",
        lambda: _FakeStorageClient(),
    )

    try:
        result = await service.upload_audio(session_id, _FakeUpload())

        assert result["transcription_status"] == "queued"
        assert queue.calls == [(result["transcription_id"], 0)]

        transcription = await db["transcriptions"].find_one(
            {"_id": ObjectId(result["transcription_id"])}
        )
        assert transcription["status"] == "queued"
        assert transcription["raw_audio_path"].startswith("gs://")
        assert transcription["user_id"] == user_id
    finally:
        await db["transcriptions"].delete_many({"session_id": session_id})
        await db["sessions"].delete_many({"_id": ObjectId(session_id)})
