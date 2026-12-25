import logging
import time
from collections import defaultdict, deque

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .cache import redis_store
from .config import APP_ENV

log = logging.getLogger("bhashasetu")
_buckets: dict[str, deque] = defaultdict(deque)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def rate_limit(request: Request, limit: int = 20, window: int = 60) -> None:
    key = f"{client_ip(request)}:{request.url.path}"
    if redis_store.enabled:
        allowed = redis_store.allow_rate(f"bhashasetu:rate:{key}", limit, window)
        if allowed is True:
            return
        if allowed is False:
            raise HTTPException(status_code=429, detail="Too many attempts. Wait a minute and try again.")
        if APP_ENV == "production":
            raise HTTPException(status_code=503, detail="Rate limiting is temporarily unavailable.")
    now = time.monotonic()
    bucket = _buckets[key]
    while bucket and now - bucket[0] > window:
        bucket.popleft()
    if len(bucket) >= limit:
        raise HTTPException(status_code=429, detail="Too many attempts. Wait a minute and try again.")
    bucket.append(now)


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(HTTPException)
    async def http_error(_request: Request, exc: HTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed."
        return JSONResponse(status_code=exc.status_code, content={"ok": False, "message": detail})

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        parts = []
        for item in exc.errors():
            loc = " ".join(str(bit) for bit in item.get("loc", []) if bit != "body")
            parts.append(f"{loc}: {item.get('msg')}".strip())
        return JSONResponse(status_code=422, content={"ok": False, "message": "; ".join(parts) or "Invalid request."})

    @app.exception_handler(Exception)
    async def unexpected(_request: Request, exc: Exception) -> JSONResponse:
        log.exception("Unhandled error: %s", exc.__class__.__name__)
        return JSONResponse(status_code=500, content={"ok": False, "message": "Something went wrong. Please try again."})
