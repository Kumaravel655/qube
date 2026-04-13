from __future__ import annotations
import base64
import hashlib
from datetime import datetime, timedelta, timezone
from typing import Any
import httpx
from cryptography.fernet import Fernet
from jose import JWTError, jwt
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from shared.settings import settings

JWT_ALGORITHM = "HS256"
JWT_EXP_DAYS = 7


def _fernet() -> Fernet:
    key_material = hashlib.sha256(settings.ENCRYPTION_KEY.encode("utf-8")).digest()
    key = base64.urlsafe_b64encode(key_material)
    return Fernet(key)


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("utf-8")


def decrypt(value: str) -> str:
    return _fernet().decrypt(value.encode("utf-8")).decode("utf-8")


def create_access_token(payload: dict[str, Any]) -> str:
    claims = dict(payload)
    claims["exp"] = datetime.now(timezone.utc) + timedelta(days=JWT_EXP_DAYS)
    return jwt.encode(claims, settings.JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except JWTError as exc:
        raise ValueError("Invalid token") from exc


async def verify_github_pat(token: str) -> dict[str, Any]:
    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.get(
            "https://api.github.com/user",
            headers={
                "Authorization": f"token {token}",
                "Accept": "application/vnd.github+json",
            },
        )
        response.raise_for_status()
        return response.json()


async def upsert_setting(db: AsyncSession, key: str, value: str) -> None:
    await db.execute(
        text(
            """
            INSERT INTO settings (key, value)
            VALUES (:key, :value)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
            """
        ),
        {"key": key, "value": value},
    )
    await db.commit()


async def login_with_pat(db: AsyncSession, token: str) -> dict[str, Any]:
    gh_user = await verify_github_pat(token)

    encrypted_token = encrypt(token)
    await upsert_setting(db, "github_token_encrypted", encrypted_token)

    jwt_payload = {
        "sub": gh_user["login"],
        "name": gh_user.get("name"),
        "avatar_url": gh_user.get("avatar_url"),
    }
    access_token = create_access_token(jwt_payload)
    return {
        "access_token": access_token,
        "user": {
            "login": gh_user.get("login"),
            "name": gh_user.get("name"),
            "avatar_url": gh_user.get("avatar_url"),
        },
    }
