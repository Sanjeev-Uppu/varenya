
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"

    database_url: str = "sqlite+aiosqlite:///./varenya.db"

    # Supabase
    supabase_url: str = ""
    supabase_jwks_url: str = ""
    supabase_jwt_secret: str = ""
    supabase_service_role_key: str = ""

    # Application security
    secret_key: str = "change-me"

    # CORS
    cors_origins: str = "http://localhost:5173"

    # Redis
    redis_url: str = ""

    # Admin configuration
    admin_email: str = ""
    super_admin_email: str = ""

    # Bunny Stream
    bunny_stream_api_key: str = ""
    bunny_stream_library_id: str = "833450"
    bunny_stream_token_auth_key: str = ""
    bunny_stream_token_expiry_seconds: int = 300

    # Bunny Storage
    bunny_storage_zone: str = ""
    bunny_storage_secret_key: str = ""
    bunny_storage_endpoint: str = "https://de-s3.storage.bunnycdn.com"
    bunny_storage_region: str = "de"
    bunny_storage_pull_zone_url: str = ""

    # Contact form email
    contact_mail_id: str = ""

    # SMTP configuration
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""

    # Razorpay
    razorpay_key_id: str = ""
    razorpay_key_secret: str = ""
    razorpay_webhook_secret: str = ""

    @property
    def cors_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]

    @property
    def is_prod(self) -> bool:
        return self.app_env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
