import os
from typing import List, Any
from app.services.transcription.base import TranscriptionProvider
from app.models.transcription import TranscriptSegment
from google.cloud import speech_v1p1beta1 as speech


class GoogleProvider(TranscriptionProvider):
    """
    Concrete implementation of TranscriptionProvider using Google Cloud STT.
    """

    def __init__(self, credentials_path: str = None):
        if credentials_path:
            os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = credentials_path

        self.client = speech.SpeechClient()

    def transcribe(self, audio_file_path: str) -> List[TranscriptSegment]:
        if audio_file_path.startswith("gs://"):
            audio = speech.RecognitionAudio(uri=audio_file_path)
        else:
            with open(audio_file_path, "rb") as audio_file:
                content = audio_file.read()
            audio = speech.RecognitionAudio(content=content)

        diarization_config = speech.SpeakerDiarizationConfig(
            enable_speaker_diarization=True,
            min_speaker_count=2,
            max_speaker_count=2,
        )

        config = speech.RecognitionConfig(
            encoding=speech.RecognitionConfig.AudioEncoding.LINEAR16,
            sample_rate_hertz=16000,
            language_code="en-IN",
            alternative_language_codes=["hi-IN"],
            diarization_config=diarization_config,
        )

        operation = self.client.long_running_recognize(config=config, audio=audio)
        response = operation.result(timeout=3600)

        return self._format_diarization_response(response)

    def _format_diarization_response(self, response: Any) -> List[TranscriptSegment]:
        """
        Parses the Google STT response to extract standardized speaker-separated transcripts.
        """
        if not response.results:
            return []

        result = response.results[-1]
        if not result.alternatives:
            return []

        words_info = result.alternatives[0].words

        transcripts: List[TranscriptSegment] = []
        current_speaker = None
        current_transcript = []

        for word_info in words_info:
            speaker_tag = word_info.speaker_tag
            word = word_info.word

            if current_speaker is None:
                current_speaker = speaker_tag
                current_transcript.append(word)
            elif current_speaker == speaker_tag:
                current_transcript.append(word)
            else:
                transcripts.append(
                    TranscriptSegment(
                        speaker=f"Speaker {current_speaker}",
                        text=" ".join(current_transcript),
                    )
                )
                current_speaker = speaker_tag
                current_transcript = [word]

        if current_transcript:
            transcripts.append(
                TranscriptSegment(
                    speaker=f"Speaker {current_speaker}",
                    text=" ".join(current_transcript),
                )
            )

        consolidated: List[TranscriptSegment] = []
        for t in transcripts:
            if consolidated and consolidated[-1].speaker == t.speaker:
                consolidated[-1].text += " " + t.text
            else:
                consolidated.append(t)

        return consolidated
