"""API tests for signed direct-to-GCS audio uploads.

The GCS helpers are monkeypatched everywhere: these tests never sign or
contact real Cloud Storage.
"""

from uuid import uuid4

import pytest
import pytest_asyncio
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

from app.api.dependencies import get_session_service
from app.config import settings
from app.database import get_database
from app.main import app
from app.models.session import SessionCreate
from app.repositories.artifact_repository import TranscriptionRepository
from app.repositories.session_repository import SessionRepository
from app.services import gcs_service
from app.services.session_service import SessionService
from app.services.transcription_queue import TranscriptionQueue

TEST_USER_ID = "000000000000000000000001"
OTHER_USER_ID = "000000000000000000000002"

SIGNED_PUT_URL = "https://storage.example/signed-put"


class _RecordingQueue(TranscriptionQueue):
    def __init__(self):
        self.calls = []

    async def enqueue(self, transcription_id, delay_seconds=0):
        self.calls.append((transcription_id, delay_seconds))


async def _unexpected_gcs_call(*args, **kwargs):
    raise AssertionError("GCS should not be contacted for this request")


class _FakeCredentials:
    def __init__(self):
        self.token = "test-token"
        self.service_account_email = "signer@example.com"
        self.refreshed = False

    def refresh(self, request):
        self.refreshed = True


class _FakeSigningBlob:
    def __init__(self):
        self.kwargs = None

    def generate_signed_url(self, **kwargs):
        self.kwargs = kwargs
        return SIGNED_PUT_URL


class _FakeSigningBucket:
    def __init__(self, blob):
        self.blob_obj = blob
        self.object_name = None

    def blob(self, name):
        self.object_name = name
        return self.blob_obj


class _FakeSigningClient:
    def __init__(self, bucket):
        self.bucket_obj = bucket
        self.bucket_name = None

    def bucket(self, name):
        self.bucket_name = name
        return self.bucket_obj


@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest_asyncio.fixture
async def upload_context(monkeypatch):
    """Enable direct uploads and scope the service to TEST_USER_ID."""
    monkeypatch.setattr(settings, "audio_direct_upload_enabled", True)
    db = await get_database()
    queue = _RecordingQueue()
    service = SessionService(db, TEST_USER_ID, queue=queue)
    created_sessions = []
    app.dependency_overrides[get_session_service] = lambda: service
    try:
        yield db, queue, created_sessions
    finally:
        app.dependency_overrides.pop(get_session_service, None)
        if created_sessions:
            await db["transcriptions"].delete_many(
                {"session_id": {"$in": created_sessions}}
            )
            await db["sessions"].delete_many(
                {"_id": {"$in": [ObjectId(sid) for sid in created_sessions]}}
            )


async def _create_session(db, user_id, created_sessions):
    session_id = await SessionRepository(db).create(
        SessionCreate(client_name=f"upload-{uuid4().hex}"), user_id
    )
    created_sessions.append(session_id)
    return session_id


async def _create_pending_transcription(db, session_id, user_id, gs_uri):
    return await TranscriptionRepository(db).create(
        session_id=session_id,
        provider="fake",
        raw_audio_path=gs_uri,
        user_id=user_id,
    )


async def _request_upload_url(client, session_id, **overrides):
    payload = {
        "filename": "a.mp3",
        "content_type": "audio/mpeg",
        "size_bytes": 1000,
    }
    payload.update(overrides)
    return await client.post(f"/sessions/{session_id}/audio-upload-url", json=payload)


# ── Signed URL construction ───────────────────────────────────────────


def test_signed_put_url_sets_content_length_range(monkeypatch):
    credentials = _FakeCredentials()
    monkeypatch.setattr(
        gcs_service.google.auth, "default", lambda: (credentials, None)
    )
    blob = _FakeSigningBlob()
    bucket = _FakeSigningBucket(blob)
    client = _FakeSigningClient(bucket)
    monkeypatch.setattr(gcs_service.storage, "Client", lambda: client)

    url = gcs_service.generate_signed_put_url(
        "gs://test-bucket/audio/a.mp3", "audio/mpeg", 900, 1000
    )

    assert url == SIGNED_PUT_URL
    assert bucket.object_name == "audio/a.mp3"
    assert blob.kwargs["version"] == "v4"
    assert blob.kwargs["method"] == "PUT"
    assert blob.kwargs["content_type"] == "audio/mpeg"
    # The signed range uses the client's declared size, not the global max.
    assert blob.kwargs["headers"] == {
        "x-goog-content-length-range": "0,1000"
    }
    assert blob.kwargs["service_account_email"] == "signer@example.com"
    assert blob.kwargs["access_token"] == "test-token"
    assert credentials.refreshed


