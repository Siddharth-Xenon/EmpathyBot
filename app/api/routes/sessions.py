import os

from fastapi import APIRouter, UploadFile, File, HTTPException, Query, Request, Depends
from pydantic import BaseModel
from fastapi.responses import StreamingResponse
from google.cloud import storage
from typing import Optional

from app.config import settings
from app.models.session import SessionCreate
from app.models.artifacts import ArtifactType
from app.services.session_service import (
    AudioUploadNotFoundError,
    AudioUploadValidationError,
    SessionService,
)
from app.api.dependencies import get_session_service

router = APIRouter()


@router.post(
    "/",
    summary="Create a new therapy session",
    description=(
        "Creates a new therapy session record with client metadata. "
        "The session starts in `created` status and is ready to receive an audio upload."
    ),
    response_description="The newly created session object with its MongoDB ID.",
    responses={400: {"description": "Client not found or missing required fields."}},
)
async def create_session(
    data: SessionCreate,
    service: SessionService = Depends(get_session_service),
):
    """
    **Request body:**
    - `client_id` (str, optional): ID of the existing client.
    - `client_name` (str, optional): Name of the client (required if client_id is not provided).
    - `session_date` (datetime, optional): Defaults to current UTC time.
    - `notes` (str, optional): Free-text notes about the session.
    """
    try:
        session = await service.create_session(data)
        return {"status": "success", "session": session}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get(
    "/",
    summary="List all therapy sessions",
    description=(
        "Returns the most recent 50 therapy sessions, sorted by creation date (newest first). "
        "Archived sessions are excluded unless `include_archived=true`."
    ),
    response_description="A list of session objects.",
)
async def list_sessions(
    include_archived: bool = Query(
        default=False,
        description="Include archived (soft-deleted) sessions in the result.",
    ),
    service: SessionService = Depends(get_session_service),
):
    sessions = await service.list_sessions(include_archived=include_archived)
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
    service: SessionService = Depends(get_session_service),
):
    session = await service.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    return {"status": "success", "session": session}


@router.delete(
    "/{session_id}",
    summary="Archive a therapy session (soft delete)",
    description=(
        "Soft deletes a session by marking it as archived. The session and its "
        "transcript/artifacts are kept and it can be restored later via the restore endpoint."
    ),
    response_description="The archived session object.",
    responses={404: {"description": "Session not found."}},
)
async def archive_session(
    session_id: str,
    service: SessionService = Depends(get_session_service),
):
    try:
        session = await service.archive_session(session_id)
        return {"status": "success", "session": session}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post(
    "/{session_id}/restore",
    summary="Restore an archived therapy session",
    description="Restores a previously archived (soft-deleted) session so it appears in lists again.",
    response_description="The restored session object.",
    responses={404: {"description": "Session not found."}},
)
async def restore_session(
    session_id: str,
    service: SessionService = Depends(get_session_service),
):
    try:
        session = await service.restore_session(session_id)
        return {"status": "success", "session": session}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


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
async def get_transcript(
    session_id: str,
    service: SessionService = Depends(get_session_service),
):
    transcript = await service.get_transcript(session_id)
    if not transcript:
        raise HTTPException(
            status_code=404, detail="No transcription found for this session"
        )
    return {"status": "success", "transcription": transcript}


class SegmentTextUpdate(BaseModel):
    text: str


@router.patch(
    "/{session_id}/transcript/segments/{segment_id}",
    summary="Update transcript segment text",
    description="Updates the text of a single transcript segment (inline edit).",
    responses={404: {"description": "Segment not found in this session."}},
)
async def update_segment(
    session_id: str,
    segment_id: str,
    data: SegmentTextUpdate,
    service: SessionService = Depends(get_session_service),
):
    try:
        await service.update_transcript_segment(
            session_id, segment_id, data.text
        )
        return {"status": "success"}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


class SessionNotesUpdate(BaseModel):
    notes: Optional[str] = None


