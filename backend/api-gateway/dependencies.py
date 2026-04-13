from collections.abc import AsyncGenerator
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession
from auth import decode_access_token
from shared.db import get_db_session

bearer_scheme = HTTPBearer(auto_error=False)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async for session in get_db_session():
        yield session


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict:
    if credentials is None or not credentials.credentials:
        return {"sub": "guest", "name": "Guest"}

    try:
        payload = decode_access_token(credentials.credentials)
    except ValueError:
        return {"sub": "guest", "name": "Guest"}

    return payload
