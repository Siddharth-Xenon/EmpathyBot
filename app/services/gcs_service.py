"""Google Cloud Storage helpers for direct-to-GCS audio uploads.

The browser uploads audio straight to GCS with a short-lived V4 signed PUT
URL, which avoids the Cloud Run request-size limit for long recordings. The
backend only signs the URL and later verifies the uploaded object's metadata.

Functions here are blocking (the GCS client is synchronous); async callers
should run them with ``asyncio.to_thread``.
"""

from datetime import timedelta

import google.auth
from google.api_core.exceptions import NotFound
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.cloud import storage

from app.config import settings

# Content types the browser may upload directly to GCS. Mirrors the
# provider-agnostic audio formats the transcription pipeline accepts.
ALLOWED_AUDIO_CONTENT_TYPES: set[str] = {
    "audio/mpeg",
    "audio/mp4",
    "audio/wav",
    "audio/webm",
    "audio/ogg",
    "audio/x-m4a",
}


def _parse_gs_uri(gs_uri: str) -> tuple[str, str]:
    """Split ``gs://bucket/object/name`` into ``(bucket, object_name)``."""
    if not gs_uri.startswith("gs://"):
        raise ValueError(f"Invalid GCS URI: {gs_uri}")
    bucket_name, _, object_name = gs_uri[len("gs://"):].partition("/")
    if not bucket_name or not object_name:
        raise ValueError(f"Invalid GCS URI: {gs_uri}")
    return bucket_name, object_name


def generate_signed_put_url(
    gs_uri: str, content_type: str, expires_seconds: int, max_size_bytes: int
) -> str:
    """Return a V4 signed URL the browser can PUT the audio file to.

    ``max_size_bytes`` is the client's declared file size, which is signed
    into ``x-goog-content-length-range``. The browser PUT must send exactly
    ``0,<max_size_bytes>`` for that header or GCS rejects the upload.

    On Cloud Run the runtime service account has no downloadable private key,
    so signing is delegated to IAM ``signBlob``: passing ``credentials=`` and
    ``access_token=`` tells the client to sign remotely with the ambient
    access token instead of loading a local key file.
    """
    bucket_name, object_name = _parse_gs_uri(gs_uri)

    credentials, _ = google.auth.default()
    credentials.refresh(GoogleAuthRequest())
    signing_email = (
        settings.gcs_signing_service_account_email
        or getattr(credentials, "service_account_email", None)
    )

    storage_client = storage.Client()
    blob = storage_client.bucket(bucket_name).blob(object_name)
    return blob.generate_signed_url(
        version="v4",
        expiration=timedelta(seconds=expires_seconds),
        method="PUT",
        content_type=content_type,
        # GCS enforces the declared size on signed uploads: the browser PUT
        # must send this exact header value.
        headers={
            "x-goog-content-length-range": f"0,{max_size_bytes}"
        },
        credentials=credentials,
        service_account_email=signing_email,
        access_token=credentials.token,
    )


def get_object_metadata(gs_uri: str) -> dict | None:
    """Return ``{"size", "content_type"}`` for the object, or ``None`` if absent."""
    bucket_name, object_name = _parse_gs_uri(gs_uri)
    storage_client = storage.Client()
    blob = storage_client.bucket(bucket_name).blob(object_name)
    try:
        blob.reload()
    except NotFound:
        return None
    if blob.size is None:
        return None
    return {"size": blob.size, "content_type": blob.content_type}
