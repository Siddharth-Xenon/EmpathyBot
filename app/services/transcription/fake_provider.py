from typing import Dict, List
from uuid import uuid4

from app.models.transcription import TranscriptSegment
from app.services.transcription.base import (
    BatchTranscriptionProvider,
    ProviderJobState,
    ProviderJobStatus,
)


class FakeBatchProvider(BatchTranscriptionProvider):
    """Deterministic in-memory provider for local development and tests."""

    def __init__(self, polls_before_complete: int = 2):
        self.polls_before_complete = polls_before_complete
        self._remaining_polls: Dict[str, int] = {}

    def submit(self, audio_file_path: str) -> str:
        job_id = f"fake-{uuid4().hex[:8]}"
        self._remaining_polls[job_id] = self.polls_before_complete
        return job_id

    def poll(self, provider_job_id: str) -> ProviderJobStatus:
        remaining = self._remaining_polls.get(provider_job_id)
        if remaining is None:
            return ProviderJobStatus(ProviderJobState.FAILED, "unknown fake job")
        if remaining <= 0:
            return ProviderJobStatus(ProviderJobState.COMPLETED)
        self._remaining_polls[provider_job_id] = remaining - 1
        return ProviderJobStatus(ProviderJobState.PROCESSING)

    def fetch_transcript(self, provider_job_id: str) -> List[TranscriptSegment]:
        return [
            TranscriptSegment(speaker="Speaker 0", text="Fake client line."),
            TranscriptSegment(speaker="Speaker 1", text="Fake therapist line."),
        ]

    def transcribe(self, audio_file_path: str) -> List[TranscriptSegment]:
        return self.fetch_transcript(self.submit(audio_file_path))


class FailingFakeBatchProvider(FakeBatchProvider):
    """Submits successfully, then reports the provider job as failed."""

    def poll(self, provider_job_id: str) -> ProviderJobStatus:
        return ProviderJobStatus(ProviderJobState.FAILED, "fake provider failure")

    def transcribe(self, audio_file_path: str) -> List[TranscriptSegment]:
        raise RuntimeError("fake provider failure")


class FailingOnSubmitProvider(FakeBatchProvider):
    """Fails while submitting, for submit-retry tests."""

    def submit(self, audio_file_path: str) -> str:
        raise RuntimeError("fake submit failure")
