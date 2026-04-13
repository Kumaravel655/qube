from io import BytesIO
from uuid import UUID
import yaml
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from dependencies import get_current_user, get_db
from models.project_config import ProjectConfig
from schemas.config import ProjectConfigInput, ProjectConfigOut

router = APIRouter()


def _apply_config_patch(config: ProjectConfig, patch: dict) -> None:
    for key, value in patch.items():
        if hasattr(config, key):
            setattr(config, key, value)


@router.get("/{project_id}/config", response_model=ProjectConfigOut)
async def get_project_config(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> ProjectConfigOut:
    result = await db.execute(select(ProjectConfig).where(ProjectConfig.project_id == project_id))
    config = result.scalar_one_or_none()
    if config is None:
        raise HTTPException(status_code=404, detail="Project config not found")
    return ProjectConfigOut.model_validate(config)


@router.put("/{project_id}/config", response_model=ProjectConfigOut)
async def update_project_config(
    project_id: UUID,
    body: ProjectConfigInput,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> ProjectConfigOut:
    result = await db.execute(select(ProjectConfig).where(ProjectConfig.project_id == project_id))
    config = result.scalar_one_or_none()
    if config is None:
        raise HTTPException(status_code=404, detail="Project config not found")

    _apply_config_patch(config, body.model_dump())
    await db.commit()
    await db.refresh(config)
    return ProjectConfigOut.model_validate(config)


@router.post("/{project_id}/config/export")
async def export_project_config(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> StreamingResponse:
    result = await db.execute(select(ProjectConfig).where(ProjectConfig.project_id == project_id))
    config = result.scalar_one_or_none()
    if config is None:
        raise HTTPException(status_code=404, detail="Project config not found")

    payload = ProjectConfigOut.model_validate(config).model_dump(mode="json")
    payload.pop("id", None)
    payload.pop("project_id", None)
    payload.pop("updated_at", None)

    data = yaml.safe_dump(payload, sort_keys=False).encode("utf-8")
    return StreamingResponse(
        BytesIO(data),
        media_type="application/x-yaml",
        headers={"Content-Disposition": "attachment; filename=qube.config.yaml"},
    )


@router.post("/{project_id}/config/import", response_model=ProjectConfigOut)
async def import_project_config(
    project_id: UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> ProjectConfigOut:
    result = await db.execute(select(ProjectConfig).where(ProjectConfig.project_id == project_id))
    config = result.scalar_one_or_none()
    if config is None:
        raise HTTPException(status_code=404, detail="Project config not found")

    raw = await file.read()
    loaded = yaml.safe_load(raw) or {}
    try:
        parsed = ProjectConfigInput.model_validate(loaded)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid config file: {exc}") from exc

    _apply_config_patch(config, parsed.model_dump())
    await db.commit()
    await db.refresh(config)
    return ProjectConfigOut.model_validate(config)
