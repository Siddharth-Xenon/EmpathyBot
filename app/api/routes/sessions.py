import os

from fastapi import APIRouter, UploadFile, File, HTTPException, Query
from fastapi.responses import StreamingResponse
from google.cloud import storage
from typing import Optional

from app.database import get_database
from app.models.session import SessionCreate
from app.models.artifacts import ArtifactType
from app.services.session_service import SessionService

router = APIRouter()


async def _get_service() -> SessionService:
    db = await get_database()
    return SessionService(db)


@router.post(
    "/",
    summary="Create a new therapy session",
    description=(
        "Creates a new therapy session record with client metadata. "
        "The session starts in `created` status and is ready to receive an audio upload."
    ),
    response_description="The newly created session object with its MongoDB ID.",
)
async def create_session(data: SessionCreate):
    """
    **Request body:**
    - `client_name` (str, required): Name of the therapy client.
    - `session_date` (datetime, optional): Defaults to current UTC time.
    - `notes` (str, optional): Free-text notes about the session.
    """
    service = await _get_service()
    session = await service.create_session(data)
    return {"status": "success", "session": session}


@router.get(
    "/",
    summary="List all therapy sessions",
    description="Returns the most recent 50 therapy sessions, sorted by creation date (newest first).",
    response_description="A list of session objects.",
)
async def list_sessions():
    service = await _get_service()
    sessions = await service.list_sessions()
    return {"status": "success", "sessions": sessions}


@router.get(
    "/{session_id}",
    summary="Get a single therapy session",
    description="Retrieves full details of a specific therapy session by its MongoDB ObjectId.",
    response_description="The session object if found.",
    responses={404: {"description": "Session not found."}},
)
async def get_session(
    session_id: str,
    template_id: Optional[str] = Query(
        default=None,
        description="Optional Template ID to use for Documentation feature. If none, internal default (SOAP) is used.",
    ),
):
    service = await _get_service()
    session = await service.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    return {"status": "success", "session": session}


@router.get(
    "/{session_id}/transcript",
    summary="Get the transcription for a session",
    description=(
        "Returns the most recent completed transcription for the given session. "
        "Includes the diarized transcript, provider used, and audio file path."
    ),
    response_description="The transcription object if found.",
    responses={404: {"description": "No transcription found for this session."}},
)
async def get_transcript(session_id: str):
    service = await _get_service()
    transcript = await service.get_transcript(session_id)
    if not transcript:
        raise HTTPException(
            status_code=404, detail="No transcription found for this session"
        )
    return {"status": "success", "transcription": transcript}


@router.post(
    "/{session_id}/upload-audio",
    summary="Upload audio and auto-transcribe",
    description=(
        "Uploads an audio file for the given session. The file is saved to disk, "
        "then the configured transcription provider (Sarvam AI / Google) runs "
        "automatically. On success, the session status transitions to `transcribed` "
        "and the diarized transcript is stored in the `transcriptions` collection."
    ),
    response_description="Transcription result including session_id, provider used, and the full transcript.",
    responses={400: {"description": "Session not found or upload failed."}},
)
async def upload_audio(
    session_id: str,
    file: UploadFile = File(..., description="Audio file (WAV, MP3, etc.)"),
):
    """
    **Flow:** Save audio → Create transcription record → Run transcription → Store result → Update session status.
    """
    service = await _get_service()
    try:
        result = await service.upload_audio(session_id, file)
        return {"status": "success", **result}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/{session_id}/run-feature",
    summary="Run an AI feature on the session transcript",
    description=(
        "Executes one of the available AI-powered features against the session's "
        "completed transcript. The result is stored as an artifact in the `artifacts` collection. "
        "Requires a completed transcription — upload audio first.\n\n"
        "**Available features:**\n"
        f"- `{ArtifactType.ANALYSIS}` — Psychological analysis (themes, risk flags)\n"
        f"- `{ArtifactType.SUMMARY}` — Concise session summary\n"
        f"- `{ArtifactType.DOCUMENTATION}` — Clinical documentation (SOAP/DAP notes)"
    ),
    response_description="The generated artifact content along with its artifact_id.",
    responses={
        400: {
            "description": "Unknown feature, session not found, or no completed transcription."
        }
    },
)
async def run_feature(
    session_id: str,
    feature: str = Query(
        ...,
        description=f"Feature to run: {ArtifactType.ANALYSIS}, {ArtifactType.SUMMARY}, {ArtifactType.DOCUMENTATION}",
        examples=["analysis", "summary", "documentation"],
    ),
    template_id: Optional[str] = Query(
        default=None,
        description="Optional Template ID to use for Documentation feature. If none, internal default (SOAP) is used.",
    ),
):
    service = await _get_service()
    try:
        result = await service.run_feature(session_id, feature, template_id)
        return {"status": "success", **result}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get(
    "/{session_id}/artifacts",
    summary="Retrieve generated artifacts for a session",
    description=(
        "Returns all AI-generated artifacts for a session. "
        "Optionally filter by artifact type (analysis, summary, documentation)."
    ),
    response_description="A list of artifact objects for the session.",
)
async def get_artifacts(
    session_id: str,
    artifact_type: Optional[str] = Query(
        default=None,
        description=f"Filter by type: {ArtifactType.ANALYSIS}, {ArtifactType.SUMMARY}, or {ArtifactType.DOCUMENTATION}",
    ),
):
    service = await _get_service()
    artifacts = await service.get_artifacts(session_id, artifact_type)
    return {"status": "success", "artifacts": artifacts}


@router.get(
    "/{session_id}/audio",
    summary="Stream the session's audio file",
    description="Returns the uploaded audio file for the given session as a streaming download from Google Cloud Storage.",
    responses={404: {"description": "No audio file found for this session."}},
)
async def get_audio(session_id: str):
    """Stream the audio file from Google Cloud Storage."""
    service = await _get_service()
    session = await service.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    audio_path = session.get("audio_file_path")
    if not audio_path:
        raise HTTPException(status_code=404, detail="No audio file found for this session")

    # If it's a GCS URI (e.g. gs://bucket-name/filename.wav)
    if audio_path.startswith("gs://"):
        # Parse bucket and blob name
        parts = audio_path.replace("gs://", "").split("/", 1)
        if len(parts) != 2:
            raise HTTPException(status_code=500, detail="Invalid GCS URI in database.")
        
        bucket_name, blob_name = parts
        
        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        blob = bucket.blob(blob_name)
        
        if not blob.exists():
            raise HTTPException(status_code=404, detail="Audio file not found in storage.")
            
        def iterfile():
            # Download file as a stream in chunks
            with blob.open("rb") as f:
                while chunk := f.read(8192):
                    yield chunk

        return StreamingResponse(
            iterfile(), 
            media_type="audio/mpeg", # Or determine dynamically
            headers={"Content-Disposition": f"inline; filename={blob_name}"}
        )
    
    # Fallback for old local files (mostly for local development before the migration)
    if not os.path.isfile(audio_path):
        raise HTTPException(status_code=404, detail="Audio file not found locally")
        
    def iter_local():
        with open(audio_path, mode="rb") as file_like:
            yield from file_like

    return StreamingResponse(
        iter_local(),
        media_type="audio/mpeg",
        headers={"Content-Disposition": f"inline; filename={os.path.basename(audio_path)}"}
    )
