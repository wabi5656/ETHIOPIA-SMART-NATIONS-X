import os
import secrets
from functools import lru_cache


def _env_bool(name: str, default: bool = True) -> bool:
    raw = os.getenv(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


_EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(32)
_EPHEMERAL_REFRESH_SECRET = secrets.token_urlsafe(32)


_STRICT_PROD_SECRETS = _env_bool("STRICT_PRODUCTION_SECRETS", False)
_RAW_JWT_SECRET = (os.getenv("JWT_SECRET") or "").strip()
_RAW_REFRESH_SECRET = (os.getenv("REFRESH_SECRET") or "").strip()
if _STRICT_PROD_SECRETS and (not _RAW_JWT_SECRET or not _RAW_REFRESH_SECRET):
    missing = [k for k, v in (("JWT_SECRET", _RAW_JWT_SECRET), ("REFRESH_SECRET", _RAW_REFRESH_SECRET)) if not v]
    raise RuntimeError(f"PRODUCTION_SECRET_ERROR: Missing required secret(s): {', '.join(missing)}")


class Settings:
    APP_NAME: str = "ETHIOPIA SMART NATIONS X Unified API"
    APP_VERSION: str = "1.1.0"
    APP_ENV: str = os.getenv("APP_ENV", os.getenv("NODE_ENV", "development"))
    FOUNDER_NAME: str = "Barsiisaa Mitiku Mamo Nagari"
    TAGLINE: str = "ONE NATIONAL ID – ONE EDUCATION PASSPORT – ONE COMMUNICATION SYSTEM"
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "sqlite:///./esnx_backend.db",
    )
    JWT_SECRET: str = _RAW_JWT_SECRET or _EPHEMERAL_JWT_SECRET
    REFRESH_SECRET: str = _RAW_REFRESH_SECRET or _EPHEMERAL_REFRESH_SECRET
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    REFRESH_TOKEN_EXPIRE_DAYS: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "14"))
    FAYDA_API_URL: str = os.getenv("FAYDA_API_URL", "")
    FAYDA_CLIENT_ID: str = os.getenv("FAYDA_CLIENT_ID", "")
    ENABLE_AUDIT_LOG: bool = _env_bool("ENABLE_AUDIT_LOG", True)
    ENABLE_AUTOMATIC_BACKUP: bool = _env_bool("ENABLE_AUTOMATIC_BACKUP", True)
    ENABLE_STUDENT_PROTECTION: bool = _env_bool("ENABLE_STUDENT_PROTECTION", True)
    ENABLE_SOFT_DELETE: bool = _env_bool("ENABLE_SOFT_DELETE", True)
    REQUIRE_ADMIN_APPROVAL: bool = _env_bool("REQUIRE_ADMIN_APPROVAL", True)
    REQUIRE_MFA_FOR_DELETION: bool = _env_bool("REQUIRE_MFA_FOR_DELETION", True)
    # Owner identity allowlist & one-time bootstrap token (never store passwords here)
    ESNX_OWNER_USERNAME: str = (os.getenv("ESNX_OWNER_USERNAME") or "").strip().lower()
    ESNX_OWNER_EMAIL: str = (os.getenv("ESNX_OWNER_EMAIL") or "").strip().lower()
    ESNX_OWNER_MFA_REQUIRED: bool = _env_bool("ESNX_OWNER_MFA_REQUIRED", True)
    ESNX_OWNER_SETUP_TOKEN: str = (os.getenv("ESNX_OWNER_SETUP_TOKEN") or "").strip()
    # Staged login lockout policy (3 -> 20m, 2 -> 1h, 2 -> 24h, 3 -> block non-owner)
    LOGIN_LOCKOUT_ENABLED: bool = _env_bool("LOGIN_LOCKOUT_ENABLED", True)
    LOGIN_LOCKOUT_1_MAX_FAILURES: int = int(os.getenv("LOGIN_LOCKOUT_1_MAX_FAILURES", "3"))
    LOGIN_LOCKOUT_1_MINUTES: int = int(os.getenv("LOGIN_LOCKOUT_1_MINUTES", "20"))
    LOGIN_LOCKOUT_2_MAX_FAILURES: int = int(os.getenv("LOGIN_LOCKOUT_2_MAX_FAILURES", "2"))
    LOGIN_LOCKOUT_2_MINUTES: int = int(os.getenv("LOGIN_LOCKOUT_2_MINUTES", "60"))
    LOGIN_LOCKOUT_3_MAX_FAILURES: int = int(os.getenv("LOGIN_LOCKOUT_3_MAX_FAILURES", "2"))
    LOGIN_LOCKOUT_3_MINUTES: int = int(os.getenv("LOGIN_LOCKOUT_3_MINUTES", "1440"))
    LOGIN_LOCKOUT_FINAL_FAILURES: int = int(os.getenv("LOGIN_LOCKOUT_FINAL_FAILURES", "3"))
    LOGIN_IP_RATE_LIMIT_PER_MINUTE: int = int(os.getenv("LOGIN_IP_RATE_LIMIT_PER_MINUTE", "10"))
    PASSWORD_RESET_EXPIRE_MINUTES: int = int(os.getenv("PASSWORD_RESET_EXPIRE_MINUTES", "15"))
    LOGIN_ALERTS_ENABLED: bool = _env_bool("LOGIN_ALERTS_ENABLED", True)
    SECURITY_ALERT_EMAIL: str = (os.getenv("SECURITY_ALERT_EMAIL") or "").strip()
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
        if origin.strip()
    ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
