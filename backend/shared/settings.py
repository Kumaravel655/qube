from functools import lru_cache
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def _with_db_index(url: str, index: int) -> str:
    head, sep, _tail = url.rpartition("/")
    if not sep:
        return url
    return f"{head}/{index}"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    DATABASE_URL: str = Field(default="postgresql://qube:qube@postgres:5432/qube")
    REDIS_URL: str = Field(default="redis://redis:6379/0")

    MINIO_ENDPOINT: str = Field(default="minio:9000")
    MINIO_ACCESS_KEY: str = Field(default="minioadmin")
    MINIO_SECRET_KEY: str = Field(default="minioadmin")
    MINIO_BUCKET: str = Field(default="qube-artifacts")
    MINIO_SECURE: bool = Field(default=False)

    REPO_ROOT: str = Field(default="/repos")

    JWT_SECRET: str = Field(default="change-me")
    ENCRYPTION_KEY: str = Field(default="change-me-in-production-32-chars")

    GITHUB_TOKEN: str = Field(default="")
    GITHUB_WEBHOOK_SECRET: str = Field(default="")
    QUBE_BASE_URL: str = Field(default="http://localhost")

    API_CORS_ORIGINS: str = Field(default="http://localhost:3000,http://localhost")

    @property
    def async_database_url(self) -> str:
        if self.DATABASE_URL.startswith("postgresql+asyncpg://"):
            return self.DATABASE_URL
        if self.DATABASE_URL.startswith("postgresql://"):
            return self.DATABASE_URL.replace("postgresql://", "postgresql+asyncpg://", 1)
        return self.DATABASE_URL

    @property
    def redis_events_url(self) -> str:
        return _with_db_index(self.REDIS_URL, 1)

    @property
    def redis_cache_url(self) -> str:
        return _with_db_index(self.REDIS_URL, 2)

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.API_CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
