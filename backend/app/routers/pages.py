from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text

from ..config import APP_ENV, SARVAM_API_KEY
from ..cache import redis_store
from ..db import engine

router = APIRouter()
ROOT = Path(__file__).resolve().parents[3]


@router.get("/health")
async def health() -> dict[str, str]:
    redis_ok = await redis_store.ping() if redis_store.enabled else False
    return {
        "status": "ok",
        "sarvam_configured": str(bool(SARVAM_API_KEY)).lower(),
        "redis_configured": str(redis_store.enabled).lower(),
        "redis_reachable": str(redis_ok).lower(),
    }


@router.get("/ready")
async def readiness() -> JSONResponse:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        redis_ok = await redis_store.ping() if redis_store.enabled else APP_ENV != "production"
    except Exception:
        redis_ok = False
    ready = bool(redis_ok or APP_ENV != "production")
    return JSONResponse(
        status_code=200 if ready else 503,
        content={"status": "ready" if ready else "not_ready", "redis_reachable": redis_ok},
    )


@router.get("/")
async def website() -> FileResponse:
    return FileResponse(ROOT / "static" / "index.html")
