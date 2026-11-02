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
from app.models.transcription import TranscriptSegment
from app.services.transcription.base import (
    BatchTranscriptionProvider,
    ProviderJobState,
    ProviderJobStatus,
)

logger = logging.getLogger(__name__)


class SarvamProvider(BatchTranscriptionProvider):
    """
    Concrete implementation of TranscriptionProvider using Sarvam AI.

    The batch API is split into submit / poll / fetch_transcript so the worker
    never has to hold a request open while Sarvam processes the audio.
    """

    def __init__(self):
        self.client = SarvamAI(api_subscription_key=settings.sarvam_api_key)

    def submit(self, audio_file_path: str) -> str:
        target_path, temp_file_path = self._download_if_gcs(audio_file_path)
        try:
            job = self.client.speech_to_text_job.create_job(
                model="saaras:v3",
                mode="transcribe",
                language_code="unknown",
                with_diarization=True,
                num_speakers=2,
            )
            self._upload_with_retry(job, target_path)
            job.start()
            return job.job_id
        finally:
            if temp_file_path and os.path.exists(temp_file_path):
                os.remove(temp_file_path)

    def poll(self, provider_job_id: str) -> ProviderJobStatus:
        status = self.client.speech_to_text_job.get_status(provider_job_id)
        raw_state = getattr(status.job_state, "value", status.job_state)
        state = str(raw_state).lower()

        if state == "completed":
            return ProviderJobStatus(ProviderJobState.COMPLETED)
        if state == "failed":
            error = getattr(status, "error_message", None) or "Sarvam job failed"
            return ProviderJobStatus(ProviderJobState.FAILED, error)
        return ProviderJobStatus(ProviderJobState.PROCESSING)

    def fetch_transcript(self, provider_job_id: str) -> List[TranscriptSegment]:
        job = self.client.speech_to_text_job.get_job(provider_job_id)
        file_results = job.get_file_results()

        if not file_results["successful"]:
            error_message = "Unknown error"
            if file_results["failed"]:
                error_message = file_results["failed"][0].get(
                    "error_message", error_message
                )
            raise RuntimeError(f"Sarvam AI transcription failed: {error_message}")

        with tempfile.TemporaryDirectory() as output_dir:
            job.download_outputs(output_dir=output_dir)
            json_files = [
                name for name in os.listdir(output_dir) if name.endswith(".json")
            ]
            if not json_files:
                raise FileNotFoundError(
                    f"Transcript JSON not found in {output_dir}"
                )
            return self._parse_json_result(os.path.join(output_dir, json_files[0]))

    def transcribe(self, audio_file_path: str) -> List[TranscriptSegment]:
        """Synchronous path used by the legacy standalone /transcribe route."""
        job_id = self.submit(audio_file_path)
        job = self.client.speech_to_text_job.get_job(job_id)
        job.wait_until_complete(timeout=900)
        return self.fetch_transcript(job_id)

    def _download_if_gcs(self, audio_file_path: str) -> tuple[str, str | None]:
        if not audio_file_path.startswith("gs://"):
            return audio_file_path, None

        client = storage.Client()
        parsed = urllib.parse.urlparse(audio_file_path)
        bucket = client.bucket(parsed.netloc)
        blob = bucket.blob(parsed.path.lstrip("/"))

        suffix = os.path.splitext(audio_file_path)[1]
        fd, temp_file_path = tempfile.mkstemp(suffix=suffix)
        os.close(fd)

        blob.download_to_filename(temp_file_path)
        return temp_file_path, temp_file_path

    def _upload_with_retry(self, job, target_path: str) -> None:
        for attempt in range(3):
            try:
                job.upload_files(file_paths=[target_path], timeout=300.0)
                return
            except (httpx.ReadTimeout, httpx.ConnectTimeout):
                if attempt == 2:
                    raise
                wait_secs = 5 * (attempt + 1)
                logger.warning(
                    "Sarvam upload attempt %d timed out, retrying in %ds...",
                    attempt + 1,
                    wait_secs,
                )
                time.sleep(wait_secs)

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
                        TranscriptSegment(
                            speaker=f"Speaker {speaker}", text=text.strip()
                        )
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
