from abc import ABC, abstractmethod
from typing import List, Dict, Any


class TranscriptionProvider(ABC):
    """
    Abstract base class for transcription providers.
    Every concrete transcription provider must implement the `transcribe` method.
    """

    @abstractmethod
    def transcribe(self, audio_file_path: str) -> List[Dict[str, Any]]:
        """
        Transcribes the given audio file and returns a list of dictionaries,
        where each dictionary contains 'speaker' and 'text' keys representing
        a continuous utterance by a single speaker.

        Must support speaker diarization for 2 speakers (Therapist and Client).

        Args:
            audio_file_path (str): The local path to the audio file to transcribe.

        Returns:
            List[Dict[str, Any]]: Example:
            [
                {"speaker": "Speaker 1", "text": "Hello, how are you?"},
                {"speaker": "Speaker 2", "text": "I'm doing well, thank you."},
                ...
            ]
        """
        pass
