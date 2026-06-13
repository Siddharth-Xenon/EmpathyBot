import os
import shutil
from datetime import datetime
from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from app.services.transcription_service import transcription_service
from app.api.dependencies import get_current_user_id
from app.config import settings

router = APIRouter()

UPLOAD_DIR = "uploads"

# Ensure the upload directory exists
os.makedirs(UPLOAD_DIR, exist_ok=True)


@router.post("/")
async def transcribe_audio(
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
):
    """
    Endpoint to receive an audio file, process it via the configured
    TranscriptionProvider (Sarvam AI or Google), and return the
    normalized diarized transcript.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="No filename provided.")

    # Generate a unique path to avoid collisions
    unique_filename = f"{datetime.now().strftime('%Y%m%d_%H%M%S_%f')}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)

    # Save the file temporarily
    try:
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save file: {str(e)}")

    try:
        # Pass the file path to the active transcription strategy
        result = transcription_service.transcribe_file(file_path)

        return {
            "status": "success",
            "provider_used": settings.transcription_provider,
            "transcript": result,
        }
    except Exception as e:
        # Catch and return generic inference errors
        raise HTTPException(status_code=500, detail=f"Transcription failed: {str(e)}")
    finally:
        # Optionally, clean up the temporary downloaded file
        # os.remove(file_path) # disabled for debugging purposes
        pass
