import os
import json
from typing import List
from sarvamai import SarvamAI
from app.config import settings
from app.services.transcription.base import TranscriptionProvider
from app.models.transcription import TranscriptSegment


class SarvamProvider(TranscriptionProvider):
    """
    Concrete implementation of TranscriptionProvider using Sarvam AI.
    """

    def __init__(self):
        self.client = SarvamAI(api_subscription_key=settings.sarvam_api_key)

    def transcribe(self, audio_file_path: str) -> List[TranscriptSegment]:
        # Create a transcription job
        job = self.client.speech_to_text_job.create_job(
            model="saaras:v3",
            mode="transcribe",
            language_code="unknown",
            with_diarization=True,
            num_speakers=2,
        )

        job.upload_files(file_paths=[audio_file_path])
        job.start()
        job.wait_until_complete()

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
        original_filename = os.path.basename(audio_file_path)
        json_output_path = os.path.join(output_dir, f"{original_filename}.json")

        if not os.path.exists(json_output_path):
            raise FileNotFoundError(f"Transcript JSON not found at {json_output_path}")

        return self._parse_json_result(json_output_path)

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
