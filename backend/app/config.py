import logging
import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

log = logging.getLogger("bhashasetu")

ROOT = Path(__file__).resolve().parents[2]
VERCEL_ENV = os.getenv("VERCEL_ENV", "").strip().lower()
APP_ENV = (
    "production"
    if VERCEL_ENV in {"production", "preview"}
    else os.getenv("APP_ENV", "development").strip().lower()
)
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL.removeprefix("postgres://")
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL.removeprefix("postgresql://")
if not DATABASE_URL and APP_ENV in {"development", "test"}:
    DATABASE_URL = f"sqlite:///{(ROOT / 'data' / 'bhashasetu.sqlite').as_posix()}"
REDIS_URL = os.getenv("REDIS_URL", "").strip()
JWT_SECRET = os.getenv("JWT_SECRET", "")
COOKIE_NAME = "bhashasetu_session"
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").strip().lower() in {"1", "true", "yes"}
FRONTEND_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://127.0.0.1:8000,http://localhost:8000",
    ).split(",")
    if origin.strip()
]

SARVAM_API_KEY = os.getenv("SARVAM_API_KEY", "").strip()
SARVAM_TTS_SPEAKER = os.getenv("SARVAM_TTS_SPEAKER", "shubh").strip() or "shubh"
SARVAM_WS_URL = os.getenv("SARVAM_WS_URL", "wss://api.sarvam.ai/speech-to-text-realtime/ws")
SARVAM_API_URL = os.getenv("SARVAM_API_URL", "https://api.sarvam.ai").rstrip("/")
SMTP_HOST = os.getenv("SMTP_HOST", "").strip()
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USERNAME = os.getenv("SMTP_USERNAME", "").strip()
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USERNAME).strip()
PASSWORD_RESET_URL = os.getenv("PASSWORD_RESET_URL", "").strip()
MAX_REQUEST_BYTES = int(os.getenv("MAX_REQUEST_BYTES", "1048576"))

LANGUAGE_CODES = {
    "en": "en-IN",
    "hi": "hi-IN",
    "te": "te-IN",
    "ta": "ta-IN",
    "bn": "bn-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "mr": "mr-IN",
    "gu": "gu-IN",
    "pa": "pa-IN",
}
LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi",
    "te": "Telugu",
    "ta": "Tamil",
    "bn": "Bengali",
    "kn": "Kannada",
    "ml": "Malayalam",
    "mr": "Marathi",
    "gu": "Gujarati",
    "pa": "Punjabi",
}


def bcp47(code: str) -> str:
    value = (code or "").strip()
    if value in LANGUAGE_CODES:
        return LANGUAGE_CODES[value]
    if value in LANGUAGE_CODES.values() or value == "auto":
        return value
    return "en-IN"


def short_code(language: str) -> str:
    value = (language or "").strip()
    for code, full in LANGUAGE_CODES.items():
        if value == code or value == full:
            return code
    return "en"


def validate_settings() -> None:
    if APP_ENV not in {"development", "test", "production"}:
        raise RuntimeError("APP_ENV must be development, test, or production.")
    if not FRONTEND_ORIGINS:
        raise RuntimeError("FRONTEND_ORIGINS must contain at least one origin.")
    if APP_ENV == "production":
        if not JWT_SECRET or len(JWT_SECRET) < 32:
            raise RuntimeError("JWT_SECRET must be set to a random string of at least 32 characters in production.")
        if not DATABASE_URL:
            raise RuntimeError("DATABASE_URL must be configured in production with a persistent PostgreSQL connection string.")
        if not DATABASE_URL.startswith("postgresql+psycopg://"):
            raise RuntimeError("Production DATABASE_URL must use PostgreSQL via the psycopg driver.")
        if not REDIS_URL:
            raise RuntimeError("REDIS_URL must be set in production.")
        if any(origin == "*" for origin in FRONTEND_ORIGINS):
            raise RuntimeError("FRONTEND_ORIGINS cannot contain '*' in production.")
        if not COOKIE_SECURE:
            raise RuntimeError("COOKIE_SECURE must be true in production.")
        if not SARVAM_API_KEY:
            raise RuntimeError("SARVAM_API_KEY must be set in production.")
        if not all((SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM, PASSWORD_RESET_URL)):
            raise RuntimeError("SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM, and PASSWORD_RESET_URL are required in production.")
    elif not JWT_SECRET:
        log.warning("JWT_SECRET is empty. Using a development-only secret. Set JWT_SECRET before any shared deployment.")


def jwt_secret() -> str:
    if JWT_SECRET:
        return JWT_SECRET
    return "bhashasetu-dev-secret-change-before-deploy"
