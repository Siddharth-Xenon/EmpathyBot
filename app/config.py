from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    gemini_api_key: str = ""
    default_model: str = "gemini-3-flash-preview"
    sarvam_api_key: str = ""
    transcription_provider: str = "sarvam"
    mongo_db_conn_str: str = ""
    mongo_db_name: str = "empathy"
    mem0_api_key: str = ""
    mem0_enabled: bool = False
    vertex_ai_enabled: bool = False
    google_cloud_project: str = ""
    gcp_region: str = "asia-south1"

    # ── Authentication ────────────────────────────────────────────
    # Secret used to sign JWT access tokens. MUST be set in production;
    # if blank, app.security generates an ephemeral per-process secret.
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24  # 24 hours
    # When False, the /auth/register endpoint is disabled (e.g. after the
    # initial set of therapists has been onboarded).
    registration_enabled: bool = True

    # ── Transcription jobs ────────────────────────────────────────
    transcription_poll_interval_seconds: int = 60
    transcription_max_poll_attempts: int = 30
    transcription_submit_max_attempts: int = 3
    transcription_submit_lease_seconds: int = 900
    transcription_reaper_grace_seconds: int = 600
    transcription_reaper_batch_size: int = 20

    # ── Cloud Tasks ───────────────────────────────────────────────
    cloud_tasks_enabled: bool = False
    cloud_tasks_project: str = ""
    cloud_tasks_location: str = "asia-south1"
    cloud_tasks_queue: str = "transcription-jobs"
    cloud_tasks_worker_url: str = ""
    cloud_tasks_service_account_email: str = ""
    cloud_tasks_audience: str = ""

    # ── Direct-to-GCS uploads ─────────────────────────────────────
    audio_direct_upload_enabled: bool = False
    audio_upload_url_ttl_seconds: int = 900
    max_audio_upload_bytes: int = 209_715_200
    gcs_bucket_name: str = "empathy-audio-uploads-project-8ce44e60-1ef1-431b-b4f"
    gcs_signing_service_account_email: str = ""

    # ── CORS ──────────────────────────────────────────────────────
    # Comma-separated list of allowed browser origins. Defaults to the
    # local Next.js dev server. In production set this to the deployed
    # frontend origin(s), e.g. "https://app.example.com".
    cors_allow_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse the comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_allow_origins.split(",") if origin.strip()]


settings = Settings()
