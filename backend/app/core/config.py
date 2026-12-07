"""Application settings, loaded from environment variables (prefix ENLIST_) and an optional
.env file. Everything is validated at startup, so a bad value fails fast."""

import json
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, PostgresDsn, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# Only for local development and tests. Startup refuses it in staging/production.
DEV_JWT_SECRET = "dev-only-insecure-jwt-secret-change-me-0123456789"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="ENLIST_", env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    app_name: str = "Enlist AI"
    environment: Literal["local", "test", "staging", "production"] = "local"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    log_json: bool = True

    database_url: PostgresDsn = Field(
        default="postgresql+asyncpg://enlist:enlist@localhost:5432/enlist"
    )
    db_pool_size: int = Field(default=5, ge=1, le=50)
    db_max_overflow: int = Field(default=10, ge=0, le=100)
    db_health_timeout_seconds: float = Field(default=2.0, gt=0, le=30)
    redis_url: str = "redis://localhost:6379/0"

    cors_origins: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["http://localhost:3000"]
    )
    api_prefix: str = "/api/v1"

    # --- Authentication ---
    jwt_secret: SecretStr = SecretStr(DEV_JWT_SECRET)
    jwt_algorithm: Literal["HS256"] = "HS256"
    jwt_issuer: str = "enlist-ai"
    access_token_minutes: int = Field(default=15, ge=1, le=120)
    refresh_token_days: int = Field(default=7, ge=1, le=90)
    refresh_cookie_name: str = "enlist_refresh"
    cookie_secure: bool = False
    allow_public_signup: bool = True

    # --- Rate limits (Redis) ---
    rate_limit_enabled: bool = True
    login_rate_limit_per_ip: int = Field(default=20, ge=1)  # per 5 minutes
    login_rate_limit_per_account: int = Field(default=5, ge=1)  # failures per 15 minutes
    register_rate_limit_per_ip: int = Field(default=5, ge=1)  # per hour
    upload_rate_limit_per_user: int = Field(default=30, ge=1)  # per hour

    # --- Resumes ---
    storage_dir: str = "./data/uploads"
    resume_max_bytes: int = Field(default=5 * 1024 * 1024, ge=1024, le=50 * 1024 * 1024)

    @model_validator(mode="after")
    def check_production_security(self) -> "Settings":
        if self.environment in ("staging", "production"):
            secret = self.jwt_secret.get_secret_value()
            if secret == DEV_JWT_SECRET or len(secret) < 32:
                raise ValueError(
                    "Set ENLIST_JWT_SECRET to a random value of at least 32 characters"
                )
            if not self.cookie_secure:
                raise ValueError("ENLIST_COOKIE_SECURE must be true in staging/production")
            if self.database_url.hosts()[0].get("password") in (None, "", "enlist"):
                raise ValueError("Set a real database password in ENLIST_DATABASE_URL")
        return self

    @field_validator("database_url")
    @classmethod
    def require_async_driver(cls, value: PostgresDsn) -> PostgresDsn:
        if value.scheme != "postgresql+asyncpg":
            raise ValueError("database_url must use the 'postgresql+asyncpg' driver")
        return value

    @field_validator("cors_origins", mode="before")
    @classmethod
    def split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            if value.strip().startswith("["):
                return json.loads(value)
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @property
    def is_production(self) -> bool:
        return self.environment == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
