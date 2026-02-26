import os
import json
from typing import List, Dict, Any
from sarvamai import SarvamAI
from app.config import settings
from app.services.transcription.base import TranscriptionProvider


class SarvamProvider(TranscriptionProvider):
    """
    Concrete implementation of TranscriptionProvider using Sarvam AI.
    """

    def __init__(self):
        self.client = SarvamAI(api_subscription_key=settings.sarvam_api_key)

    def transcribe(self, audio_file_path: str) -> List[Dict[str, Any]]:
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

    def _parse_json_result(self, json_path: str) -> List[Dict[str, Any]]:
        """
        Parses Sarvam AI's JSON output into the standard List[Dict] schema.
        Assuming the structure matches word-level diarization where words or
        segments have labels.
        """
        with open(json_path, "r", encoding="utf-8") as file:
            data = json.load(file)

        # Standardizing logic. Structure needs to match standard:
        # [{"speaker": "Speaker 1", "text": "Hello"}, {...}]
        # The exact JSON structure from Sarvam `saaras:v3` can vary,
        # but typically diarization is nested within `results` or `utterances`.
        # Taking a generic fallback approach to stitch texts.

        standardized_transcript = []

        if "utterances" in data:
            for utterance in data["utterances"]:
                speaker = utterance.get("speaker", "Speaker 0")
                text = utterance.get("text", "")

                # Consolidate consecutive turns by the same speaker
                if (
                    standardized_transcript
                    and standardized_transcript[-1]["speaker"] == f"Speaker {speaker}"
                ):
                    standardized_transcript[-1]["text"] += " " + text
                else:
                    standardized_transcript.append(
                        {"speaker": f"Speaker {speaker}", "text": text.strip()}
                    )
        elif "results" in data and isinstance(data["results"], list):
            # Fallback parsing strategy for alternative JSON shapes.
            # Assumes simple word-level grouping isn't done,
            # will group whatever text is available under 'Speaker 1' if no diarization.
            text_accum = ""
            for item in data["results"]:
                if isinstance(item, dict) and "transcript" in item:
                    text_accum += item["transcript"] + " "
            standardized_transcript.append(
                {"speaker": "Speaker 1", "text": text_accum.strip()}
            )

        return standardized_transcript
