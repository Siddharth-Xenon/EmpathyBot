"""Debug helper: reproduce the transcription failure for the most recent upload.

Usage (from repo root):
    venv/Scripts/python.exe scripts/debug_last_transcription.py            # list recent records
    venv/Scripts/python.exe scripts/debug_last_transcription.py --run      # re-run transcription on the latest one
"""

import sys
import traceback

from pymongo import MongoClient

from app.config import settings


def main() -> None:
    client = MongoClient(settings.mongo_db_conn_str)
    db = client["empathy"]
    records = list(db.transcriptions.find().sort([("_id", -1)]).limit(3))

    for rec in records:
        print(
            f"session={rec.get('session_id')} | path={rec.get('raw_audio_path')} | "
            f"status={rec.get('status')} | provider={rec.get('provider')}"
        )

    if "--run" not in sys.argv:
        return

    latest = records[0]
    audio_path = latest["raw_audio_path"]
    print(f"\nRe-running transcription on: {audio_path}\n")

    from app.services.transcription.sarvam_provider import SarvamProvider

    try:
        segments = SarvamProvider().transcribe(audio_path)
        print(f"SUCCESS: {len(segments)} segments")
        for seg in segments[:5]:
            print(f"  {seg.speaker}: {seg.text[:80]}")
    except Exception:
        print("FAILED with traceback:")
        traceback.print_exc()


if __name__ == "__main__":
    main()
