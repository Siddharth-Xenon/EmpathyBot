"""Service-seam tests for the delayed-polling transcription job state machine.

No MongoDB, no Sarvam, and no Cloud Tasks: the repositories are in-memory,
the provider is deterministic, and the queue only records calls.
"""

import logging
from datetime import datetime, timedelta

import pytest

from app.models.transcription import TranscriptSegment
from app.services.transcription.fake_provider import (
    FailingOnSubmitProvider,
    FakeBatchProvider,
)
from app.services.transcription_job_service import TranscriptionJobService


class _FakeTranscriptionRepo:
    def __init__(self):
        self.docs = {}

    async def get_by_id(self, transcription_id):
        doc = self.docs.get(transcription_id)
        return dict(doc) if doc is not None else None

    async def claim_for_submission(self, transcription_id, lease_seconds):
        doc = self.docs.get(transcription_id)
        if not doc or doc["status"] != "queued":
            return None
        doc["status"] = "submitting"
        doc["attempts"] = doc.get("attempts", 0) + 1
        doc["lease_expires_at"] = datetime.utcnow() + timedelta(
            seconds=lease_seconds
        )
        return dict(doc)

    async def mark_provider_processing(
        self, transcription_id, provider_job_id, provider_state, next_poll_at
    ):
        doc = self.docs[transcription_id]
        doc.update(
            status="provider_processing",
            provider_job_id=provider_job_id,
            provider_state=provider_state,
            next_poll_at=next_poll_at,
            lease_expires_at=None,
            poll_lease_expires_at=None,
        )
        return True

    async def claim_for_poll(self, transcription_id, lease_seconds):
        doc = self.docs.get(transcription_id)
        if not doc or doc["status"] != "provider_processing":
            return None
        now = datetime.utcnow()
        lease = doc.get("poll_lease_expires_at")
        if lease and lease > now:
            return None
        doc["poll_attempts"] = doc.get("poll_attempts", 0) + 1
        doc["poll_lease_expires_at"] = now + timedelta(seconds=lease_seconds)
        return dict(doc)

    async def release_poll(self, transcription_id, provider_state, next_poll_at):
        doc = self.docs[transcription_id]
        doc.update(
            poll_lease_expires_at=None,
            provider_state=provider_state,
            next_poll_at=next_poll_at,
        )
        return True

    async def mark_completed(self, transcription_id, transcript):
        doc = self.docs[transcription_id]
        doc.update(
            status="completed",
            transcript=[
                segment.model_dump() if hasattr(segment, "model_dump") else segment
                for segment in transcript
            ],
            finished_at=datetime.utcnow(),
            poll_lease_expires_at=None,
        )
        return True

    async def mark_failed_terminal(self, transcription_id, error):
        doc = self.docs[transcription_id]
        doc.update(
            status="failed",
            error=error,
            last_error=error,
            finished_at=datetime.utcnow(),
            poll_lease_expires_at=None,
        )
        return True

    async def mark_queued(self, transcription_id):
        doc = self.docs[transcription_id]
        doc.update(
            status="queued",
            provider_job_id=None,
            lease_expires_at=None,
            poll_lease_expires_at=None,
        )
        return True


class _FakeSessionRepo:
    def __init__(self):
        self.statuses = {}
        self.sessions = {}

    async def update_status(self, session_id, status):
        self.statuses[session_id] = status
        return True

    async def get_by_id(self, session_id, user_id):
        return self.sessions.get(session_id)


class _RecordingQueue:
    def __init__(self):
        self.calls = []

    async def enqueue(self, transcription_id, delay_seconds=0):
        self.calls.append((transcription_id, delay_seconds))


class _FailingMemory:
    async def add_from_transcript(self, **kwargs):
        raise RuntimeError("memory service is down")


class _SynchronousProvider:
    def transcribe(self, audio_file_path):
        return [TranscriptSegment(speaker="Speaker 0", text="sync path")]


def make_service(provider=None, memory_factory=None):
    repo = _FakeTranscriptionRepo()
    repo.docs["t1"] = {
        "_id": "t1",
        "session_id": "s1",
        "user_id": "u1",
        "status": "queued",
        "raw_audio_path": "gs://b/a.wav",
        "attempts": 0,
        "poll_attempts": 0,
        "provider_job_id": None,
        "lease_expires_at": None,
        "poll_lease_expires_at": None,
    }
    session_repo = _FakeSessionRepo()
    session_repo.sessions["s1"] = {
        "_id": "s1",
        "user_id": "u1",
        "client_id": "c1",
        "session_date": "2026-01-01",
    }
    queue = _RecordingQueue()
    service = TranscriptionJobService(
        db=None,
        provider=provider or FakeBatchProvider(polls_before_complete=0),
        transcription_repo=repo,
        session_repo=session_repo,
        queue=queue,
        memory_service_factory=memory_factory,
    )
    return service, repo, queue


@pytest.mark.asyncio
async def test_submit_moves_to_provider_processing_and_schedules_poll():
    service, repo, queue = make_service()

    assert await service.advance("t1") == "poll_scheduled"

    assert repo.docs["t1"]["status"] == "provider_processing"
    assert repo.docs["t1"]["provider_job_id"].startswith("fake-")
    assert queue.calls == [("t1", 60)]


