import os
from google.cloud import speech_v1p1beta1 as speech
from typing import List, Dict, Any


class TranscriptionService:
    """
    A service class to handle audio transcription using Google Cloud Speech-to-Text.
    Supports speaker diarization (2 speakers) and English + Hindi languages.
    """

    def __init__(self, credentials_path: str = None):
        """
        Initialize the TranscriptionService.

        Args:
            credentials_path (str, optional): Path to the Google Cloud service account JSON key.
                                              If not provided, it will look for the
                                              GOOGLE_APPLICATION_CREDENTIALS environment variable.
        """
        if credentials_path:
            os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = credentials_path

        # Initialize the Google Cloud Speech client
        self.client = speech.SpeechClient()

    def transcribe_audio(
        self, gcs_uri: str = None, local_file_path: str = None
    ) -> List[Dict[str, Any]]:
        """
        Transcribes an audio file with speaker diarization for English and Hindi.

        Args:
            gcs_uri (str, optional): Google Cloud Storage URI (e.g., gs://bucket/audio.wav).
                                     Required for audio files longer than 1 minute.
            local_file_path (str, optional): Path to a local audio file.

        Returns:
            List[Dict[str, Any]]: A list of dictionaries containing speaker tags and their corresponding text.
        """
        if not gcs_uri and not local_file_path:
            raise ValueError("Must provide either gcs_uri or local_file_path.")

        # Configure the audio source
        if gcs_uri:
            audio = speech.RecognitionAudio(uri=gcs_uri)
        else:
            with open(local_file_path, "rb") as audio_file:
                content = audio_file.read()
            audio = speech.RecognitionAudio(content=content)

        # Configure diarization settings for 2 speakers
        diarization_config = speech.SpeakerDiarizationConfig(
            enable_speaker_diarization=True,
            min_speaker_count=2,
            max_speaker_count=2,
        )

        # Configure the recognition settings
        # Using en-IN as primary and hi-IN as alternative for English + Hindi support
        config = speech.RecognitionConfig(
            encoding=speech.RecognitionConfig.AudioEncoding.LINEAR16,
            sample_rate_hertz=16000,  # Adjust based on your audio file's sample rate
            language_code="en-IN",
            alternative_language_codes=["hi-IN"],
            diarization_config=diarization_config,
        )

        # For files > 1 minute, use long_running_recognize
        # For shorter files, you can use recognize
        # Assuming files might be longer conversations, we use long_running_recognize
        print("Starting transcription process...")
        operation = self.client.long_running_recognize(config=config, audio=audio)

        print("Waiting for operation to complete...")
        response = operation.result(timeout=3600)

        return self._format_diarization_response(response)

    def _format_diarization_response(self, response: Any) -> List[Dict[str, Any]]:
        """
        Parses the Google STT response to extract speaker-separated transcripts.
        """
        # The diarization result is typically in the last result
        if not response.results:
            return []

        result = response.results[-1]
        if not result.alternatives:
            return []

        words_info = result.alternatives[0].words

        transcripts = []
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
                # Speaker changed, save the previous speaker's transcript
                transcripts.append(
                    {
                        "speaker": f"Speaker {current_speaker}",
                        "text": " ".join(current_transcript),
                    }
                )
                # Start new transcript for the new speaker
                current_speaker = speaker_tag
                current_transcript = [word]

        # Append the last speaker's transcript
        if current_transcript:
            transcripts.append(
                {
                    "speaker": f"Speaker {current_speaker}",
                    "text": " ".join(current_transcript),
                }
            )

        # Consolidate consecutive utterances by the same speaker (if any)
        consolidated = []
        for t in transcripts:
            if consolidated and consolidated[-1]["speaker"] == t["speaker"]:
                consolidated[-1]["text"] += " " + t["text"]
            else:
                consolidated.append(t)

        return consolidated


# Example FastAPI Integration:
#
# from fastapi import FastAPI, UploadFile, File
# from transcription_service import TranscriptionService
# import shutil
#
# app = FastAPI()
# stt_service = TranscriptionService()
#
# @app.post("/transcribe/")
# async def transcribe_endpoint(file: UploadFile = File(...)):
#     file_location = f"temp_{file.filename}"
#     with open(file_location, "wb+") as file_object:
#         shutil.copyfileobj(file.file, file_object)
#
#     try:
#         results = stt_service.transcribe_audio(local_file_path=file_location)
#         return {"transcription": results}
#     finally:
#         os.remove(file_location)
