"""Redis-backed cache and pub/sub services.

Redis is intentionally optional for local SQLite development. Production
settings require it, while the service remains a no-op when REDIS_URL is
unset so existing local workflows keep working.
"""

import json
import logging
from collections.abc import AsyncIterator
from typing import Any

from .config import APP_ENV, REDIS_URL

log = logging.getLogger("bhashasetu.cache")

try:
    from redis.asyncio import Redis
    from redis import Redis as SyncRedis
except ImportError:  # pragma: no cover - dependency is present in deployments
    Redis = Any  # type: ignore[misc,assignment]
    SyncRedis = Any  # type: ignore[misc,assignment]


class RedisStore:
    def __init__(self, url: str = REDIS_URL) -> None:
        self.url = url
        self.client: Any | None = None
        self.sync_client: Any | None = None
        self.unavailable = False

    @property
    def enabled(self) -> bool:
        return bool(self.url)

    async def start(self) -> None:
        if not self.enabled:
            return
        if self.unavailable and APP_ENV != "production":
            return
        if Redis is Any:
            raise RuntimeError("REDIS_URL is set but the redis package is not installed.")
        self.client = Redis.from_url(self.url, decode_responses=True)
        self.sync_client = SyncRedis.from_url(self.url, decode_responses=True)
        try:
            await self.client.ping()
        except Exception as error:
            await self.client.aclose()
            self.client = None
            self.sync_client.close()
            self.sync_client = None
            self.unavailable = True
            if APP_ENV == "production":
                raise RuntimeError("Redis is configured but unreachable in production.") from error
            log.warning("Redis is configured but unavailable; continuing without Redis in %s.", APP_ENV)

    async def close(self) -> None:
        if self.client is not None:
            await self.client.aclose()
            self.client = None
        if self.sync_client is not None:
            self.sync_client.close()
            self.sync_client = None
        self.unavailable = False

    def allow_rate(self, key: str, limit: int, window_seconds: int) -> bool | None:
        """Atomically consume a Redis rate-limit slot; None means unavailable."""
        if self.sync_client is None:
            return None
        try:
            bucket = self.sync_client.incr(key)
            if bucket == 1:
                self.sync_client.expire(key, window_seconds)
            return bucket <= limit
        except Exception as error:  # pragma: no cover - external Redis failure
            log.error("Redis rate limiter unavailable: %s", error)
            return None

    async def ping(self) -> bool:
        if not self.enabled:
            return False
        if self.client is None:
            await self.start()
        if self.client is None:
            return False
        try:
            return bool(await self.client.ping())
        except Exception as error:  # pragma: no cover - depends on external Redis
            log.warning("Redis health check failed: %s", error)
            return False

    async def set_json(self, key: str, value: dict[str, Any], ttl_seconds: int = 3600) -> None:
        if self.client is not None:
            await self.client.set(key, json.dumps(value), ex=ttl_seconds)

    async def get_json(self, key: str) -> dict[str, Any] | None:
        if self.client is None:
            return None
        value = await self.client.get(key)
        return json.loads(value) if value else None

    async def delete(self, key: str) -> None:
        if self.client is not None:
            await self.client.delete(key)

    async def publish_json(self, channel: str, value: dict[str, Any]) -> None:
        if self.client is not None:
            await self.client.publish(channel, json.dumps(value))

    async def messages(self, channel: str) -> AsyncIterator[dict[str, Any]]:
        if self.client is None:
            return
        pubsub = self.client.pubsub()
        await pubsub.subscribe(channel)
        try:
            async for item in pubsub.listen():
                if item.get("type") != "message":
                    continue
                try:
                    yield json.loads(item["data"])
                except (TypeError, ValueError):
                    log.warning("Ignoring malformed Redis pub/sub message")
        finally:
            await pubsub.unsubscribe(channel)
            await pubsub.aclose()


redis_store = RedisStore()