# ── Upload URL ────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_upload_url_rejects_oversize(async_client, upload_context, monkeypatch):
    db, _, created = upload_context
    monkeypatch.setattr(gcs_service, "generate_signed_put_url", _unexpected_gcs_call)
    session_id = await _create_session(db, TEST_USER_ID, created)

    response = await _request_upload_url(
        async_client, session_id, size_bytes=10**10
    )

    assert response.status_code == 400
    assert await db["transcriptions"].count_documents({"session_id": session_id}) == 0


@pytest.mark.asyncio
async def test_upload_url_rejects_wrong_content_type(
    async_client, upload_context, monkeypatch
):
    db, _, created = upload_context
    monkeypatch.setattr(gcs_service, "generate_signed_put_url", _unexpected_gcs_call)
    session_id = await _create_session(db, TEST_USER_ID, created)

    response = await _request_upload_url(
        async_client, session_id, content_type="application/pdf"
    )

    assert response.status_code == 400
    assert await db["transcriptions"].count_documents({"session_id": session_id}) == 0


@pytest.mark.asyncio
async def test_upload_url_is_owner_scoped(async_client, upload_context, monkeypatch):
    db, _, created = upload_context
    monkeypatch.setattr(gcs_service, "generate_signed_put_url", _unexpected_gcs_call)
    other_session_id = await _create_session(db, OTHER_USER_ID, created)

    response = await _request_upload_url(async_client, other_session_id)

    assert response.status_code == 404
    assert (
        await db["transcriptions"].count_documents(
            {"session_id": other_session_id}
        )
        == 0
    )


@pytest.mark.asyncio
async def test_upload_url_creates_pending_transcription(
    async_client, upload_context, monkeypatch
):
    db, _, created = upload_context
    signed_calls = []

    def fake_signed_put_url(gs_uri, content_type, expires_seconds, max_size_bytes):
        signed_calls.append((gs_uri, content_type, expires_seconds, max_size_bytes))
        return SIGNED_PUT_URL

    monkeypatch.setattr(gcs_service, "generate_signed_put_url", fake_signed_put_url)
    session_id = await _create_session(db, TEST_USER_ID, created)

    response = await _request_upload_url(
        async_client, session_id, filename="bad name/evil.mp3"
    )

    assert response.status_code == 200
    body = response.json()
    expected_prefix = (
        f"gs://{settings.gcs_bucket_name}/{TEST_USER_ID}/{session_id}/"
    )
    assert body["upload_url"] == SIGNED_PUT_URL
    assert body["gs_uri"].startswith(expected_prefix)
    # Filename is sanitized to [A-Za-z0-9._-].
    assert body["gs_uri"].endswith("_bad_name_evil.mp3")
    assert body["expires_at"]
    assert signed_calls == [
        (body["gs_uri"], "audio/mpeg", settings.audio_upload_url_ttl_seconds, 1000)
    ]

    doc = await db["transcriptions"].find_one(
        {"_id": ObjectId(body["transcription_id"])}
    )
    assert doc["status"] == "pending"
    assert doc["raw_audio_path"] == body["gs_uri"]
    assert doc["user_id"] == TEST_USER_ID


@pytest.mark.asyncio
async def test_upload_url_returns_501_when_disabled(
    async_client, upload_context, monkeypatch
):
    db, _, created = upload_context
    monkeypatch.setattr(settings, "audio_direct_upload_enabled", False)
    session_id = await _create_session(db, TEST_USER_ID, created)

    response = await _request_upload_url(async_client, session_id)

    assert response.status_code == 501


# ── Finalize ──────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_finalize_rejects_missing_object(async_client, upload_context, monkeypatch):
    db, queue, created = upload_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    gs_uri = f"gs://{settings.gcs_bucket_name}/{TEST_USER_ID}/{session_id}/a.mp3"
    transcription_id = await _create_pending_transcription(
        db, session_id, TEST_USER_ID, gs_uri
    )
    monkeypatch.setattr(gcs_service, "get_object_metadata", lambda uri: None)

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/finalize"
    )

    assert response.status_code == 400
    assert queue.calls == []
    doc = await db["transcriptions"].find_one({"_id": ObjectId(transcription_id)})
    assert doc["status"] == "pending"


@pytest.mark.asyncio
async def test_finalize_rejects_wrong_content_type(
    async_client, upload_context, monkeypatch
):
    db, queue, created = upload_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    gs_uri = f"gs://{settings.gcs_bucket_name}/{TEST_USER_ID}/{session_id}/a.mp3"
    transcription_id = await _create_pending_transcription(
        db, session_id, TEST_USER_ID, gs_uri
    )
    monkeypatch.setattr(
        gcs_service,
        "get_object_metadata",
        lambda uri: {"size": 1000, "content_type": "application/pdf"},
    )

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/finalize"
    )

    assert response.status_code == 400
    assert queue.calls == []


