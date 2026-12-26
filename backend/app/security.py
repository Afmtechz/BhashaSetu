import secrets
from datetime import datetime, timedelta, timezone

import jwt

from .config import jwt_secret


def issue_jwt(user_id: int, role: str, remember: bool, session_version: int = 0) -> tuple[str, datetime]:
    now = datetime.now(timezone.utc)
    expires = now + (timedelta(days=7) if remember else timedelta(hours=12))
    payload = {"sub": str(user_id), "role": role, "sv": session_version, "exp": expires}
    return jwt.encode(payload, jwt_secret(), algorithm="HS256"), expires


def decode_jwt(token: str) -> dict | None:
    try:
        return jwt.decode(token, jwt_secret(), algorithms=["HS256"])
    except jwt.PyJWTError:
        return None


def class_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(moment: datetime | None = None) -> str:
    return (moment or utcnow()).isoformat()
