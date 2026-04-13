from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from dependencies import get_current_user, get_db
from models.run import Run
from shared.storage import storage_client

router = APIRouter()


def _run_prefix(run_id: str) -> str:
    return f"{run_id}/"


async def _ensure_run_exists(db: AsyncSession, run_id: str) -> None:
    result = await db.execute(select(Run).where(Run.id == run_id))
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Run not found")


@router.get("/{run_id}/report")
async def get_report(
    run_id: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> dict:
    await _ensure_run_exists(db, run_id)
    object_name = f"{run_id}/merged_summary.json"
    if not storage_client.object_exists(object_name):
        raise HTTPException(status_code=404, detail="Report not available yet")
    return __import__("json").loads(storage_client.get_object_bytes(object_name).decode("utf-8"))


@router.get("/{run_id}/report/html", response_class=HTMLResponse)
async def get_report_html(
    run_id: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> HTMLResponse:
    await _ensure_run_exists(db, run_id)
    object_name = f"{run_id}/report.html"
    if not storage_client.object_exists(object_name):
        raise HTTPException(status_code=404, detail="HTML report not available yet")
    html = storage_client.get_object_bytes(object_name).decode("utf-8")
    return HTMLResponse(content=html)


@router.get("/{run_id}/report/gate")
async def get_gate_decision(
    run_id: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> dict:
    await _ensure_run_exists(db, run_id)
    object_name = f"{run_id}/gate_decision.json"
    if not storage_client.object_exists(object_name):
        raise HTTPException(status_code=404, detail="Gate decision not available yet")
    return __import__("json").loads(storage_client.get_object_bytes(object_name).decode("utf-8"))


@router.get("/{run_id}/artifacts")
async def list_artifacts(
    run_id: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> list[str]:
    await _ensure_run_exists(db, run_id)
    return storage_client.list_objects(_run_prefix(run_id))


@router.get("/{run_id}/artifacts/presign/{path:path}")
async def get_artifact_presigned_url(
    run_id: str,
    path: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> dict[str, str]:
    await _ensure_run_exists(db, run_id)
    object_name = f"{run_id}/{path}"
    if not storage_client.object_exists(object_name):
        raise HTTPException(status_code=404, detail="Artifact not found")
    return {"path": path, "url": storage_client.presigned_get_url(object_name)}


@router.get("/{run_id}/artifacts/{path:path}")
async def get_artifact(
    run_id: str,
    path: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> RedirectResponse:
    await _ensure_run_exists(db, run_id)
    object_name = f"{run_id}/{path}"
    if not storage_client.object_exists(object_name):
        raise HTTPException(status_code=404, detail="Artifact not found")
    return RedirectResponse(storage_client.presigned_get_url(object_name))
