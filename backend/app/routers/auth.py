from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import COOKIE_NAME, COOKIE_SECURE
from ..db import get_db
from ..deps import get_current_user, user_payload
from ..errors import rate_limit
from ..firebase import verify_firebase_token
from ..models import User
from ..security import iso, issue_jwt, utcnow

router = APIRouter(prefix="/api/auth", tags=["auth"])


class FirebaseBody(BaseModel):
    idToken: str = Field(min_length=20, max_length=4096)
    role: str | None = None
    fullName: str | None = Field(default=None, max_length=80)
    rememberMe: bool = False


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


def _fail(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"ok": False, "code": code, "message": message})


@router.post("/firebase")
def firebase_session(body: FirebaseBody, request: Request, response: Response, db: Session = Depends(get_db)):
    rate_limit(request)
    claims = verify_firebase_token(body.idToken)
    uid = claims["sub"]
    email = str(claims.get("email", "")).strip().lower()
    if not email:
        return _fail(401, "NO_EMAIL", "This sign-in method did not share an email address.")
    verified = claims.get("email_verified") is True

    user = db.scalar(select(User).where(User.firebase_uid == uid))
    by_email = None if user else db.scalar(select(User).where(User.email == email))
    if by_email and verified:
        # Older account with the same, now proven, email: link it and end its old sessions.
        user = by_email
        user.firebase_uid = uid
        user.session_version += 1
        db.commit()

    if not user and not by_email:
        role = (body.role or "").strip().lower()
        if role not in {"teacher", "student"}:
            return _fail(409, "ROLE_REQUIRED", "No profile yet. Open Create account and choose Teacher or Student.")
        name = (body.fullName or claims.get("name") or email.split("@")[0]).strip()[:80]
        user = User(
            full_name=name,
            email=email,
            password_hash="",
            firebase_uid=uid,
            role=role,
            preferred_language="en" if role == "teacher" else "te",
            status="active",
            created_at=iso(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    if not verified:
        return _fail(403, "EMAIL_NOT_VERIFIED", "Verify your email first. Check your inbox and spam folder.")
    if user.status != "active":
        return _fail(403, "ACCOUNT_DISABLED", "This account is disabled.")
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
