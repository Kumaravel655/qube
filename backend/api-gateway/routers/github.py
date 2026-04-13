from __future__ import annotations
import hmac
import hashlib
import json
from datetime import datetime
from typing import Any
from uuid import UUID, uuid4
from celery import Celery
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from dependencies import get_db
from models.project import Project
from models.project_config import ProjectConfig
from models.run import Run, RunStage
from shared.redis_client import get_async_cache_client
from shared.settings import settings

router = APIRouter()
webhook_router = APIRouter()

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


async def _github_get(path: str) -> list | dict:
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


async def _cached_get(cache_key: str, ttl_seconds: int, loader) -> list | dict:
    cache = get_async_cache_client()
    try:
        cached = await cache.get(cache_key)
        if cached:
            return json.loads(cached)
    except Exception:
        cached = None

    data = await loader()
    try:
        await cache.set(cache_key, json.dumps(data), ex=ttl_seconds)
    except Exception:
        pass
    return data


def _make_run_id() -> str:
    return f"run_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}_{uuid4().hex[:8]}"


def _get_enabled_stages(config: ProjectConfig) -> list[str]:
    return [stage for stage, flag in STAGE_FLAGS.items() if bool(getattr(config, flag, False))]


def _extract_branch(ref: str | None) -> str:
    if not ref:
        return ""
    if ref.startswith("refs/heads/"):
        return ref[len("refs/heads/") :]
    return ref


def _signature_valid(raw_body: bytes, header_signature: str | None) -> bool:
    secret = settings.GITHUB_WEBHOOK_SECRET
    if not secret:
        return True
    if not header_signature:
        return False

    expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header_signature.strip())


def _repo_full_name(payload: dict[str, Any]) -> str:
    return str(payload.get("repository", {}).get("full_name", "")).strip().lower()


async def _acquire_delivery_lock(project_id: UUID, delivery_id: str) -> bool:
    if not delivery_id:
        return True

    cache = get_async_cache_client()
    key = f"github:webhook:delivery:{project_id}:{delivery_id}"
    try:
        locked = await cache.set(key, "1", ex=60 * 60 * 24, nx=True)
        return bool(locked)
    except Exception:
        # Do not block webhook processing if Redis is temporarily unavailable.
        return True


def _extract_push_run_input(payload: dict[str, Any], project: Project) -> tuple[dict[str, str | None] | None, str | None]:
    if bool(payload.get("deleted", False)):
        return None, "branch_deleted"

    commit_sha = str(payload.get("after") or "").strip()
    if not commit_sha or set(commit_sha) == {"0"}:
        return None, "invalid_commit"

    branch = _extract_branch(str(payload.get("ref") or "").strip()) or project.default_branch
    head_commit = payload.get("head_commit") or {}
    commit_message = str(head_commit.get("message") or "")[:200]
    actor = str(payload.get("sender", {}).get("login") or "") or None

    return {
        "branch": branch,
        "commit_sha": commit_sha,
        "commit_message": commit_message,
        "actor": actor,
    }, None


def _extract_pr_run_input(payload: dict[str, Any], project: Project) -> tuple[dict[str, str | None] | None, str | None]:
    action = str(payload.get("action") or "").strip().lower()
    if action not in {"opened", "reopened", "synchronize"}:
        return None, f"pr_action_ignored:{action or 'unknown'}"

    pr = payload.get("pull_request") or {}
    head = pr.get("head") or {}
    commit_sha = str(head.get("sha") or "").strip()
    if not commit_sha:
        return None, "invalid_commit"

    branch = str(head.get("ref") or "").strip() or project.default_branch
    pr_number = str(pr.get("number") or payload.get("number") or "")
    pr_title = str(pr.get("title") or "Pull request").strip()
    commit_message = f"PR #{pr_number}: {pr_title}"[:200] if pr_number else pr_title[:200]
    actor = (
        str(payload.get("sender", {}).get("login") or "")
        or str((pr.get("user") or {}).get("login") or "")
        or None
    )

    return {
        "branch": branch,
        "commit_sha": commit_sha,
        "commit_message": commit_message,
        "actor": actor,
    }, None


async def _queue_webhook_run(
    db: AsyncSession,
    project_id: UUID,
    config: ProjectConfig,
    branch: str,
    commit_sha: str,
    commit_message: str,
    actor: str | None,
) -> tuple[str, int]:
    config_snapshot = {
        column.name: getattr(config, column.name)
        for column in config.__table__.columns
        if column.name not in {"id", "project_id", "updated_at"}
    }

    run_id = _make_run_id()
    run = Run(
        id=run_id,
        project_id=project_id,
        branch=branch,
        commit_sha=commit_sha,
        commit_message=commit_message,
        actor=actor,
        triggered_by="webhook",
        status="queued",
        stages_config=config_snapshot,
        artifact_path=f"reports/{run_id}/",
    )
    db.add(run)
    await db.flush()

    enabled_stages = _get_enabled_stages(config)
    for stage_name in enabled_stages:
        db.add(
            RunStage(
                run_id=run_id,
                stage=stage_name,
                status="pending",
                artifact_path=f"reports/{run_id}/{stage_name}/",
            )
        )

    await db.commit()

    celery_client = Celery("qube-api", broker=settings.REDIS_URL, backend=settings.REDIS_URL)
    celery_client.send_task("pipeline.dag.run_pipeline", kwargs={"run_id": run_id, "project_id": str(project_id)})

    return run_id, len(enabled_stages)


