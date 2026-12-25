import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select

from .config import APP_ENV, FRONTEND_ORIGINS, MAX_REQUEST_BYTES, validate_settings
from .cache import redis_store
from .db import SessionLocal, engine
from .errors import register_error_handlers
from .migrate import apply_migrations
from .models import LectureSession
from .routers.auth import router as auth_router
from .routers.classes import router as classes_router
from .routers.lectures import router as lectures_router
from .routers.pages import router as pages_router
from .routers.student import router as student_router
from .routers.teacher import router as teacher_router
from .security import iso
from .services.hub import hub

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("bhashasetu")


def init_database() -> None:
    validate_settings()
    apply_migrations(engine)
    db = SessionLocal()
    try:
        stale = db.scalars(select(LectureSession).where(LectureSession.status == "live")).all()
        for session in stale:
            session.status = "ended"
            session.ended_at = iso()
        if stale:
            db.commit()
            log.info("Closed %s lecture session(s) left open by a previous process.", len(stale))
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_database()
    await redis_store.start()
    await hub.start()
    try:
        yield
    finally:
        await hub.stop()
        await redis_store.close()


def create_app() -> FastAPI:
    application = FastAPI(title="Bhasha-Setu AI", lifespan=lifespan)

    @application.middleware("http")
    async def production_middleware(request: Request, call_next):
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BYTES:
                    return JSONResponse(status_code=413, content={"ok": False, "message": "Request body is too large."})
            except ValueError:
                return JSONResponse(status_code=400, content={"ok": False, "message": "Invalid Content-Length header."})
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
        if APP_ENV == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    application.add_middleware(
        CORSMiddleware,
        allow_origins=FRONTEND_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_error_handlers(application)
    application.mount("/static", StaticFiles(directory="static"), name="static")
    application.include_router(pages_router)
    application.include_router(auth_router)
    application.include_router(classes_router)
    application.include_router(lectures_router)
    application.include_router(teacher_router)
    application.include_router(student_router)
    return application


app = create_app()
