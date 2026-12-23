import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select

from .config import FRONTEND_ORIGINS, validate_settings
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
    yield


def create_app() -> FastAPI:
    application = FastAPI(title="Bhasha-Setu AI", lifespan=lifespan)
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