@router.get("/orgs")
async def get_orgs(
    q: str | None = Query(default=None),
) -> list[str]:
    if q and q.strip():
        query = q.strip()
        data = await _cached_get(
            f"github:orgs:search:{query.lower()}",
            300,
            lambda: _github_get(f"/search/users?q={query}+type:org&per_page=30"),
        )
        return [item.get("login") for item in data.get("items", []) if item.get("login")]

    data = await _cached_get(
        "github:orgs:public",
        300,
        lambda: _github_get("/organizations?per_page=100"),
    )
    return [org.get("login") for org in data]


@router.get("/repos")
async def get_repos(
    org: str,
) -> list[dict]:
    return await _cached_get(
        f"github:repos:public:{org}",
        300,
        lambda: _github_get(f"/orgs/{org}/repos?type=public&per_page=100&sort=updated"),
    )


@router.get("/branches")
async def get_branches(
    org: str,
    repo: str,
) -> list[dict]:
    return await _cached_get(
        f"github:branches:public:{org}:{repo}",
        60,
        lambda: _github_get(f"/repos/{org}/{repo}/branches?per_page=100"),
    )


@router.get("/commits")
async def get_commits(
    org: str,
    repo: str,
    branch: str,
    limit: int = 20,
) -> list[dict]:
    safe_limit = max(1, min(limit, 100))
    return await _github_get(
        f"/repos/{org}/{repo}/commits?sha={branch}&per_page={safe_limit}",
    )


@router.post("/webhook/test/{project_id}")
async def webhook_test(
    project_id: UUID,
) -> dict[str, str]:
    return {"status": "ok", "project_id": str(project_id)}


@webhook_router.post("/webhooks/github/{project_id}")
async def github_webhook(
    project_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    raw_body = await request.body()
    signature = request.headers.get("X-Hub-Signature-256")
    if not _signature_valid(raw_body, signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    event = request.headers.get("X-GitHub-Event", "unknown")
    delivery_id = request.headers.get("X-GitHub-Delivery", "")

    try:
        payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid webhook payload: {exc}") from exc

    if event == "ping":
        return {
            "status": "ok",
            "event": "ping",
            "project_id": str(project_id),
            "delivery_id": delivery_id or "-",
        }

    if event not in {"push", "pull_request"}:
        return {
            "status": "ignored",
            "event": event,
            "reason": "unsupported_event",
            "project_id": str(project_id),
        }

    project_result = await db.execute(select(Project).where(Project.id == project_id))
    project = project_result.scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    if (project.source_type or "github") != "github":
        return {
            "status": "ignored",
            "event": event,
            "reason": "project_source_not_github",
            "project_id": str(project_id),
        }

    config_result = await db.execute(select(ProjectConfig).where(ProjectConfig.project_id == project_id))
    config = config_result.scalar_one_or_none()
    if config is None:
        raise HTTPException(status_code=404, detail="Project config not found")

    expected_repo = f"{project.github_org}/{project.github_repo}".lower()
    incoming_repo = _repo_full_name(payload)
    if incoming_repo and incoming_repo != expected_repo:
        return {
            "status": "ignored",
            "event": event,
            "reason": "repo_mismatch",
            "project_id": str(project_id),
        }

    delivery_locked = await _acquire_delivery_lock(project_id, delivery_id)
    if not delivery_locked:
        return {
            "status": "ignored",
            "event": event,
            "reason": "duplicate_delivery",
            "project_id": str(project_id),
        }

    if event == "push":
        run_input, reason = _extract_push_run_input(payload, project)
    else:
        run_input, reason = _extract_pr_run_input(payload, project)

    if not run_input:
        return {
            "status": "ignored",
            "event": event,
            "reason": reason or "invalid_payload",
            "project_id": str(project_id),
        }

    run_id, stage_count = await _queue_webhook_run(
        db=db,
        project_id=project_id,
        config=config,
        branch=str(run_input["branch"]),
        commit_sha=str(run_input["commit_sha"]),
        commit_message=str(run_input["commit_message"] or "")[:200],
        actor=(str(run_input["actor"]) if run_input["actor"] else None),
    )

    return {
        "status": "queued",
        "event": event,
        "project_id": str(project_id),
        "run_id": run_id,
        "stages": str(stage_count),
    }
