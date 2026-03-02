
import sys
import os
from dotenv import load_dotenv
from app.database import get_database
load_dotenv()

PYTHONPATH = os.getenv("PYTHONPATH")
sys.path.append(PYTHONPATH)

from app.services.memory_service import MemoryService
from app.services.session_service import SessionService
from app.models.transcription import TranscriptSegment

async def trigger_memory_creation(client_id: str, session_id: str):
    db = await get_database()
    service = MemoryService()
    session_service = SessionService(db)
    transcript = await session_service.get_transcript(session_id)
    session_data = await session_service.get_session(session_id)
    
    segments = [TranscriptSegment(**seg) for seg in transcript.get("transcript", [])]
    await service.add_from_transcript(client_id, segments, session_id, session_data["session_date"].isoformat())


if __name__ == "__main__":
    args = sys.argv[1:]
    import asyncio
    asyncio.run(trigger_memory_creation(args[0], args[1]))