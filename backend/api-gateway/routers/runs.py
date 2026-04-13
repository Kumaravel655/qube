from __future__ import annotations
from datetime import date, datetime, time, timedelta, timezone
from uuid import UUID, uuid4
import httpx
from celery import Celery
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from dependencies import get_current_user, get_db
from models.project import Project
from models.project_config import ProjectConfig
from models.run import Run, RunStage
from schemas.run import RunOut, RunPage, RunStageOut, TriggerRunInput
from shared.settings import settings

router = APIRouter()

STAGE_FLAGS = {
    "playwright": "playwright_enabled",
    "k6": "k6_enabled",
    "zap": "zap_enabled",
    "newman": "newman_enabled",
    "artillery": "artillery_enabled",
    "lighthouse": "lighthouse_enabled",
    "trivy": "trivy_enabled",
    "semgrep": "semgrep_enabled",
}


def _make_run_id() -> str:
    return f"run_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}_{uuid4().hex[:8]}"


async def _github_get(path: str) -> dict | list:
    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.get(
            f"https://api.github.com{path}",
            headers={
                "Accept": "application/vnd.github+json",
            },
        )
        if response.status_code >= 400:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        return response.json()


def _get_enabled_stages(config: ProjectConfig, selected: list[str] | None) -> list[str]:
    enabled = [stage for stage, flag in STAGE_FLAGS.items() if getattr(config, flag)]
    if not selected:
        return enabled
    selected_set = {stage for stage in selected if stage in STAGE_FLAGS}
    return [stage for stage in enabled if stage in selected_set]


def _apply_run_overrides(config_snapshot: dict, overrides: dict | None) -> dict:
    if not overrides:
        return config_snapshot
    merged = dict(config_snapshot)
    merged.update(overrides)
    return merged


async def _fetch_stages(db: AsyncSession, run_id: str) -> list[RunStageOut]:
    result = await db.execute(select(RunStage).where(RunStage.run_id == run_id).order_by(RunStage.stage.asc()))
    return [RunStageOut.model_validate(s) for s in result.scalars().all()]