@router.patch(
    "/{session_id}/notes",
    summary="Update therapist notes for a session",
    description="Saves free-text therapist observations to the session record.",
    responses={404: {"description": "Session not found."}},
)
async def update_session_notes(
    session_id: str,
    data: SessionNotesUpdate,
    service: SessionService = Depends(get_session_service),
):
    try:
        await service.update_session_notes(session_id, data.notes)
        return {"status": "success"}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post(
    "/{session_id}/upload-audio",
    status_code=202,
    summary="Upload audio and start transcription in the background",
    description=(
        "Uploads an audio file for the given session to Google Cloud Storage, "
        "creates a `pending` transcription record, and starts the configured "
        "transcription provider (Sarvam AI / Google) in the background. "
        "Returns `202 Accepted` immediately with the `transcription_id`; poll "
        "`GET /sessions/{session_id}/transcriptions/{transcription_id}` until the "
        "status becomes `completed` or `failed`. On success, the session status "
        "transitions to `transcribed`."
    ),
    response_description="The pending transcription job: session_id, transcription_id, audio path, and provider.",
    responses={400: {"description": "Session not found or upload failed."}},
)
async def upload_audio(
    session_id: str,
    file: UploadFile = File(..., description="Audio file (WAV, MP3, etc.)"),
    service: SessionService = Depends(get_session_service),
):
    """
    **Flow:** Save audio to GCS → Create `pending` transcription record → Return 202.
    Transcription (and memory extraction) runs in the background.
    """
    try:
        result = await service.upload_audio(session_id, file)
        return {"status": "accepted", **result}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


class AudioUploadUrlRequest(BaseModel):
    filename: str
    content_type: str
    size_bytes: int


def _require_direct_upload_enabled() -> None:
    if not settings.audio_direct_upload_enabled:
        raise HTTPException(
            status_code=501,
            detail="Direct audio uploads are disabled",
        )


@router.post(
    "/{session_id}/audio-upload-url",
    summary="Create a signed URL for direct-to-GCS audio upload",
    description=(
        "Returns a short-lived signed PUT URL plus a `pending` transcription "
        "record. The client uploads the audio file directly to GCS, then calls "
        "the finalize endpoint to queue transcription. Returns `501` while "
        "direct uploads are disabled."
    ),
    response_description=(
        "The signed upload URL, target GCS URI, transcription ID, and expiry."
    ),
    responses={
        400: {"description": "Unsupported content type or file too large."},
        404: {"description": "Session not found."},
        501: {"description": "Direct uploads are disabled."},
    },
)
async def create_audio_upload_url(
    session_id: str,
    data: AudioUploadUrlRequest,
    service: SessionService = Depends(get_session_service),
):
    _require_direct_upload_enabled()
    try:
        return await service.create_audio_upload_url(
            session_id=session_id,
            filename=data.filename,
            content_type=data.content_type,
            size_bytes=data.size_bytes,
        )
    except AudioUploadNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except AudioUploadValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post(
    "/{session_id}/transcriptions/{transcription_id}/finalize",
    status_code=202,
    summary="Finalize a direct-to-GCS audio upload",
    description=(
        "Verifies the uploaded object exists with an allowed content type and "
        "size, records it on the session, and enqueues the transcription job."
    ),
    response_description="The queued transcription job.",
    responses={
        400: {"description": "Object missing, wrong content type, or too large."},
        404: {"description": "Session or transcription not found."},
        501: {"description": "Direct uploads are disabled."},
    },
)
async def finalize_audio_upload(
    session_id: str,
    transcription_id: str,
    service: SessionService = Depends(get_session_service),
):
    _require_direct_upload_enabled()
    try:
        return await service.finalize_audio_upload(session_id, transcription_id)
    except AudioUploadNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except AudioUploadValidationError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get(
    "/{session_id}/transcriptions/{transcription_id}",
    summary="Poll the status of a transcription job",
    description=(
        "Returns the transcription record for a background transcription job. "
        "`status` is `pending` while the provider is still working, `completed` "
        "with the full transcript on success, or `failed` with an `error` message."
    ),
    response_description="The transcription record including status, transcript, and error (if failed).",
    responses={404: {"description": "Transcription not found for this session."}},
)
async def get_transcription_status(
    session_id: str,
    transcription_id: str,
    service: SessionService = Depends(get_session_service),
):
    transcription = await service.get_transcription_status(session_id, transcription_id)
    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found for this session",
        )
    return {"status": "success", "transcription": transcription}


