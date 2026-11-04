"""Delayed-polling transcription job service.

Each ``advance()`` call advances one transcription by one step:

- ``queued`` -> submit to the provider and schedule the first poll
- ``provider_processing`` -> poll the provider, then finish, reschedule, or fail
- ``submitting`` -> recover a stale submit lease

The queue is a durable timer. This service owns the retry policy so the
worker endpoint never has to hold a request open while Sarvam works.
"""

import asyncio
import logging
from datetime import datetime, timedelta
from typing import Any, Callable, Literal, Protocol

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.repositories.artifact_repository import TranscriptionRepository
from app.repositories.session_repository import SessionRepository
from app.services.transcription.base import (
    BatchTranscriptionProvider,
    ProviderJobState,
    TranscriptionProvider,
)

logger = logging.getLogger(__name__)

AdvanceOutcome = Literal[
    "completed", "failed", "poll_scheduled", "retry_scheduled", "skipped"
]


class TranscriptionQueueProtocol(Protocol):
    async def enqueue(
        self, transcription_id: str, delay_seconds: int = 0
    ) -> None: ...


class TranscriptionJobService:
    """Advances one transcription job by one step."""

    def __init__(
        self,
        db: AsyncIOMotorDatabase,
        provider: TranscriptionProvider | None = None,
        transcription_repo: TranscriptionRepository | None = None,
        session_repo: SessionRepository | None = None,
        queue: TranscriptionQueueProtocol | None = None,
        memory_service_factory: Callable[[], Any] | None = None,
    ):
        if provider is None:
            from app.services.transcription_service import TranscriptionService

            provider = TranscriptionService().provider

        self.provider = provider
        self.transcription_repo = (
            transcription_repo or TranscriptionRepository(db)
        )
        self.session_repo = session_repo or SessionRepository(db)
        self.queue = queue
        self.memory_service_factory = memory_service_factory

    async def advance(self, transcription_id: str) -> AdvanceOutcome:
        doc = await self.transcription_repo.get_by_id(transcription_id)
        if doc is None or doc.get("status") in {"completed", "failed"}:
            return "skipped"

        status = doc.get("status")
        if status == "queued":
            return await self._submit(transcription_id)
        if status == "submitting":
            return await self._recover_stale_submit(doc)
        if status == "provider_processing":
            return await self._poll(doc)
        return "skipped"

    async def _submit(self, transcription_id: str) -> AdvanceOutcome:
        claimed = await self.transcription_repo.claim_for_submission(
            transcription_id, settings.transcription_submit_lease_seconds
        )
        if claimed is None:
            return "skipped"

        if not isinstance(self.provider, BatchTranscriptionProvider):
            return await self._transcribe_synchronously(claimed)

        try:
            provider_job_id = await asyncio.to_thread(
                self.provider.submit, claimed["raw_audio_path"]
            )
        except Exception as exc:
            return await self._handle_submit_failure(claimed, exc)

        next_poll_at = datetime.utcnow() + timedelta(
            seconds=settings.transcription_poll_interval_seconds
        )
        moved = await self.transcription_repo.mark_provider_processing(
            transcription_id, provider_job_id, "processing", next_poll_at
        )
        if not moved:
            return "skipped"

        await self._enqueue(
            transcription_id, settings.transcription_poll_interval_seconds
        )
        return "poll_scheduled"

    async def _transcribe_synchronously(self, doc: dict) -> AdvanceOutcome:
        """Fallback for providers without a batch API (e.g. Google)."""
        try:
            transcript = await asyncio.to_thread(
                self.provider.transcribe, doc["raw_audio_path"]
            )
        except Exception as exc:
            return await self._handle_submit_failure(doc, exc)

        completed = await self.transcription_repo.mark_completed(
            doc["_id"], transcript
        )
        if not completed:
            return "skipped"

        await self.session_repo.update_status(doc["session_id"], "transcribed")
        await self._extract_memories(doc, transcript)
        return "completed"

    async def _handle_submit_failure(
        self, doc: dict, exc: Exception
    ) -> AdvanceOutcome:
        logger.warning(
            "event=transcription_retry transcription_id=%s session_id=%s "
            "attempts=%s error=%s",
            doc.get("_id"),
            doc.get("session_id"),
            doc.get("attempts"),
            type(exc).__name__,
        )
        if doc.get("attempts", 0) >= settings.transcription_submit_max_attempts:
            await self.transcription_repo.mark_failed_terminal(
                doc["_id"], str(exc)
            )
            logger.error(
                "event=transcription_failed transcription_id=%s session_id=%s "
                "attempts=%s error=%s",
                doc.get("_id"),
                doc.get("session_id"),
                doc.get("attempts"),
                type(exc).__name__,
            )
            return "failed"

        await self.transcription_repo.mark_queued(doc["_id"])
        await self._enqueue(
            doc["_id"], self._backoff_seconds(doc.get("attempts", 0))
        )
        return "retry_scheduled"

    async def _recover_stale_submit(self, doc: dict) -> AdvanceOutcome:
        lease = doc.get("lease_expires_at")
        if lease is not None and lease > datetime.utcnow():
            return "skipped"

        await self.transcription_repo.mark_queued(doc["_id"])
        await self._enqueue(doc["_id"], 0)
        return "retry_scheduled"

    async def _poll(self, doc: dict) -> AdvanceOutcome:
        claimed = await self.transcription_repo.claim_for_poll(
            doc["_id"], settings.transcription_submit_lease_seconds
        )
        if claimed is None:
            return "skipped"

        if claimed.get("poll_attempts", 0) > settings.transcription_max_poll_attempts:
            await self.transcription_repo.mark_failed_terminal(
                doc["_id"], "transcription timed out"
            )
            logger.error(
                "event=transcription_failed transcription_id=%s session_id=%s "
                "poll_attempts=%s error=timeout",
                doc.get("_id"),
                doc.get("session_id"),
                claimed.get("poll_attempts"),
            )
            return "failed"

        try:
            status = await asyncio.to_thread(
                self.provider.poll, claimed["provider_job_id"]
            )
        except Exception as exc:
            return await self._handle_poll_failure(claimed, exc)

        if status.state == ProviderJobState.COMPLETED:
            return await self._complete(claimed)
        if status.state == ProviderJobState.FAILED:
            await self.transcription_repo.mark_failed_terminal(
                doc["_id"], status.error or "provider reported failure"
            )
            logger.error(
                "event=transcription_failed transcription_id=%s session_id=%s "
                "error=provider",
                doc.get("_id"),
                doc.get("session_id"),
            )
            return "failed"

        await self.transcription_repo.release_poll(
            doc["_id"],
            status.state.value,
            datetime.utcnow()
            + timedelta(seconds=settings.transcription_poll_interval_seconds),
        )
        await self._enqueue(
            doc["_id"], settings.transcription_poll_interval_seconds
        )
        return "poll_scheduled"

    async def _handle_poll_failure(
        self, doc: dict, exc: Exception
    ) -> AdvanceOutcome:
        logger.warning(
            "event=transcription_retry transcription_id=%s session_id=%s "
            "poll_attempts=%s error=%s",
            doc.get("_id"),
            doc.get("session_id"),
            doc.get("poll_attempts"),
            type(exc).__name__,
        )
        if doc.get("poll_attempts", 0) >= settings.transcription_max_poll_attempts:
            await self.transcription_repo.mark_failed_terminal(
                doc["_id"], str(exc)
            )
            logger.error(
                "event=transcription_failed transcription_id=%s session_id=%s "
                "poll_attempts=%s error=%s",
                doc.get("_id"),
                doc.get("session_id"),
                doc.get("poll_attempts"),
                type(exc).__name__,
            )
            return "failed"

        await self.transcription_repo.release_poll(
            doc["_id"],
            "error",
            datetime.utcnow()
            + timedelta(seconds=settings.transcription_poll_interval_seconds),
        )
        await self._enqueue(
            doc["_id"], settings.transcription_poll_interval_seconds
        )
        return "retry_scheduled"

    async def _complete(self, doc: dict) -> AdvanceOutcome:
        try:
            transcript = await asyncio.to_thread(
                self.provider.fetch_transcript, doc["provider_job_id"]
            )
        except Exception as exc:
            return await self._handle_poll_failure(doc, exc)

        completed = await self.transcription_repo.mark_completed(
            doc["_id"], transcript
        )
        if not completed:
            return "skipped"

        await self.session_repo.update_status(doc["session_id"], "transcribed")
        await self._extract_memories(doc, transcript)
        return "completed"

    async def _extract_memories(self, doc: dict, transcript: list) -> None:
        if not settings.mem0_enabled or not doc.get("user_id"):
            return

        try:
            session = await self.session_repo.get_by_id(
                doc["session_id"], doc["user_id"]
            )
            if not session or not session.get("client_id"):
                return

            if self.memory_service_factory is None:
                from app.services.memory_service import MemoryService

                memory_service = MemoryService()
            else:
                memory_service = self.memory_service_factory()

            await memory_service.add_from_transcript(
                client_id=session["client_id"],
                transcript=transcript,
                session_id=doc["session_id"],
                session_date=str(session.get("session_date", "")),
            )
        except Exception as exc:
            logger.warning(
                "Memory extraction failed for session %s: %s",
                doc.get("session_id"),
                exc,
            )

    async def _enqueue(self, transcription_id: str, delay_seconds: int) -> None:
        if self.queue is None:
            raise RuntimeError("Transcription job queue is not configured")
        await self.queue.enqueue(
            transcription_id, delay_seconds=delay_seconds
        )

    @staticmethod
    def _backoff_seconds(attempts: int) -> int:
        return min(300, 10 * (2 ** max(attempts - 1, 0)))