@router.get("/{project_id}/runs", response_model=RunPage)
async def list_runs(
    project_id: UUID,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    status_filter: str | None = Query(default=None, alias="status"),
    branch: str | None = None,
    gate: str | None = Query(default=None),
    from_date: date | None = Query(default=None, alias="from"),
    to_date: date | None = Query(default=None, alias="to"),
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> RunPage:
    stmt = select(Run).where(Run.project_id == project_id)
    count_stmt = select(func.count()).select_from(Run).where(Run.project_id == project_id)

    if status_filter:
        normalized_status = status_filter.strip().lower()
        if normalized_status == "passed":
            stmt = stmt.where(Run.status == "completed", Run.gate_decision == "PASS")
            count_stmt = count_stmt.where(Run.status == "completed", Run.gate_decision == "PASS")
        elif normalized_status == "warned":
            stmt = stmt.where(Run.status == "completed", Run.gate_decision == "WARN")
            count_stmt = count_stmt.where(Run.status == "completed", Run.gate_decision == "WARN")
        elif normalized_status == "blocked":
            stmt = stmt.where(Run.status == "completed", Run.gate_decision == "BLOCK")
            count_stmt = count_stmt.where(Run.status == "completed", Run.gate_decision == "BLOCK")
        else:
            stmt = stmt.where(Run.status == normalized_status)
            count_stmt = count_stmt.where(Run.status == normalized_status)

    if gate:
        gate_value = gate.strip().upper()
        if gate_value not in {"PASS", "WARN", "BLOCK"}:
            raise HTTPException(status_code=400, detail="Invalid gate filter")
        stmt = stmt.where(Run.gate_decision == gate_value)
        count_stmt = count_stmt.where(Run.gate_decision == gate_value)

    if branch:
        stmt = stmt.where(Run.branch == branch)
        count_stmt = count_stmt.where(Run.branch == branch)

    if from_date:
        from_dt = datetime.combine(from_date, time.min, tzinfo=timezone.utc)
        stmt = stmt.where(func.coalesce(Run.started_at, Run.created_at) >= from_dt)
        count_stmt = count_stmt.where(func.coalesce(Run.started_at, Run.created_at) >= from_dt)

    if to_date:
        to_dt_exclusive = datetime.combine(to_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
        stmt = stmt.where(func.coalesce(Run.started_at, Run.created_at) < to_dt_exclusive)
        count_stmt = count_stmt.where(func.coalesce(Run.started_at, Run.created_at) < to_dt_exclusive)

    stmt = stmt.order_by(Run.created_at.desc()).offset((page - 1) * limit).limit(limit)

    runs_result = await db.execute(stmt)
    total_result = await db.execute(count_stmt)

    items: list[RunOut] = []
    for run in runs_result.scalars().all():
        stages = await _fetch_stages(db, run.id)
        payload = RunOut.model_validate(run).model_dump()
        payload["stages"] = [s.model_dump() for s in stages]
        items.append(RunOut(**payload))

    total = total_result.scalar_one() or 0
    return RunPage(items=items, total=total, page=page, limit=limit)


@router.get("/{project_id}/runs/filters")
async def list_run_filters(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> dict[str, list[str]]:
    branch_result = await db.execute(
        select(Run.branch)
        .where(Run.project_id == project_id)
        .distinct()
        .order_by(Run.branch.asc())
    )
    branches = [row[0] for row in branch_result.fetchall() if row[0]]

    return {
        "branches": branches,
        "status_options": ["passed", "warned", "blocked", "running", "failed", "queued", "cancelled"],
        "gate_options": ["PASS", "WARN", "BLOCK"],
    }


@router.post("/{project_id}/runs", response_model=RunOut, status_code=status.HTTP_201_CREATED)
async def trigger_run(
    project_id: UUID,
    body: TriggerRunInput,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
) -> RunOut:
    project_result = await db.execute(select(Project).where(Project.id == project_id))
    project = project_result.scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    config_result = await db.execute(select(ProjectConfig).where(ProjectConfig.project_id == project_id))
    config = config_result.scalar_one_or_none()
    if config is None:
        raise HTTPException(status_code=404, detail="Project config not found")

    source_type = (project.source_type or "github").lower()
    active_branch = (body.branch or project.default_branch or "main").strip()

    if source_type == "github":
        if not active_branch:
            raise HTTPException(status_code=400, detail="branch is required for github source runs")

        sha = (body.commit_sha or "").strip()
        if not sha:
            branch_data = await _github_get(f"/repos/{project.github_org}/{project.github_repo}/branches/{active_branch}")
            sha = str(branch_data["commit"]["sha"]).strip()

        commit_data = await _github_get(f"/repos/{project.github_org}/{project.github_repo}/commits/{sha}")
        commit_message = (str(commit_data.get("commit", {}).get("message") or "") or "")[:200]
    elif source_type == "zip":
        if not active_branch:
            active_branch = "uploaded"

        sha = (body.commit_sha or project.source_ref or "").strip()
        if not sha:
            raise HTTPException(
                status_code=400,
                detail="No uploaded ZIP source found for this project. Upload a ZIP archive first.",
            )

        archive_name = project.source_archive_name or "source.zip"
        commit_message = f"ZIP upload: {archive_name}"[:200]
    else:
        raise HTTPException(status_code=400, detail="Unsupported project source type")

    config_snapshot = {
        column.name: getattr(config, column.name)
        for column in config.__table__.columns
        if column.name not in {"id", "project_id", "updated_at"}
    }
    config_snapshot = _apply_run_overrides(config_snapshot, body.override_config)

    run_id = _make_run_id()
    run = Run(
        id=run_id,
        project_id=project_id,
        branch=active_branch,
        commit_sha=sha,
        commit_message=commit_message,
        actor=current_user.get("sub"),
        triggered_by="manual",
        status="queued",
        stages_config=config_snapshot,
        artifact_path=f"reports/{run_id}/",
    )
    db.add(run)
    await db.flush()

    enabled_stages = _get_enabled_stages(config, body.stages)
    for stage_name in enabled_stages:
        db.add(RunStage(run_id=run_id, stage=stage_name, status="pending", artifact_path=f"reports/{run_id}/{stage_name}/"))

    await db.commit()
    await db.refresh(run)

    celery_client = Celery("qube-api", broker=settings.REDIS_URL, backend=settings.REDIS_URL)
    celery_client.send_task("pipeline.dag.run_pipeline", kwargs={"run_id": run_id, "project_id": str(project_id)})

    stages = await _fetch_stages(db, run.id)
    payload = RunOut.model_validate(run).model_dump()
    payload["stages"] = [s.model_dump() for s in stages]
    return RunOut(**payload)


@router.get("/{project_id}/runs/{run_id}", response_model=RunOut)
async def get_run(
    project_id: UUID,
    run_id: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> RunOut:
    result = await db.execute(select(Run).where(Run.id == run_id, Run.project_id == project_id))
    run = result.scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found")

    stages = await _fetch_stages(db, run.id)
    payload = RunOut.model_validate(run).model_dump()
    payload["stages"] = [s.model_dump() for s in stages]
    return RunOut(**payload)


@router.delete("/{project_id}/runs/{run_id}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_run(
    project_id: UUID,
    run_id: str,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> Response:
    result = await db.execute(select(Run).where(Run.id == run_id, Run.project_id == project_id))
    run = result.scalar_one_or_none()
    if run is None:
        raise HTTPException(status_code=404, detail="Run not found")

    if run.status in {"queued", "running"}:
        run.status = "cancelled"
        run.completed_at = datetime.now(timezone.utc)
        await db.commit()

    return Response(status_code=status.HTTP_204_NO_CONTENT)
