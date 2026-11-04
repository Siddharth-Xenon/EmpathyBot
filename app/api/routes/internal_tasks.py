"""Internal transcription worker endpoints.

Cloud Tasks calls ``/internal/tasks/transcribe``; Cloud Scheduler will call
``/internal/tasks/reap`` (Task 7). These routes are not Therapist-facing and
do not use the JWT dependency. When Cloud Tasks is enabled they verify the
Google-signed OIDC token instead.
"""

import logging
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from app.config import settings
from app.database import get_database
from app.repositories.artifact_repository import TranscriptionRepository
from app.services.transcription_job_service import TranscriptionJobService
from app.services.transcription_queue import (
    TranscriptionQueue,
    build_transcription_queue,
)

logger = logging.getLogger(__name__)

router = APIRouter()


class TranscriptionTaskRequest(BaseModel):
    transcription_id: str


async def get_transcription_job_service() -> TranscriptionJobService:
    db = await get_database()
    return TranscriptionJobService(db, queue=build_transcription_queue(db))


async def get_reaper_queue() -> TranscriptionQueue:
    db = await get_database()
    return build_transcription_queue(db)


async def verify_internal_task(request: Request) -> None:
    """Verify the Cloud Tasks / Cloud Scheduler OIDC token.

    Local development (cloud_tasks_enabled=False) skips verification so the
    local queue and tests can call the endpoint directly.
    """
    if not settings.cloud_tasks_enabled:
        return

    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing OIDC token")

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="Missing OIDC token")

    from google.auth.transport.requests import Request as GoogleAuthRequest
    from google.oauth2 import id_token

    audience = settings.cloud_tasks_audience or settings.cloud_tasks_worker_url
    try:
        claims = id_token.verify_oauth2_token(
            token, GoogleAuthRequest(), audience=audience
        )
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid OIDC token")

    expected_email = settings.cloud_tasks_service_account_email
    if expected_email and claims.get("email") != expected_email:
        raise HTTPException(status_code=403, detail="Unexpected task identity")


@router.post(
    "/transcribe",
    status_code=204,
    dependencies=[Depends(verify_internal_task)],
)
async def run_transcription_task(
    body: TranscriptionTaskRequest,
    service: TranscriptionJobService = Depends(get_transcription_job_service),
):
    try:
        outcome = await service.advance(body.transcription_id)
    except Exception:
        logger.exception(
            "Transcription task failed for %s", body.transcription_id
        )
        raise HTTPException(
            status_code=503, detail="Transient transcription task failure"
        )

    logger.info(
        "event=transcription_task transcription_id=%s outcome=%s",
        body.transcription_id,
        outcome,
    )
    return Response(status_code=204)


@router.post("/reap", dependencies=[Depends(verify_internal_task)])
async def reap_stuck_transcriptions(
    queue: TranscriptionQueue = Depends(get_reaper_queue),
):
    db = await get_database()
    repo = TranscriptionRepository(db)
    now = datetime.utcnow()
    grace = now - timedelta(seconds=settings.transcription_reaper_grace_seconds)
    batch_size = settings.transcription_reaper_batch_size

    due_polls = await repo.list_due_polls(now, batch_size)
    for doc in due_polls:
        await queue.enqueue(doc["_id"])

    stale_submissions = await repo.list_stale_submissions(now, batch_size)
    for doc in stale_submissions:
        await repo.mark_queued(doc["_id"])
        await queue.enqueue(doc["_id"])

    stale_queued = await repo.list_stale_queued(grace, batch_size)
    for doc in stale_queued:
        await queue.enqueue(doc["_id"])

    logger.info(
        "event=transcription_reap due_polls=%s stale_submissions=%s stale_queued=%s",
        len(due_polls),
        len(stale_submissions),
        len(stale_queued),
    )
    return {
        "status": "success",
        "due_polls": len(due_polls),
        "stale_submissions": len(stale_submissions),
        "stale_queued": len(stale_queued),
    }
