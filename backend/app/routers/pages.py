from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse

from ..config import SARVAM_API_KEY

router = APIRouter()
ROOT = Path(__file__).resolve().parents[3]


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "sarvam_configured": str(bool(SARVAM_API_KEY)).lower()}


@router.get("/")
async def website() -> FileResponse:
    return FileResponse(ROOT / "static" / "index.html")
