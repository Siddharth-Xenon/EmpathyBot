from typing import List
from app.config import settings
from app.services.transcription.base import TranscriptionProvider
from app.models.transcription import TranscriptSegment


class TranscriptionService:
    """
    Context class that executes transcription using the configured provider.
    """

    def __init__(self):
        self.provider = self._get_provider(settings.transcription_provider)

    def _get_provider(self, provider_name: str) -> TranscriptionProvider:
        """
        Factory method to instantiate the correct provider based on configuration.
        """
        if provider_name.lower() == "sarvam":
            from app.services.transcription.sarvam_provider import SarvamProvider

            return SarvamProvider()
        elif provider_name.lower() == "google":
            from app.services.transcription.google_provider import GoogleProvider

            return GoogleProvider(
                credentials_path=settings.google_application_credentials
                if hasattr(settings, "google_application_credentials")
                else None
            )
        elif provider_name.lower() == "fake":
            from app.services.transcription.fake_provider import FakeBatchProvider

            return FakeBatchProvider()
        elif provider_name.lower() == "fake_fail":
            from app.services.transcription.fake_provider import (
                FailingFakeBatchProvider,
            )

            return FailingFakeBatchProvider()
        else:
            raise ValueError(f"Unknown transcription provider: {provider_name}")

    def transcribe_file(self, audio_file_path: str) -> List[TranscriptSegment]:
        """
        Executes the transcription process using the active provider.
        """
        return self.provider.transcribe(audio_file_path)


transcription_service = TranscriptionService()
