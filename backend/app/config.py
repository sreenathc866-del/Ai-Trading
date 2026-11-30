from pathlib import Path
from typing import List, Union
from pydantic import AnyHttpUrl, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(BASE_DIR / ".env", ".env", "backend/.env"),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )

    PROJECT_NAME: str = "AI Intelligent Trading Platform"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    HOST: str = "0.0.0.0"
    PORT: int = 8000

    ALLOWED_ORIGINS: Union[str, List[str]] = "http://localhost:5173,http://localhost:3000"

    @field_validator("ALLOWED_ORIGINS", mode="after")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str) and not v.startswith("["):
            return [i.strip() for i in v.split(",") if i.strip()]
        elif isinstance(v, list):
            return v
        return ["http://localhost:5173", "http://localhost:3000"]

    # Firebase
    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_PROJECT_ID: str = "ai-trading-a53eb"

    # AI
    AI_PROVIDER: str = "gemini"
    GEMINI_API_KEY: str = ""
    OPENAI_API_KEY: str = ""

    # Security
    ENCRYPTION_KEY: str = ""
    TERMINAL_PIN: str = "132003"
    JWT_SECRET: str = "ai-trading-terminal-secret-key-132003-secure"

    # Angel One (Supports both ANGEL_* and ANGEL_ONE_* environment variable naming)
    ANGEL_API_KEY: str = ""
    ANGEL_CLIENT_CODE: str = ""
    ANGEL_PASSWORD: str = ""
    ANGEL_TOTP_SECRET: str = ""

    ANGEL_ONE_API_KEY: str = ""
    ANGEL_ONE_CLIENT_CODE: str = ""
    ANGEL_ONE_PASSWORD: str = ""
    ANGEL_ONE_TOTP_KEY: str = ""

    def get_angel_api_key(self) -> str:
        return self.ANGEL_API_KEY or self.ANGEL_ONE_API_KEY or ""

    def get_angel_client_code(self) -> str:
        return self.ANGEL_CLIENT_CODE or self.ANGEL_ONE_CLIENT_CODE or ""

    def get_angel_password(self) -> str:
        return self.ANGEL_PASSWORD or self.ANGEL_ONE_PASSWORD or ""

    def get_angel_totp_secret(self) -> str:
        return self.ANGEL_TOTP_SECRET or self.ANGEL_ONE_TOTP_KEY or ""

settings = Settings()
