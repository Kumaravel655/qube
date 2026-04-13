import redis
import redis.asyncio as aioredis
from .settings import settings


def get_sync_events_client() -> redis.Redis:
    return redis.Redis.from_url(settings.redis_events_url, decode_responses=True)


def get_sync_cache_client() -> redis.Redis:
    return redis.Redis.from_url(settings.redis_cache_url, decode_responses=True)


def get_async_events_client() -> aioredis.Redis:
    return aioredis.from_url(settings.redis_events_url, decode_responses=True)


def get_async_cache_client() -> aioredis.Redis:
    return aioredis.from_url(settings.redis_cache_url, decode_responses=True)
