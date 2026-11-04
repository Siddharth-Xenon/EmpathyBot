"""Tests for the delayed transcription queue seam."""

import base64

import pytest

from app.services.transcription_queue import (
    CloudTasksTranscriptionQueue,
    LocalTranscriptionQueue,
    build_cloud_task_request,
    build_cloud_task_rest_payload,
    build_transcription_queue,
)


def test_cloud_task_request_shape():
    request = build_cloud_task_request(
        transcription_id="t1",
        worker_url="https://svc/internal/tasks/transcribe",
        service_account_email="tasks@example.iam.gserviceaccount.com",
        audience="https://svc",
        delay_seconds=60,
    )

    http_request = request["http_request"]

    assert http_request["url"] == "https://svc/internal/tasks/transcribe"
    assert http_request["http_method"] == "POST"
    assert (
        http_request["oidc_token"]["service_account_email"]
        == "tasks@example.iam.gserviceaccount.com"
    )
    assert http_request["oidc_token"]["audience"] == "https://svc"
    assert http_request["body"] == b'{"transcription_id": "t1"}'
    assert request["schedule_time"] is not None


def test_cloud_task_rest_payload_shape():
    payload = build_cloud_task_rest_payload(
        transcription_id="t1",
        worker_url="https://svc/internal/tasks/transcribe",
        service_account_email="tasks@example.iam.gserviceaccount.com",
        audience="https://svc",
        delay_seconds=60,
    )

    task = payload["task"]
    http_request = task["httpRequest"]

    assert http_request["url"] == "https://svc/internal/tasks/transcribe"
    assert http_request["httpMethod"] == "POST"
    assert (
        http_request["oidcToken"]["serviceAccountEmail"]
        == "tasks@example.iam.gserviceaccount.com"
    )
    assert http_request["oidcToken"]["audience"] == "https://svc"
    assert http_request["body"] == base64.b64encode(
        b'{"transcription_id": "t1"}'
    ).decode("ascii")
    assert "scheduleTime" in task


@pytest.mark.asyncio
async def test_local_queue_runs_job():
    class _FakeJob:
        def __init__(self):
            self.processed = []

        async def advance(self, transcription_id):
            self.processed.append(transcription_id)
            return "completed"

    fake_job = _FakeJob()
    queue = LocalTranscriptionQueue(
        db=None, job_service_factory=lambda: fake_job
    )

    await queue.enqueue("t1")
    await queue.drain()

    assert fake_job.processed == ["t1"]


@pytest.mark.asyncio
async def test_local_queue_passes_itself_to_the_job_service(monkeypatch):
    captured = {}

    class _FakeJobService:
        def __init__(self, db, queue=None):
            captured["db"] = db
            captured["queue"] = queue

        async def advance(self, transcription_id):
            captured["transcription_id"] = transcription_id

    monkeypatch.setattr(
        "app.services.transcription_queue.TranscriptionJobService",
        _FakeJobService,
    )

    queue = LocalTranscriptionQueue(db="db")
    await queue.enqueue("t1")
    await queue.drain()

    assert captured["queue"] is queue
    assert captured["transcription_id"] == "t1"


def test_build_transcription_queue_uses_local_when_disabled(monkeypatch):
    monkeypatch.setattr(
        "app.services.transcription_queue.settings.cloud_tasks_enabled", False
    )

    queue = build_transcription_queue(None)

    assert isinstance(queue, LocalTranscriptionQueue)


def test_build_transcription_queue_requires_worker_url_when_enabled(monkeypatch):
    monkeypatch.setattr(
        "app.services.transcription_queue.settings.cloud_tasks_enabled", True
    )
    monkeypatch.setattr(
        "app.services.transcription_queue.settings.cloud_tasks_worker_url", ""
    )

    with pytest.raises(ValueError, match="CLOUD_TASKS_WORKER_URL"):
        build_transcription_queue(None)


def test_build_transcription_queue_uses_cloud_tasks_when_enabled(monkeypatch):
    monkeypatch.setattr(
        "app.services.transcription_queue.settings.cloud_tasks_enabled", True
    )
    monkeypatch.setattr(
        "app.services.transcription_queue.settings.cloud_tasks_worker_url",
        "https://svc/internal/tasks/transcribe",
    )
    monkeypatch.setattr(
        "app.services.transcription_queue.settings.cloud_tasks_project", "project"
    )

    queue = build_transcription_queue(None)

    assert isinstance(queue, CloudTasksTranscriptionQueue)
