from fastapi import Cookie, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import COOKIE_NAME
from .db import get_db
from .models import User
from .security import decode_jwt


def get_current_user(
    db: Session = Depends(get_db),
    session_token: str | None = Cookie(default=None, alias=COOKIE_NAME),
) -> User:
    payload = decode_jwt(session_token or "")
    if not payload:
        raise HTTPException(status_code=401, detail="Authentication required.")
    user = db.get(User, int(payload["sub"]))
    if not user or user.status != "active" or int(payload.get("sv", 0)) != user.session_version:
        raise HTTPException(status_code=401, detail="Authentication required.")
    return user


def require_role(role: str):
    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role != role:
            raise HTTPException(status_code=403, detail="You do not have access to this action.")
        return user
    return checker


def user_payload(user: User, expires_at_ms: int) -> dict:
    return {
        "userId": str(user.id),
        "fullName": user.full_name,
        "email": user.email,
        "role": user.role,
        "preferredLanguage": user.preferred_language,
        "expiresAt": expires_at_ms,
    }