@pytest.mark.asyncio
async def test_finalize_rejects_oversize_object(
    async_client, upload_context, monkeypatch
):
    db, queue, created = upload_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    gs_uri = f"gs://{settings.gcs_bucket_name}/{TEST_USER_ID}/{session_id}/a.mp3"
    transcription_id = await _create_pending_transcription(
        db, session_id, TEST_USER_ID, gs_uri
    )
    monkeypatch.setattr(
        gcs_service,
        "get_object_metadata",
        lambda uri: {"size": settings.max_audio_upload_bytes + 1, "content_type": "audio/mpeg"},
    )

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/finalize"
    )

    assert response.status_code == 400
    assert queue.calls == []


@pytest.mark.asyncio
async def test_finalize_is_owner_scoped(async_client, upload_context, monkeypatch):
    db, queue, created = upload_context
    other_session_id = await _create_session(db, OTHER_USER_ID, created)
    gs_uri = (
        f"gs://{settings.gcs_bucket_name}/{OTHER_USER_ID}/{other_session_id}/a.mp3"
    )
    transcription_id = await _create_pending_transcription(
        db, other_session_id, OTHER_USER_ID, gs_uri
    )
    monkeypatch.setattr(
        gcs_service,
        "get_object_metadata",
        lambda uri: {"size": 1000, "content_type": "audio/mpeg"},
    )

    response = await async_client.post(
        f"/sessions/{other_session_id}/transcriptions/{transcription_id}/finalize"
    )

    assert response.status_code == 404
    assert queue.calls == []
    doc = await db["transcriptions"].find_one({"_id": ObjectId(transcription_id)})
    assert doc["status"] == "pending"


@pytest.mark.asyncio
async def test_finalize_enqueues_transcription(async_client, upload_context, monkeypatch):
    db, queue, created = upload_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    gs_uri = f"gs://{settings.gcs_bucket_name}/{TEST_USER_ID}/{session_id}/a.mp3"
    transcription_id = await _create_pending_transcription(
        db, session_id, TEST_USER_ID, gs_uri
    )
    monkeypatch.setattr(
        gcs_service,
        "get_object_metadata",
        lambda uri: {"size": 1000, "content_type": "audio/mpeg"},
    )

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/finalize"
    )

    assert response.status_code == 202
    body = response.json()
    assert body["transcription_status"] == "queued"
    # The response reports the provider the transcription was created with.
    assert body["provider"] == "fake"
    assert queue.calls == [(transcription_id, 0)]

    doc = await db["transcriptions"].find_one({"_id": ObjectId(transcription_id)})
    assert doc["status"] == "queued"
    session = await db["sessions"].find_one({"_id": ObjectId(session_id)})
    assert session["audio_file_path"] == gs_uri


@pytest.mark.asyncio
async def test_finalize_is_idempotent_for_queued_transcription(
    async_client, upload_context, monkeypatch
):
    db, queue, created = upload_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    gs_uri = f"gs://{settings.gcs_bucket_name}/{TEST_USER_ID}/{session_id}/a.mp3"
    transcription_id = await _create_pending_transcription(
        db, session_id, TEST_USER_ID, gs_uri
    )
    await TranscriptionRepository(db).mark_queued(transcription_id)
    # A re-sent finalize must not need the object or re-enqueue the job.
    monkeypatch.setattr(gcs_service, "get_object_metadata", _unexpected_gcs_call)

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/finalize"
    )

    assert response.status_code == 202
    assert response.json()["transcription_status"] == "queued"
    assert queue.calls == []
    doc = await db["transcriptions"].find_one({"_id": ObjectId(transcription_id)})
    assert doc["status"] == "queued"


@pytest.mark.asyncio
async def test_finalize_rejects_failed_transcription(
    async_client, upload_context, monkeypatch
):
    db, queue, created = upload_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    gs_uri = f"gs://{settings.gcs_bucket_name}/{TEST_USER_ID}/{session_id}/a.mp3"
    transcription_id = await _create_pending_transcription(
        db, session_id, TEST_USER_ID, gs_uri
    )
    await TranscriptionRepository(db).mark_failed_terminal(
        transcription_id, "provider failed"
    )
    monkeypatch.setattr(
        gcs_service,
        "get_object_metadata",
        lambda uri: {"size": 1000, "content_type": "audio/mpeg"},
    )

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/finalize"
    )

    assert response.status_code == 400
    assert queue.calls == []
    doc = await db["transcriptions"].find_one({"_id": ObjectId(transcription_id)})
    assert doc["status"] == "failed"
