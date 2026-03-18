import os
import json
import logging
import tempfile
import time
import urllib.parse
from typing import List
import httpx
from google.cloud import storage
from sarvamai import SarvamAI
from app.config import settings

logger = logging.getLogger(__name__)
from app.services.transcription.base import TranscriptionProvider
from app.models.transcription import TranscriptSegment


class SarvamProvider(TranscriptionProvider):
    """
    Concrete implementation of TranscriptionProvider using Sarvam AI.
    """

    def __init__(self):
        self.client = SarvamAI(api_subscription_key=settings.sarvam_api_key)

    def transcribe(self, audio_file_path: str) -> List[TranscriptSegment]:
        temp_file_path = None
        target_path = audio_file_path

        if audio_file_path.startswith("gs://"):
            client = storage.Client()
            parsed = urllib.parse.urlparse(audio_file_path)
            bucket = client.bucket(parsed.netloc)
            blob = bucket.blob(parsed.path.lstrip("/"))

            suffix = os.path.splitext(audio_file_path)[1]
            fd, temp_file_path = tempfile.mkstemp(suffix=suffix)
            os.close(fd)

            blob.download_to_filename(temp_file_path)
            target_path = temp_file_path

        try:
            # Create a transcription job
            job = self.client.speech_to_text_job.create_job(
                model="saaras:v3",
                mode="transcribe",
                language_code="unknown",
                with_diarization=True,
                num_speakers=2,
            )

            # Retry upload with increased timeout for slow networks
            for attempt in range(3):
                try:
                    job.upload_files(file_paths=[target_path], timeout=300.0)
                    break
                except (httpx.ReadTimeout, httpx.ConnectTimeout):
                    if attempt == 2:
                        raise
                    wait_secs = 5 * (attempt + 1)
                    logger.warning(
                        "Sarvam upload attempt %d timed out, retrying in %ds...",
                        attempt + 1, wait_secs,
                    )
                    time.sleep(wait_secs)

            job.start()
            job.wait_until_complete(timeout=900)

            file_results = job.get_file_results()

            if not file_results["successful"]:
                error_message = "Unknown error"
                if file_results["failed"]:
                    error_message = file_results["failed"][0].get(
                        "error_message", error_message
                    )
                raise RuntimeError(f"Sarvam AI transcription failed: {error_message}")

            # Download outputs
            output_dir = "output"
            job.download_outputs(output_dir=output_dir)

            # Determine the downloaded file path
            # Sarvam outputs a JSON file named like the uploaded file + .json
            # (e.g. test.ogg -> test.ogg.json in the output_dir)
            original_filename = os.path.basename(target_path)
            json_output_path = os.path.join(output_dir, f"{original_filename}.json")

            if not os.path.exists(json_output_path):
                raise FileNotFoundError(f"Transcript JSON not found at {json_output_path}")

            return self._parse_json_result(json_output_path)
        finally:
            if temp_file_path and os.path.exists(temp_file_path):
                os.remove(temp_file_path)

    def _parse_json_result(self, json_path: str) -> List[TranscriptSegment]:
        """
        Parses Sarvam AI's JSON output into the standard List[TranscriptSegment] schema.
        Handles multiple response shapes from saaras:v3.
        """
        with open(json_path, "r", encoding="utf-8") as file:
            data = json.load(file)

        standardized_transcript: List[TranscriptSegment] = []

        # Primary: diarized_transcript.entries (saaras:v3 actual format)
        diarized = data.get("diarized_transcript")
        if diarized and "entries" in diarized:
            for entry in diarized["entries"]:
                speaker_id = entry.get("speaker_id", "0")
                text = entry.get("transcript", "")
                start_time = entry.get("start_time_seconds")
                end_time = entry.get("end_time_seconds")
                speaker_label = f"Speaker {speaker_id}"

                if (
                    standardized_transcript
                    and standardized_transcript[-1].speaker == speaker_label
                ):
                    standardized_transcript[-1].text += " " + text
                    if end_time is not None:
                        standardized_transcript[-1].end_time = end_time
                else:
                    standardized_transcript.append(
                        TranscriptSegment(
                            speaker=speaker_label,
                            text=text.strip(),
                            start_time=start_time,
                            end_time=end_time,
                        )
                    )
            return standardized_transcript

        # Fallback 1: utterances
        if "utterances" in data:
            for utterance in data["utterances"]:
                speaker = utterance.get("speaker", "Speaker 0")
                text = utterance.get("text", "")

                if (
                    standardized_transcript
                    and standardized_transcript[-1].speaker == f"Speaker {speaker}"
                ):
                    standardized_transcript[-1].text += " " + text
                else:
                    standardized_transcript.append(
                        TranscriptSegment(speaker=f"Speaker {speaker}", text=text.strip())
                    )
            return standardized_transcript

        # Fallback 2: results array
        if "results" in data and isinstance(data["results"], list):
            text_accum = ""
            for item in data["results"]:
                if isinstance(item, dict) and "transcript" in item:
                    text_accum += item["transcript"] + " "
            standardized_transcript.append(
                TranscriptSegment(speaker="Speaker 1", text=text_accum.strip())
            )
            return standardized_transcript

        # Last resort: use top-level transcript field
        if "transcript" in data and isinstance(data["transcript"], str):
            standardized_transcript.append(
                TranscriptSegment(speaker="Speaker 0", text=data["transcript"])
            )

        return standardized_transcript
