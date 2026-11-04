"""Tests that session audio uploads enqueue a durable transcription job."""

import io
from uuid import uuid4

import pytest
from bson import ObjectId

from app.config import settings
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


class _RecordingBlob:
    def __init__(self, name):
        self.name = name
        self.uploaded_content_type = None

    def upload_from_file(self, file, content_type=None):
        self.uploaded_content_type = content_type


class _RecordingBucket:
    def __init__(self, name):
        self.name = name
        self.blob_names = []
        self.blobs = []

    def blob(self, name):
        self.blob_names.append(name)
        blob = _RecordingBlob(name)
        self.blobs.append(blob)
        return blob


class _RecordingStorageClient:
    def __init__(self):
        self.bucket_name = None
        self.bucket_obj = None

    def bucket(self, name):
        self.bucket_name = name
        self.bucket_obj = _RecordingBucket(name)
        return self.bucket_obj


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


@pytest.mark.asyncio
async def test_upload_audio_uses_owner_scoped_object_key(monkeypatch):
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

    storage_client = _RecordingStorageClient()
    monkeypatch.setattr(
        "app.services.session_service.storage.Client",
        lambda: storage_client,
    )
    upload = _FakeUpload()
    upload.filename = "bad name/evil.webm"

    try:
        result = await service.upload_audio(session_id, upload)

        assert storage_client.bucket_name == settings.gcs_bucket_name
        object_name = storage_client.bucket_obj.blob_names[0]
        assert object_name.startswith(f"{user_id}/{session_id}/")
        assert object_name.endswith("_bad_name_evil.webm")
        assert result["audio_path"] == (
            f"gs://{settings.gcs_bucket_name}/{object_name}"
        )

        session_doc = await db["sessions"].find_one({"_id": ObjectId(session_id)})
        assert session_doc["audio_file_path"] == result["audio_path"]
    finally:
        await db["transcriptions"].delete_many({"session_id": session_id})
        await db["sessions"].delete_many({"_id": ObjectId(session_id)})
