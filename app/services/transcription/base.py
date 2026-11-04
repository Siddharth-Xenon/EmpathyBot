from abc import ABC, abstractmethod
from dataclasses import dataclass
from enum import Enum
from typing import List

from app.models.transcription import TranscriptSegment


class ProviderJobState(str, Enum):
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"


@dataclass
class ProviderJobStatus:
    state: ProviderJobState
    error: str | None = None


class TranscriptionProvider(ABC):
    """
    Abstract base class for transcription providers.
    Every concrete transcription provider must implement the `transcribe` method.
    """

    @abstractmethod
    def transcribe(self, audio_file_path: str) -> List[TranscriptSegment]:
        """
        Transcribes the given audio file and returns a list of TranscriptSegments,
        where each segment contains 'speaker' and 'text' representing
        a continuous utterance by a single speaker.

        Must support speaker diarization for 2 speakers (Therapist and Client).

        Args:
            audio_file_path (str): The local path to the audio file to transcribe.

        Returns:
            List[TranscriptSegment]
        """
        pass


class BatchTranscriptionProvider(TranscriptionProvider, ABC):
    """A provider that submits a batch job and can be polled for its result."""

    @abstractmethod
    def submit(self, audio_file_path: str) -> str:
        """Submit an audio file for transcription and return a provider job id."""
        pass

    @abstractmethod
    def poll(self, provider_job_id: str) -> ProviderJobStatus:
        """Return the current state of a submitted batch job."""
        pass

    @abstractmethod
    def fetch_transcript(self, provider_job_id: str) -> List[TranscriptSegment]:
        """Download and parse the transcript for a completed batch job."""
        pass
