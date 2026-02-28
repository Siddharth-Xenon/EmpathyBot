from abc import ABC, abstractmethod
from typing import List
from app.models.transcription import TranscriptSegment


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
