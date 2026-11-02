"""API tests for retrying a failed transcription."""

from uuid import uuid4

import pytest
import pytest_asyncio
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

from app.api.dependencies import get_session_service
from app.database import get_database
from app.main import app
from app.models.session import SessionCreate
from app.repositories.artifact_repository import TranscriptionRepository
from app.repositories.session_repository import SessionRepository
from app.services.session_service import SessionService
from app.services.transcription_queue import TranscriptionQueue

TEST_USER_ID = "000000000000000000000001"


class _RecordingQueue(TranscriptionQueue):
    def __init__(self):
        self.calls = []

    async def enqueue(self, transcription_id, delay_seconds=0):
        self.calls.append((transcription_id, delay_seconds))


@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest_asyncio.fixture
async def retry_context():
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
        SessionCreate(client_name=f"retry-{uuid4().hex}"), user_id
    )
    created_sessions.append(session_id)
    return session_id


async def _create_transcription(db, session_id, user_id, status):
    repo = TranscriptionRepository(db)
    transcription_id = await repo.create(
        session_id=session_id,
        provider="fake",
        raw_audio_path="gs://test-bucket/audio.wav",
        user_id=user_id,
    )
    if status == "failed":
        await repo.mark_failed_terminal(transcription_id, "provider failed")
    elif status == "completed":
        await repo.mark_completed(transcription_id, [])
    return transcription_id


@pytest.mark.asyncio
async def test_retry_failed_transcription_requeues(async_client, retry_context):
    db, queue, created = retry_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    transcription_id = await _create_transcription(
        db, session_id, TEST_USER_ID, "failed"
    )

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/retry"
    )

    assert response.status_code == 202
    assert queue.calls == [(transcription_id, 0)]

    doc = await db["transcriptions"].find_one(
        {"_id": ObjectId(transcription_id)}
    )
    assert doc["status"] == "queued"
    assert doc["provider_job_id"] is None
    assert doc["attempts"] == 0
    assert doc["poll_attempts"] == 0


@pytest.mark.asyncio
async def test_retry_rejects_completed_transcription(async_client, retry_context):
    db, queue, created = retry_context
    session_id = await _create_session(db, TEST_USER_ID, created)
    transcription_id = await _create_transcription(
        db, session_id, TEST_USER_ID, "completed"
    )

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/retry"
    )

    assert response.status_code == 400
    assert queue.calls == []


@pytest.mark.asyncio
async def test_retry_unowned_session_returns_404(async_client, retry_context):
    db, queue, created = retry_context
    other_user = f"other-{uuid4().hex}"
    session_id = await _create_session(db, other_user, created)
    transcription_id = await _create_transcription(
        db, session_id, other_user, "failed"
    )

    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{transcription_id}/retry"
    )

    assert response.status_code == 404
    assert session_id in response.json()["detail"]
    assert queue.calls == []


@pytest.mark.asyncio
async def test_retry_unknown_transcription_returns_404(async_client, retry_context):
    db, queue, created = retry_context
    session_id = await _create_session(db, TEST_USER_ID, created)

    missing_id = str(ObjectId())
    response = await async_client.post(
        f"/sessions/{session_id}/transcriptions/{missing_id}/retry"
    )

    assert response.status_code == 404
    assert missing_id in response.json()["detail"]
    assert queue.calls == []


@pytest.mark.asyncio
async def test_retry_rejects_transcription_from_another_session(
    async_client, retry_context
):
    db, queue, created = retry_context
    session_a = await _create_session(db, TEST_USER_ID, created)
    session_b = await _create_session(db, TEST_USER_ID, created)
    transcription_b = await _create_transcription(
        db, session_b, TEST_USER_ID, "failed"
    )

    response = await async_client.post(
        f"/sessions/{session_a}/transcriptions/{transcription_b}/retry"
    )

    assert response.status_code == 404
    assert transcription_b in response.json()["detail"]
    assert queue.calls == []
