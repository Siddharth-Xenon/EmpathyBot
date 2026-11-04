"""Tests for the internal Cloud Tasks worker endpoint."""

from datetime import datetime, timedelta
from uuid import uuid4

import pytest
import pytest_asyncio
from bson import ObjectId
from httpx import ASGITransport, AsyncClient

from app.api.routes.internal_tasks import (
    get_reaper_queue,
    get_transcription_job_service,
)
from app.database import get_database
from app.main import app
from app.repositories.artifact_repository import TranscriptionRepository
from app.services.transcription_queue import TranscriptionQueue


@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


class _FakeJobService:
    def __init__(self, outcome="completed"):
        self.outcome = outcome
        self.calls = []

    async def advance(self, transcription_id):
        self.calls.append(transcription_id)
        return self.outcome


class _ExplodingJobService:
    async def advance(self, transcription_id):
        raise RuntimeError("boom")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "outcome",
    ["completed", "failed", "poll_scheduled", "retry_scheduled", "skipped"],
)
async def test_worker_returns_204_for_all_outcomes(
    async_client, monkeypatch, outcome
):
    monkeypatch.setattr(
        "app.api.routes.internal_tasks.settings.cloud_tasks_enabled", False
    )
    fake_service = _FakeJobService(outcome)
    app.dependency_overrides[get_transcription_job_service] = lambda: fake_service
    try:
        response = await async_client.post(
            "/internal/tasks/transcribe", json={"transcription_id": "t1"}
        )
    finally:
        app.dependency_overrides.pop(get_transcription_job_service, None)

    assert response.status_code == 204
    assert fake_service.calls == ["t1"]


@pytest.mark.asyncio
async def test_worker_requires_oidc_when_enabled(async_client, monkeypatch):
    monkeypatch.setattr(
        "app.api.routes.internal_tasks.settings.cloud_tasks_enabled", True
    )

    response = await async_client.post(
        "/internal/tasks/transcribe", json={"transcription_id": "t1"}
    )

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_worker_accepts_valid_oidc(async_client, monkeypatch):
    monkeypatch.setattr(
        "app.api.routes.internal_tasks.settings.cloud_tasks_enabled", True
    )
    monkeypatch.setattr(
        "app.api.routes.internal_tasks.settings.cloud_tasks_service_account_email",
        "tasks@example.com",
    )
    monkeypatch.setattr(
        "app.api.routes.internal_tasks.settings.cloud_tasks_audience",
        "https://svc",
    )
    monkeypatch.setattr(
        "google.oauth2.id_token.verify_oauth2_token",
        lambda token, request, audience: {"email": "tasks@example.com"},
    )

    fake_service = _FakeJobService("completed")
    app.dependency_overrides[get_transcription_job_service] = lambda: fake_service
    try:
        response = await async_client.post(
            "/internal/tasks/transcribe",
            json={"transcription_id": "t1"},
            headers={"Authorization": "Bearer token"},
        )
    finally:
        app.dependency_overrides.pop(get_transcription_job_service, None)

    assert response.status_code == 204
    assert fake_service.calls == ["t1"]


@pytest.mark.asyncio
async def test_worker_returns_503_on_unexpected_error(async_client, monkeypatch):
    monkeypatch.setattr(
        "app.api.routes.internal_tasks.settings.cloud_tasks_enabled", False
    )
    app.dependency_overrides[get_transcription_job_service] = (
        lambda: _ExplodingJobService()
    )
    try:
        response = await async_client.post(
            "/internal/tasks/transcribe", json={"transcription_id": "t1"}
        )
    finally:
        app.dependency_overrides.pop(get_transcription_job_service, None)

    assert response.status_code == 503


class _RecordingQueue(TranscriptionQueue):
    def __init__(self):
        self.calls = []

    async def enqueue(self, transcription_id, delay_seconds=0):
        self.calls.append((transcription_id, delay_seconds))


@pytest.mark.asyncio
async def test_reaper_requeues_due_polls_and_stale_jobs(
    async_client, monkeypatch
):
    monkeypatch.setattr(
        "app.api.routes.internal_tasks.settings.cloud_tasks_enabled", False
    )
    db = await get_database()
    repo = TranscriptionRepository(db)
    session_prefix = f"reap-{uuid4().hex}"

    async def create(status):
        transcription_id = await repo.create(
            session_id=f"{session_prefix}-{status}",
            provider="fake",
            raw_audio_path="gs://test-bucket/audio.wav",
            user_id="u1",
        )
        if status in {"provider_processing", "submitting"}:
            await repo.mark_queued(transcription_id)
            await repo.claim_for_submission(transcription_id, lease_seconds=60)
        if status == "provider_processing":
            await repo.mark_provider_processing(
                transcription_id,
                "job-1",
                "processing",
                datetime.utcnow() - timedelta(minutes=1),
            )
        if status == "submitting":
            await db["transcriptions"].update_one(
                {"_id": ObjectId(transcription_id)},
                {
                    "$set": {
                        "lease_expires_at": datetime.utcnow()
                        - timedelta(minutes=1)
                    }
                },
            )
        if status == "queued":
            await repo.mark_queued(transcription_id)
            await db["transcriptions"].update_one(
                {"_id": ObjectId(transcription_id)},
                {"$set": {"queued_at": datetime.utcnow() - timedelta(hours=1)}},
            )
        if status == "completed":
            await repo.mark_completed(transcription_id, [])
        return transcription_id

    poll_id = await create("provider_processing")
    submit_id = await create("submitting")
    queued_id = await create("queued")
    completed_id = await create("completed")

    queue = _RecordingQueue()
    app.dependency_overrides[get_reaper_queue] = lambda: queue
    try:
        response = await async_client.post("/internal/tasks/reap")
        submit_doc = await repo.get_by_id(submit_id)
    finally:
        app.dependency_overrides.pop(get_reaper_queue, None)
        await db["transcriptions"].delete_many(
            {"session_id": {"$regex": f"^{session_prefix}"}}
        )

    assert response.status_code == 200
    body = response.json()
    assert body["due_polls"] == 1
    assert body["stale_submissions"] == 1
    assert body["stale_queued"] == 1

    enqueued = {transcription_id for transcription_id, _ in queue.calls}
    assert enqueued == {poll_id, submit_id, queued_id}
    assert completed_id not in enqueued
    assert all(delay == 0 for _, delay in queue.calls)

    assert submit_doc["status"] == "queued"
