from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from auth import login_with_pat
from dependencies import get_current_user, get_db

router = APIRouter()


class LoginInput(BaseModel):
    token: str = Field(min_length=10)


class UserOut(BaseModel):
    login: str | None = None
    name: str | None = None
    avatar_url: str | None = None


class LoginOut(BaseModel):
    access_token: str
    user: UserOut


@router.post("/login", response_model=LoginOut)
async def login(body: LoginInput, db: AsyncSession = Depends(get_db)) -> LoginOut:
    try:
        payload = await login_with_pat(db, body.token)
        return LoginOut(**payload)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid GitHub token or insufficient scopes.",
        ) from exc


@router.get("/me", response_model=UserOut)
async def me(current_user: dict = Depends(get_current_user)) -> UserOut:
    return UserOut(
        login=current_user.get("sub"),
        name=current_user.get("name"),
        avatar_url=current_user.get("avatar_url"),
    )


@router.post("/logout")
async def logout() -> dict[str, bool]:
    return {"ok": True}
