"""Tests for the internal Cloud Tasks worker endpoint."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.api.routes.internal_tasks import get_transcription_job_service
from app.main import app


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
