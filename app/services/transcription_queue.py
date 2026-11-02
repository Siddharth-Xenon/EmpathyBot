"""Durable delayed queue for transcription jobs.

Cloud Tasks schedules the next ``advance()`` call. Local development uses
an in-process asyncio task that honors the same delay, so the job service
does not need a second code path.

The Cloud Tasks path uses the REST API (rather than google-cloud-tasks)
because the generated client's current release requires protobuf 6, which
conflicts with mem0ai's protobuf<6 constraint.
"""

import asyncio
import base64
import json
import logging
from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional

import httpx
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.services.transcription_job_service import TranscriptionJobService

logger = logging.getLogger(__name__)

CLOUD_TASKS_API = "https://cloudtasks.googleapis.com/v2"
CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform"


class TranscriptionQueue(ABC):
    @abstractmethod
    async def enqueue(
        self, transcription_id: str, delay_seconds: int = 0
    ) -> None:
        pass


class LocalTranscriptionQueue(TranscriptionQueue):
    """In-process queue for local development and tests."""

    def __init__(
        self,
        db: AsyncIOMotorDatabase,
        job_service_factory: Optional[Callable[[], TranscriptionJobService]] = None,
    ):
        self.db = db
        self.job_service_factory = job_service_factory or (
            lambda: TranscriptionJobService(db, queue=self)
        )
        self._tasks: set = set()

    async def enqueue(
        self, transcription_id: str, delay_seconds: int = 0
    ) -> None:
        task = asyncio.create_task(
            self._run_after(delay_seconds, transcription_id)
        )
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _run_after(self, delay_seconds: int, transcription_id: str) -> None:
        if delay_seconds > 0:
            await asyncio.sleep(delay_seconds)
        try:
            await self.job_service_factory().advance(transcription_id)
        except Exception:
            logger.exception(
                "Local transcription task failed for %s", transcription_id
            )

    async def drain(self) -> None:
        """Await all scheduled local tasks (test helper)."""
        if self._tasks:
            await asyncio.gather(*list(self._tasks), return_exceptions=True)


def build_cloud_task_request(
    transcription_id: str,
    worker_url: str,
    service_account_email: str,
    audience: str,
    delay_seconds: int = 0,
) -> dict:
    schedule_time = datetime.now(timezone.utc) + timedelta(seconds=delay_seconds)
    return {
        "schedule_time": schedule_time,
        "http_request": {
            "url": worker_url,
            "http_method": "POST",
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps(
                {"transcription_id": transcription_id}
            ).encode("utf-8"),
            "oidc_token": {
                "service_account_email": service_account_email,
                "audience": audience,
            },
        },
    }


def build_cloud_task_rest_payload(
    transcription_id: str,
    worker_url: str,
    service_account_email: str,
    audience: str,
    delay_seconds: int = 0,
) -> dict:
    request = build_cloud_task_request(
        transcription_id=transcription_id,
        worker_url=worker_url,
        service_account_email=service_account_email,
        audience=audience,
        delay_seconds=delay_seconds,
    )

    task = {
        "httpRequest": {
            "url": request["http_request"]["url"],
            "httpMethod": request["http_request"]["http_method"],
            "headers": request["http_request"]["headers"],
            "body": base64.b64encode(
                request["http_request"]["body"]
            ).decode("ascii"),
            "oidcToken": {
                "serviceAccountEmail": request["http_request"]["oidc_token"][
                    "service_account_email"
                ],
                "audience": request["http_request"]["oidc_token"]["audience"],
            },
        }
    }
    if delay_seconds > 0:
        task["scheduleTime"] = (
            request["schedule_time"].isoformat().replace("+00:00", "Z")
        )

    return {"task": task}


class CloudTasksTranscriptionQueue(TranscriptionQueue):
    """Cloud Tasks REST implementation; each task calls the worker once."""

    def __init__(
        self,
        project: str,
        location: str,
        queue: str,
        worker_url: str,
        service_account_email: str,
        audience: str,
    ):
        self.queue_path = f"projects/{project}/locations/{location}/queues/{queue}"
        self.worker_url = worker_url
        self.service_account_email = service_account_email
        self.audience = audience

    async def enqueue(
        self, transcription_id: str, delay_seconds: int = 0
    ) -> None:
        payload = build_cloud_task_rest_payload(
            transcription_id=transcription_id,
            worker_url=self.worker_url,
            service_account_email=self.service_account_email,
            audience=self.audience,
            delay_seconds=delay_seconds,
        )

        token = await asyncio.to_thread(self._access_token)
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{CLOUD_TASKS_API}/{self.queue_path}/tasks",
                headers={"Authorization": f"Bearer {token}"},
                json=payload,
            )
            response.raise_for_status()

    @staticmethod
    def _access_token() -> str:
        import google.auth
        from google.auth.transport.requests import Request as GoogleAuthRequest

        credentials, _ = google.auth.default(scopes=[CLOUD_PLATFORM_SCOPE])
        credentials.refresh(GoogleAuthRequest())
        return credentials.token


def build_transcription_queue(db: AsyncIOMotorDatabase) -> TranscriptionQueue:
    if not settings.cloud_tasks_enabled:
        return LocalTranscriptionQueue(db)

    if not settings.cloud_tasks_worker_url:
        raise ValueError(
            "CLOUD_TASKS_WORKER_URL is required when CLOUD_TASKS_ENABLED=true"
        )

    project = settings.cloud_tasks_project or settings.google_cloud_project
    audience = settings.cloud_tasks_audience or settings.cloud_tasks_worker_url

    return CloudTasksTranscriptionQueue(
        project=project,
        location=settings.cloud_tasks_location,
        queue=settings.cloud_tasks_queue,
        worker_url=settings.cloud_tasks_worker_url,
        service_account_email=settings.cloud_tasks_service_account_email,
        audience=audience,
    )