@pytest.mark.asyncio
async def test_processing_poll_reschedules():
    service, repo, queue = make_service(
        provider=FakeBatchProvider(polls_before_complete=2)
    )
    await service.advance("t1")  # submit

    assert await service.advance("t1") == "poll_scheduled"

    assert repo.docs["t1"]["status"] == "provider_processing"
    assert queue.calls[-1] == ("t1", 60)


@pytest.mark.asyncio
async def test_completed_poll_stores_transcript_and_updates_session():
    service, repo, _ = make_service(provider=FakeBatchProvider(polls_before_complete=0))
    await service.advance("t1")  # submit

    assert await service.advance("t1") == "completed"

    assert repo.docs["t1"]["status"] == "completed"
    assert repo.docs["t1"]["transcript"][0]["speaker"] == "Speaker 0"
    assert service.session_repo.statuses["s1"] == "transcribed"


@pytest.mark.asyncio
async def test_poll_limit_marks_failed(monkeypatch):
    monkeypatch.setattr(
        "app.services.transcription_job_service.settings.transcription_max_poll_attempts",
        2,
    )
    service, repo, _ = make_service(
        provider=FakeBatchProvider(polls_before_complete=99)
    )

    await service.advance("t1")  # submit
    assert await service.advance("t1") == "poll_scheduled"  # poll 1
    assert await service.advance("t1") == "poll_scheduled"  # poll 2
    assert await service.advance("t1") == "failed"  # poll 3 exceeds the limit

    assert repo.docs["t1"]["status"] == "failed"


@pytest.mark.asyncio
async def test_submit_retry_then_terminal_failure(monkeypatch):
    monkeypatch.setattr(
        "app.services.transcription_job_service.settings.transcription_submit_max_attempts",
        2,
    )
    service, repo, queue = make_service(provider=FailingOnSubmitProvider())

    assert await service.advance("t1") == "retry_scheduled"
    assert repo.docs["t1"]["status"] == "queued"
    assert queue.calls == [("t1", 10)]

    assert await service.advance("t1") == "failed"
    assert repo.docs["t1"]["status"] == "failed"


@pytest.mark.asyncio
async def test_memory_failure_does_not_fail_transcription(monkeypatch):
    monkeypatch.setattr(
        "app.services.transcription_job_service.settings.mem0_enabled", True
    )
    service, repo, _ = make_service(
        provider=FakeBatchProvider(polls_before_complete=0),
        memory_factory=_FailingMemory,
    )

    await service.advance("t1")  # submit
    assert await service.advance("t1") == "completed"

    assert repo.docs["t1"]["status"] == "completed"


@pytest.mark.asyncio
async def test_completed_job_is_skipped():
    service, repo, queue = make_service()
    repo.docs["t1"]["status"] = "completed"

    assert await service.advance("t1") == "skipped"
    assert queue.calls == []


@pytest.mark.asyncio
async def test_duplicate_poll_while_lease_active_is_skipped():
    service, repo, _ = make_service(
        provider=FakeBatchProvider(polls_before_complete=99)
    )
    await service.advance("t1")  # submit
    repo.docs["t1"]["poll_lease_expires_at"] = datetime.utcnow() + timedelta(
        seconds=60
    )

    assert await service.advance("t1") == "skipped"


@pytest.mark.asyncio
async def test_stale_submitting_job_is_requeued():
    service, repo, queue = make_service()
    repo.docs["t1"]["status"] = "submitting"
    repo.docs["t1"]["lease_expires_at"] = datetime.utcnow() - timedelta(seconds=1)

    assert await service.advance("t1") == "retry_scheduled"

    assert repo.docs["t1"]["status"] == "queued"
    assert queue.calls == [("t1", 0)]


@pytest.mark.asyncio
async def test_non_batch_provider_completes_in_one_step():
    service, repo, _ = make_service(provider=_SynchronousProvider())

    assert await service.advance("t1") == "completed"

    assert repo.docs["t1"]["status"] == "completed"
    assert repo.docs["t1"]["transcript"][0]["text"] == "sync path"


@pytest.mark.asyncio
async def test_retryable_failure_logs_event(monkeypatch, caplog):
    monkeypatch.setattr(
        "app.services.transcription_job_service.settings.transcription_submit_max_attempts",
        2,
    )
    caplog.set_level(logging.WARNING)
    service, repo, _ = make_service(provider=FailingOnSubmitProvider())

    assert await service.advance("t1") == "retry_scheduled"

    assert "event=transcription_retry" in caplog.text


@pytest.mark.asyncio
async def test_terminal_failure_logs_event(monkeypatch, caplog):
    monkeypatch.setattr(
        "app.services.transcription_job_service.settings.transcription_submit_max_attempts",
        1,
    )
    caplog.set_level(logging.ERROR)
    service, repo, _ = make_service(provider=FailingOnSubmitProvider())

    assert await service.advance("t1") == "failed"

    assert "event=transcription_failed" in caplog.text
