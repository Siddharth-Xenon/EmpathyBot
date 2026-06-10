from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    gemini_api_key: str = ""
    default_model: str = "gemini-3-flash-preview"
    sarvam_api_key: str = ""
    transcription_provider: str = "sarvam"
    mongo_db_conn_str: str = ""
    mem0_api_key: str = ""
    mem0_enabled: bool = False
    vertex_ai_enabled: bool = False
    google_cloud_project: str = ""
    gcp_region: str = "asia-south1"

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )


settings = Settings()
