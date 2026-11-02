"""Repository tests for delayed-polling transcription job state.

These tests use the real MongoDB at MONGO_DB_CONN_STR, but conftest.py pins
the database name to empathy_test. Each test uses a unique session id and
deletes its documents.
"""

from datetime import datetime, timedelta
from uuid import uuid4

import pytest
import pytest_asyncio
from bson import ObjectId

from app.database import get_database
from app.repositories.artifact_repository import TranscriptionRepository


@pytest.fixture
def session_id() -> str:
    return f"repo-test-{uuid4().hex}"


@pytest_asyncio.fixture
async def repo() -> TranscriptionRepository:
    return TranscriptionRepository(await get_database())


@pytest_asyncio.fixture(autouse=True)
async def cleanup(session_id: str):
    yield
    db = await get_database()
    await db["transcriptions"].delete_many({"session_id": session_id})


async def _create(repo: TranscriptionRepository, session_id: str) -> str:
    return await repo.create(
        session_id=session_id,
        provider="fake",
        raw_audio_path="gs://test-bucket/audio.wav",
        user_id="user-1",
    )


@pytest.mark.asyncio
async def test_submit_claim_is_exclusive(repo: TranscriptionRepository, session_id: str):
    tid = await _create(repo, session_id)
    await repo.mark_queued(tid)

    first = await repo.claim_for_submission(tid, lease_seconds=60)
    second = await repo.claim_for_submission(tid, lease_seconds=60)

    assert first is not None
    assert first["status"] == "submitting"
    assert first["attempts"] == 1
    assert second is None


@pytest.mark.asyncio
async def test_poll_claim_is_exclusive_and_counts_attempts(
    repo: TranscriptionRepository, session_id: str
):
    tid = await _create(repo, session_id)
    await repo.mark_queued(tid)
    await repo.claim_for_submission(tid, lease_seconds=60)
    await repo.mark_provider_processing(tid, "job-1", "processing", datetime.utcnow())

    first = await repo.claim_for_poll(tid, lease_seconds=60)
    second = await repo.claim_for_poll(tid, lease_seconds=60)

    assert first is not None
    assert first["poll_attempts"] == 1
    assert second is None


@pytest.mark.asyncio
async def test_expired_poll_lease_can_be_reclaimed(
    repo: TranscriptionRepository, session_id: str
):
    tid = await _create(repo, session_id)
    await repo.mark_queued(tid)
    await repo.claim_for_submission(tid, lease_seconds=60)
    await repo.mark_provider_processing(tid, "job-1", "processing", datetime.utcnow())
    await repo.claim_for_poll(tid, lease_seconds=60)

    db = await get_database()
    await db["transcriptions"].update_one(
        {"_id": ObjectId(tid)},
        {"$set": {"poll_lease_expires_at": datetime.utcnow() - timedelta(seconds=1)}},
    )

    reclaimed = await repo.claim_for_poll(tid, lease_seconds=60)

    assert reclaimed is not None
    assert reclaimed["poll_attempts"] == 2


@pytest.mark.asyncio
async def test_due_polls_and_retry_reset(
    repo: TranscriptionRepository, session_id: str
):
    tid = await _create(repo, session_id)
    await repo.mark_queued(tid)
    await repo.claim_for_submission(tid, lease_seconds=60)
    await repo.mark_provider_processing(
        tid, "job-1", "processing", datetime.utcnow() - timedelta(minutes=1)
    )

    due = await repo.list_due_polls(datetime.utcnow(), limit=10)
    assert any(doc["_id"] == tid for doc in due)

    await repo.mark_failed_terminal(tid, "provider exploded")
    doc = await repo.get_by_id(tid)
    assert doc["status"] == "failed"
    assert doc["error"] == "provider exploded"

    assert await repo.reset_for_retry(tid) is True
    doc = await repo.get_by_id(tid)
    assert doc["status"] == "queued"
    assert doc["attempts"] == 0
    assert doc["poll_attempts"] == 0
    assert doc["provider_job_id"] is None
    assert doc["error"] is None


@pytest.mark.asyncio
async def test_stale_submissions_and_queued_jobs_are_listed(
    repo: TranscriptionRepository, session_id: str
):
    db = await get_database()
    tid = await _create(repo, session_id)
    await repo.mark_queued(tid)
    await repo.claim_for_submission(tid, lease_seconds=60)

    past = datetime.utcnow() - timedelta(minutes=1)
    await db["transcriptions"].update_one(
        {"_id": ObjectId(tid)}, {"$set": {"lease_expires_at": past}}
    )

    stale = await repo.list_stale_submissions(datetime.utcnow(), limit=10)
    assert any(doc["_id"] == tid for doc in stale)

    await repo.mark_queued(tid)
    await db["transcriptions"].update_one(
        {"_id": ObjectId(tid)}, {"$set": {"queued_at": past}}
    )

    stale_queued = await repo.list_stale_queued(datetime.utcnow(), limit=10)
    assert any(doc["_id"] == tid for doc in stale_queued)
