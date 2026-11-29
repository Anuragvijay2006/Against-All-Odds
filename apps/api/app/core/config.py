import os
from functools import lru_cache
from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_API_ROOT = Path(__file__).resolve().parents[2]
_ENV_PATH = _API_ROOT / ".env"


class Settings(BaseSettings):
    """Application configuration loaded from environment or .env."""

    app_name: str = "Civic Voice Intelligence (CVI) API"
    app_version: str = "0.1.0"
    environment: str = "development"
    use_mock_ai: bool = True

    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.1-flash-lite-preview"
    openai_api_key: str = ""
    sarvam_api_key: str = ""
    mappls_api_key: str = ""
    openweather_api_key: str = ""
    exotel_api_key: str = ""
    exotel_api_token: str = ""

    database_url: str = "sqlite:///./cvi_dev.db"
    jwt_secret: str = "cvi-dev-secret-change-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440

    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @model_validator(mode="after")
    def _configure_runtime_defaults(self) -> "Settings":
        # Vercel serverless functions mount /var/task read-only; keep ephemeral SQLite in /tmp
        if os.getenv("VERCEL") and self.database_url == "sqlite:///./cvi_dev.db":
            self.database_url = "sqlite:////tmp/cvi_dev.db"
        elif self.database_url.startswith("postgres://"):
            self.database_url = self.database_url.replace("postgres://", "postgresql://", 1)
        return self

    model_config = SettingsConfigDict(
        env_file=str(_ENV_PATH) if _ENV_PATH.exists() else ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
