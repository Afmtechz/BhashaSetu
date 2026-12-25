from datetime import timedelta
import smtplib

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import COOKIE_NAME, COOKIE_SECURE
from ..db import get_db
from ..deps import get_current_user, user_payload
from ..errors import rate_limit
from ..models import PasswordReset, User
from ..security import hash_password, hash_token, iso, issue_jwt, new_token, utcnow, verify_password
from ..services.mail import send_password_reset_email

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _email(value: str) -> str:
    cleaned = value.strip().lower()
    if "@" not in cleaned or "." not in cleaned.split("@")[-1] or len(cleaned) > 254:
        raise ValueError("Enter a valid email address.")
    return cleaned


def _password(value: str) -> str:
    if len(value) < 12:
        raise ValueError("Use a password with at least 12 characters.")
    if not any(character.isalpha() for character in value) or not any(character.isdigit() for character in value):
        raise ValueError("Password must contain at least one letter and one number.")
    return value


class RegisterBody(BaseModel):
    fullName: str = Field(min_length=2, max_length=80)
    email: str
    password: str = Field(min_length=12, max_length=128)
    role: str

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _email(value)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _password(value)


class LoginBody(BaseModel):
    email: str
    password: str = Field(min_length=1, max_length=128)
    rememberMe: bool = False

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _email(value)


class ForgotBody(BaseModel):
    email: str

    @field_validator("email")
    @classmethod
    def check_email(cls, value: str) -> str:
        return _email(value)


class ResetBody(BaseModel):
    token: str = Field(min_length=32, max_length=256)
    password: str = Field(min_length=12, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password(cls, value: str) -> str:
        return _password(value)


class ProfileBody(BaseModel):
    fullName: str | None = Field(default=None, min_length=2, max_length=80)
    preferredLanguage: str | None = None
    aiSummaryEnabled: bool | None = None
    allowSpeakRequests: bool | None = None
    showOriginal: bool | None = None


def _set_cookie(response: Response, user: User, remember: bool) -> dict:
    token, expires = issue_jwt(user.id, user.role, remember, user.session_version)
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="lax",
        max_age=int((expires - utcnow()).total_seconds()),
        expires=expires,
        path="/",
    )
    return {"ok": True, "user": user_payload(user, int(expires.timestamp() * 1000))}


@router.post("/register")
def register(body: RegisterBody, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    rate_limit(request)
    role = body.role.strip().lower()
    if role not in {"teacher", "student"}:
        raise HTTPException(status_code=422, detail="Choose a teacher or student role.")
    email = body.email
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with that email already exists.")
    user = User(
        full_name=body.fullName.strip(),
        email=email,
        password_hash=hash_password(body.password),
        role=role,
        preferred_language="en" if role == "teacher" else "te",
        status="active",
        created_at=iso(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _set_cookie(response, user, False)


@router.post("/login")
def login(body: LoginBody, request: Request, response: Response, db: Session = Depends(get_db)) -> dict:
    rate_limit(request)
    user = db.scalar(select(User).where(User.email == body.email))
    if not user or user.status != "active" or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return _set_cookie(response, user, body.rememberMe)


@router.post("/logout")
def logout(response: Response) -> dict:
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)) -> dict:
    return {
        "ok": True,
        "user": user_payload(user, int((utcnow() + timedelta(hours=12)).timestamp() * 1000)),
        "preferences": {
            "preferredLanguage": user.preferred_language,
            "aiSummaryEnabled": bool(user.ai_summary_enabled),
            "allowSpeakRequests": bool(user.allow_speak_requests),
            "showOriginal": bool(user.show_original),
        },
    }


@router.patch("/me")
def update_me(body: ProfileBody, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    from ..config import LANGUAGE_CODES
    if body.fullName is not None:
        user.full_name = body.fullName.strip()
    if body.preferredLanguage is not None:
        if body.preferredLanguage not in LANGUAGE_CODES:
            raise HTTPException(status_code=422, detail="Choose a supported language.")
        user.preferred_language = body.preferredLanguage
    if body.aiSummaryEnabled is not None:
        user.ai_summary_enabled = int(body.aiSummaryEnabled)
    if body.allowSpeakRequests is not None:
        user.allow_speak_requests = int(body.allowSpeakRequests)
    if body.showOriginal is not None:
        user.show_original = int(body.showOriginal)
    db.commit()
    return me(user)


@router.post("/forgot-password")
def forgot_password(body: ForgotBody, request: Request, db: Session = Depends(get_db)) -> dict:
    rate_limit(request, limit=8)
    message = "If that email is registered, a password reset was recorded."
    user = db.scalar(select(User).where(User.email == body.email, User.status == "active"))
    payload = {"ok": True, "emailDelivery": False, "message": message}
    if not user:
        return payload
    token = new_token()
    db.add(PasswordReset(
        user_id=user.id,
        token_hash=hash_token(token),
        expires_at=iso(utcnow() + timedelta(hours=1)),
    ))
    db.commit()
    try:
        payload["emailDelivery"] = send_password_reset_email(user.email, token)
    except (OSError, smtplib.SMTPException) as error:
        import logging
        logging.getLogger("bhashasetu.auth").error("Password reset email delivery failed: %s", error.__class__.__name__)
    return payload


@router.post("/reset-password")
def reset_password(body: ResetBody, request: Request, db: Session = Depends(get_db)) -> dict:
    rate_limit(request, limit=8)
    record = db.scalar(select(PasswordReset).where(PasswordReset.token_hash == hash_token(body.token)))
    if not record or record.used_at or record.expires_at < iso():
        raise HTTPException(status_code=400, detail="That reset token is invalid or expired.")
    user = db.get(User, record.user_id)
    if not user:
        raise HTTPException(status_code=400, detail="That reset token is invalid or expired.")
    user.password_hash = hash_password(body.password)
    user.session_version += 1
    record.used_at = iso()
    db.commit()
    return {"ok": True, "message": "Password updated. Sign in with the new password."}