@router.post(
    "/{session_id}/transcriptions/{transcription_id}/retry",
    status_code=202,
    summary="Retry a failed transcription",
    description=(
        "Resets a failed transcription to queued and enqueues it again. "
        "Only failed jobs can be retried."
    ),
    responses={
        400: {"description": "Transcription is not in a failed state."},
        404: {"description": "Session or transcription not found."},
    },
)
async def retry_transcription(
    session_id: str,
    transcription_id: str,
    service: SessionService = Depends(get_session_service),
):
    try:
        return await service.retry_transcription(session_id, transcription_id)
    except ValueError as e:
        detail = str(e)
        status_code = 404 if "not found" in detail else 400
        raise HTTPException(status_code=status_code, detail=detail)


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
    service: SessionService = Depends(get_session_service),
):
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
    service: SessionService = Depends(get_session_service),
):
    artifacts = await service.get_artifacts(session_id, artifact_type)
    return {"status": "success", "artifacts": artifacts}


@router.get(
    "/{session_id}/audio",
    summary="Stream the session's audio file",
    description="Returns the uploaded audio file for the given session as a streaming download from Google Cloud Storage with Range request support for seeking.",
    responses={404: {"description": "No audio file found for this session."}},
)
async def get_audio(
    session_id: str,
    request: Request,
    service: SessionService = Depends(get_session_service),
):
    """Stream the audio file from Google Cloud Storage with Range support."""
    session = await service.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    audio_path = session.get("audio_file_path")
    if not audio_path:
        raise HTTPException(status_code=404, detail="No audio file found for this session")

    range_header = request.headers.get("Range")

    # If it's a GCS URI (e.g. gs://bucket-name/filename.wav)
    if audio_path.startswith("gs://"):
        parts = audio_path.replace("gs://", "").split("/", 1)
        if len(parts) != 2:
            raise HTTPException(status_code=500, detail="Invalid GCS URI in database.")

        bucket_name, blob_name = parts

        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        blob = bucket.blob(blob_name)

        blob.reload()  # Get metadata like size

        if not blob.exists():
            raise HTTPException(status_code=404, detail="Audio file not found in storage.")

        file_size = blob.size

        start = 0
        end = file_size - 1
        status_code = 200

        if range_header:
            start, end = parse_range_header(range_header, file_size)
            status_code = 206

        def iterfile():
            # Download file as a stream in chunks for the specific range
            with blob.open("rb") as f:
                f.seek(start)
                bytes_to_read = end - start + 1
                while bytes_to_read > 0:
                    chunk_size = min(8192, bytes_to_read)
                    chunk = f.read(chunk_size)
                    if not chunk:
                        break
                    yield chunk
                    bytes_to_read -= len(chunk)

        headers = {
            "Content-Disposition": f"inline; filename={blob_name}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(end - start + 1),
        }
        if status_code == 206:
            headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

        return StreamingResponse(
            iterfile(),
            media_type="audio/mpeg",
            status_code=status_code,
            headers=headers
        )

    # Fallback for old local files (mostly for local development before the migration)
    if not os.path.isfile(audio_path):
        raise HTTPException(status_code=404, detail="Audio file not found locally")

    file_size = os.path.getsize(audio_path)
    start = 0
    end = file_size - 1
    status_code = 200

    if range_header:
        start, end = parse_range_header(range_header, file_size)
        status_code = 206

    def iter_local():
        with open(audio_path, mode="rb") as f:
            f.seek(start)
            bytes_to_read = end - start + 1
            while bytes_to_read > 0:
                chunk_size = min(8192, bytes_to_read)
                chunk = f.read(chunk_size)
                if not chunk:
                    break
                yield chunk
                bytes_to_read -= len(chunk)

    headers = {
        "Content-Disposition": f"inline; filename={os.path.basename(audio_path)}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(end - start + 1),
    }
    if status_code == 206:
        headers["Content-Range"] = f"bytes {start}-{end}/{file_size}"

    return StreamingResponse(
        iter_local(),
        media_type="audio/mpeg",
        status_code=status_code,
        headers=headers
    )


def parse_range_header(range_header: str, file_size: int) -> tuple[int, int]:
    try:
        if not range_header.startswith("bytes="):
            return 0, file_size - 1

        ranges = range_header.replace("bytes=", "").split("-")
        start = int(ranges[0]) if ranges[0] else 0
        end = int(ranges[1]) if len(ranges) > 1 and ranges[1] else file_size - 1

        # Ensure within bounds
        start = max(0, min(start, file_size - 1))
        end = max(start, min(end, file_size - 1))

        return start, end
    except ValueError:
        return 0, file_size - 1
