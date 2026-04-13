from __future__ import annotations

import asyncio
import base64
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import docker
from cryptography.fernet import Fernet
from docker.errors import DockerException
from sqlalchemy import text

from shared.db import SessionLocal
from shared.events import publish_event
from shared.schemas.stage_result import validate_stage_result
from shared.settings import settings
from shared.storage import storage_client

ARTIFACT_ROOT = Path("/artifacts")
REPO_ROOT = Path(settings.REPO_ROOT)
_SCHEMA_BOOTSTRAPPED = False


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _run_async(coro):
    return asyncio.run(coro)


def _bool_str(value: Any) -> str:
    return "true" if bool(value) else "false"


def emit_stage_status(run_id: str, stage: str, status: str, data: dict | None = None) -> None:
    payload = {"type": "stage_update", "stage": stage, "status": status}
    if data:
        payload["data"] = data
    publish_event(run_id, payload)


def emit_log(run_id: str, stage: str, line: str) -> None:
    publish_event(run_id, {"type": "log_line", "stage": stage, "data": {"line": line}})


def make_stage_result(run_id: str, stage: str, status: str = "passed") -> dict:
    gate_impact = "pass" if status == "passed" else "block"
    return {
        "stage": stage,
        "run_id": run_id,
        "tool": stage,
        "tool_version": "placeholder",
        "started_at": now_iso(),
        "completed_at": now_iso(),
        "status": status,
        "gate_impact": gate_impact,
        "summary": {"total": 0, "passed": 0, "failed": 0, "skipped": 0},
        "findings": [],
        "metrics": {},
        "artifacts": [f"{stage}_result.json"],
    }


def make_error_result(run_id: str, stage: str, error_message: str) -> dict:
    return {
        "stage": stage,
        "run_id": run_id,
        "tool": stage,
        "tool_version": "error",
        "started_at": now_iso(),
        "completed_at": now_iso(),
        "status": "failed",
        "gate_impact": "block",
        "summary": {"total": 1, "passed": 0, "failed": 1, "skipped": 0},
        "findings": [
            {
                "id": "f_001",
                "title": f"{stage} execution failed",
                "severity": "high",
                "category": "quality",
                "file": None,
                "line": None,
                "error_message": error_message[:500],
                "evidence": None,
                "screenshot_path": None,
                "cwe": None,
                "cvss": None,
            }
        ],
        "metrics": {},
        "artifacts": [f"{stage}_result.json"],
    }


async def _fetch_run_snapshot(run_id: str) -> dict:
    global _SCHEMA_BOOTSTRAPPED

    if not _SCHEMA_BOOTSTRAPPED:
        async with SessionLocal() as bootstrap_db:
            await bootstrap_db.execute(
                text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'github'")
            )
            await bootstrap_db.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_ref TEXT"))
            await bootstrap_db.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_archive_name TEXT"))
            await bootstrap_db.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_uploaded_at TIMESTAMPTZ"))
            await bootstrap_db.commit()
        _SCHEMA_BOOTSTRAPPED = True

    async with SessionLocal() as db:
        result = await db.execute(
            text(
                """
                SELECT
                    r.project_id,
                    r.branch,
                    r.commit_sha,
                    r.actor,
                    r.stages_config,
                    p.source_type,
                    p.source_ref,
                    p.source_archive_name,
                    p.github_org,
                    p.github_repo
                FROM runs r
                LEFT JOIN projects p ON p.id = r.project_id
                WHERE r.id = :run_id
                """
            ),
            {"run_id": run_id},
        )
        row = result.mappings().first()
        return dict(row) if row else {}


async def _fetch_setting_value(key: str) -> str:
    async with SessionLocal() as db:
        result = await db.execute(text("SELECT value FROM settings WHERE key = :key LIMIT 1"), {"key": key})
        row = result.first()
        return str(row[0]) if row and row[0] else ""


def _fernet() -> Fernet:
    key_material = hashlib.sha256(settings.ENCRYPTION_KEY.encode("utf-8")).digest()
    key = base64.urlsafe_b64encode(key_material)
    return Fernet(key)


def _decrypt_secret(value: str) -> str:
    return _fernet().decrypt(value.encode("utf-8")).decode("utf-8")


def get_github_token() -> str:
    if settings.GITHUB_TOKEN:
        return settings.GITHUB_TOKEN

    encrypted = _run_async(_fetch_setting_value("github_token_encrypted"))
    if not encrypted:
        return ""

    try:
        return _decrypt_secret(encrypted)
    except Exception:
        return ""


async def _set_run_running(run_id: str) -> None:
    async with SessionLocal() as db:
        await db.execute(
            text(
                """
                UPDATE runs
                SET status = 'running', started_at = COALESCE(started_at, now())
                WHERE id = :run_id
                """
            ),
            {"run_id": run_id},
        )
        await db.commit()


async def _set_run_failed(run_id: str) -> None:
    async with SessionLocal() as db:
        await db.execute(
            text(
                """
                UPDATE runs
                SET status = 'failed', completed_at = COALESCE(completed_at, now())
                WHERE id = :run_id
                """
            ),
            {"run_id": run_id},
        )
        await db.commit()


async def _set_run_completed(run_id: str, decision: str) -> None:
    async with SessionLocal() as db:
        await db.execute(
            text(
                """
                UPDATE runs
                SET status = 'completed', gate_decision = :decision, completed_at = now()
                WHERE id = :run_id
                """
            ),
            {"run_id": run_id, "decision": decision},
        )
        await db.commit()


async def _set_stage_running(run_id: str, stage: str) -> None:
    artifact_path = f"reports/{run_id}/{stage}/"
    async with SessionLocal() as db:
        await db.execute(
            text(
                """
                INSERT INTO run_stages (run_id, stage, status, started_at, artifact_path)
                VALUES (:run_id, :stage, 'running', now(), :artifact_path)
                ON CONFLICT (run_id, stage) DO UPDATE
                SET status = 'running',
                    started_at = COALESCE(run_stages.started_at, now()),
                    completed_at = NULL,
                    error_msg = NULL,
                    artifact_path = EXCLUDED.artifact_path
                """
            ),
            {"run_id": run_id, "stage": stage, "artifact_path": artifact_path},
        )
        await db.commit()


async def _set_stage_final(
    run_id: str,
    stage: str,
    status: str,
    gate_impact: str,
    summary: dict,
    error_msg: str | None = None,
) -> None:
    artifact_path = f"reports/{run_id}/{stage}/"
    async with SessionLocal() as db:
        await db.execute(
            text(
                """
                INSERT INTO run_stages (
                    run_id, stage, status, gate_impact, started_at, completed_at,
                    total, passed, failed, error_msg, artifact_path
                )
                VALUES (
                    :run_id, :stage, :status, :gate_impact, now(), now(),
                    :total, :passed, :failed, :error_msg, :artifact_path
                )
                ON CONFLICT (run_id, stage) DO UPDATE
                SET status = EXCLUDED.status,
                    gate_impact = EXCLUDED.gate_impact,
                    completed_at = EXCLUDED.completed_at,
                    total = EXCLUDED.total,
                    passed = EXCLUDED.passed,
                    failed = EXCLUDED.failed,
                    error_msg = EXCLUDED.error_msg,
                    artifact_path = EXCLUDED.artifact_path
                """
            ),
            {
                "run_id": run_id,
                "stage": stage,
                "status": status,
                "gate_impact": gate_impact,
                "total": int(summary.get("total", 0)),
                "passed": int(summary.get("passed", 0)),
                "failed": int(summary.get("failed", 0)),
                "error_msg": error_msg,
                "artifact_path": artifact_path,
            },
        )
        await db.commit()


async def _get_enabled_stages_for_run(run_id: str) -> list[str]:
    async with SessionLocal() as db:
        result = await db.execute(
            text("SELECT stage FROM run_stages WHERE run_id = :run_id ORDER BY stage"),
            {"run_id": run_id},
        )
        return [row[0] for row in result.fetchall()]


def get_enabled_stages_for_run(run_id: str) -> list[str]:
    return _run_async(_get_enabled_stages_for_run(run_id))


def get_run_snapshot(run_id: str) -> dict:
    return _run_async(_fetch_run_snapshot(run_id))


def set_run_running(run_id: str) -> None:
    _run_async(_set_run_running(run_id))


def set_run_failed(run_id: str) -> None:
    _run_async(_set_run_failed(run_id))


def set_run_completed(run_id: str, decision: str) -> None:
    _run_async(_set_run_completed(run_id, decision))


def _stage_env(stage: str, config: dict) -> dict[str, str]:
    env: dict[str, str] = {}

    if stage == "playwright":
        env.update(
            {
                "PLAYWRIGHT_TEST_DIR": str(config.get("playwright_test_dir", "tests")),
                "PLAYWRIGHT_BROWSER": str(config.get("playwright_browser", "chromium")),
                "PLAYWRIGHT_TIMEOUT_MS": str(config.get("playwright_timeout_ms", 30000)),
                "PLAYWRIGHT_RETRIES": str(config.get("playwright_retries", 0)),
                "PLAYWRIGHT_GATE_IMPACT": str(config.get("playwright_gate_impact", "block_on_critical")),
            }
        )
    elif stage == "k6":
        env.update(
            {
                "K6_SCRIPT": f"/repo/{config.get('k6_script_path', 'tests/load/main.k6.js')}",
                "K6_VUS": str(config.get("k6_vus", 10)),
                "K6_DURATION": str(config.get("k6_duration", "1m")),
                "TARGET_URL": str(config.get("target_base_url", "")),
                "K6_P95_WARN_MS": str(config.get("k6_p95_warn_ms", 2000)),
                "K6_P95_BLOCK_MS": str(config.get("k6_p95_block_ms", 4000)),
                "K6_ERROR_RATE_BLOCK": str(config.get("k6_error_rate_block", 0.01)),
            }
        )
    elif stage == "zap":
        env.update(
            {
                "TARGET_URL": str(config.get("target_base_url", "")),
                "ZAP_SCAN_TYPE": str(config.get("zap_scan_type", "active")),
                "ZAP_HIGH_BLOCK": _bool_str(config.get("zap_high_block", True)),
                "ZAP_MEDIUM_WARN": _bool_str(config.get("zap_medium_warn", True)),
            }
        )
    elif stage == "newman":
        env.update(
            {
                "NEWMAN_COLLECTION": f"/repo/{config.get('newman_collection_path', 'tests/api/collection.json')}",
                "NEWMAN_ENV_FILE": str(config.get("newman_env_path") or ""),
                "NEWMAN_TIMEOUT_MS": str(config.get("newman_timeout_ms", 10000)),
                "NEWMAN_GATE_IMPACT": str(config.get("newman_gate_impact", "warn_on_failure")),
            }
        )
    elif stage == "artillery":
        env.update(
            {
                "ARTILLERY_CONFIG": f"/repo/{config.get('artillery_config_path', 'tests/load/artillery.yml')}",
                "TARGET_URL": str(config.get("target_base_url", "")),
            }
        )
    elif stage == "lighthouse":
        env.update(
            {
                "LIGHTHOUSE_URL": str(config.get("lighthouse_url") or config.get("target_base_url", "")),
                "LIGHTHOUSE_DEVICE": str(config.get("lighthouse_device", "desktop")),
                "LIGHTHOUSE_PERF_WARN": str(config.get("lighthouse_perf_warn", 70)),
                "LIGHTHOUSE_A11Y_WARN": str(config.get("lighthouse_a11y_warn", 80)),
            }
        )
    elif stage == "trivy":
        env.update(
            {
                "TRIVY_TARGET": str(config.get("trivy_target", ".")),
                "TRIVY_CRITICAL_BLOCK": _bool_str(config.get("trivy_critical_block", True)),
            }
        )
    elif stage == "semgrep":
        env.update(
            {
                "SEMGREP_CONFIG": str(config.get("semgrep_config", "auto")),
                "SEMGREP_GATE_IMPACT": str(config.get("semgrep_gate_impact", "warn_on_error")),
            }
        )

    return env


def _safe_upload(run_id: str, stage: str, result_path: Path) -> None:
    object_name = f"{run_id}/{stage}/{result_path.name}"
    try:
        storage_client.upload_file(object_name, str(result_path), content_type="application/json")
    except Exception:
        # Keep pipeline non-blocking if object storage is temporarily unavailable.
        pass


def _write_result_file(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def run_stage_task(run_id: str, project_id: str, stage: str) -> dict:
    snapshot = _run_async(_fetch_run_snapshot(run_id))
    config = snapshot.get("stages_config") or {}

    if config and not bool(config.get(f"{stage}_enabled", True)):
        skipped = make_stage_result(run_id, stage, status="passed")
        skipped["gate_impact"] = "skip"
        _run_async(_set_stage_final(run_id, stage, "skipped", "skip", skipped["summary"]))
        emit_stage_status(run_id, stage, "skipped", skipped["summary"])
        return skipped

    _run_async(_set_stage_running(run_id, stage))
    emit_stage_status(run_id, stage, "running")

    artifact_dir = ARTIFACT_ROOT / run_id / stage
    artifact_dir.mkdir(parents=True, exist_ok=True)
    result_path = artifact_dir / f"{stage}_result.json"

    container = None
    try:
        docker_client = docker.from_env()
        image_name = f"qube-{stage}-worker:latest"
        env = {
            "RUN_ID": run_id,
            "OUTPUT_DIR": "/artifacts",
            "REPO_PATH": "/repo",
            **_stage_env(stage, config),
        }

        container = docker_client.containers.run(
            image=image_name,
            detach=True,
            environment=env,
            volumes={
                str(REPO_ROOT / project_id): {"bind": "/repo", "mode": "ro"},
                str(artifact_dir): {"bind": "/artifacts", "mode": "rw"},
            },
            remove=False,
        )

        for log_line in container.logs(stream=True, follow=True):
            emit_log(run_id, stage, log_line.decode("utf-8", errors="replace").rstrip())

        wait_result = container.wait()
        exit_code = wait_result.get("StatusCode", 1) if isinstance(wait_result, dict) else int(wait_result)
        if exit_code != 0:
            emit_log(run_id, stage, f"Worker exited with non-zero code: {exit_code}")

        if not result_path.exists():
            raise RuntimeError(f"Missing stage result file: {result_path}")

        parsed = json.loads(result_path.read_text(encoding="utf-8"))
        validated = validate_stage_result(parsed)
        payload = validated.model_dump(mode="json")
        summary = payload["summary"]
        stage_status = "passed" if payload["status"] == "passed" else "failed"

        _run_async(
            _set_stage_final(
                run_id,
                stage,
                stage_status,
                payload.get("gate_impact", "pass"),
                summary,
                None,
            )
        )
        emit_stage_status(run_id, stage, stage_status, summary)
        _safe_upload(run_id, stage, result_path)
        return payload

    except (DockerException, ValueError, RuntimeError) as exc:
        emit_log(run_id, stage, f"Stage execution failed: {exc}")
        error_payload = make_error_result(run_id, stage, str(exc))
        _write_result_file(result_path, error_payload)
        _run_async(
            _set_stage_final(
                run_id,
                stage,
                "failed",
                "block",
                error_payload["summary"],
                str(exc),
            )
        )
        emit_stage_status(run_id, stage, "failed", error_payload["summary"])
        _safe_upload(run_id, stage, result_path)
        return error_payload
    finally:
        if container is not None:
            try:
                container.remove(force=True)
            except Exception:
                pass


def merge_stage_results(run_id: str, stage_results: list[dict]) -> dict:
    all_findings: list[dict] = []
    stage_summaries: dict[str, dict] = {}

    for result in stage_results:
        if not isinstance(result, dict):
            continue
        stage = result.get("stage", "unknown")
        stage_summaries[stage] = {
            "status": result.get("status", "failed"),
            "gate_impact": result.get("gate_impact", "block"),
            "summary": result.get("summary", {"total": 0, "passed": 0, "failed": 0, "skipped": 0}),
            "metrics": result.get("metrics", {}),
            "tool": result.get("tool", stage),
            "tool_version": result.get("tool_version"),
            "started_at": result.get("started_at"),
            "completed_at": result.get("completed_at"),
        }
        for finding in result.get("findings", []):
            item = dict(finding)
            item["stage"] = stage
            item["run_id"] = run_id
            all_findings.append(item)

    severity_order = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}
    all_findings.sort(key=lambda finding: severity_order.get(finding.get("severity", "info"), 5))

    return {
        "run_id": run_id,
        "generated_at": now_iso(),
        "stages": stage_summaries,
        "findings": all_findings,
        "totals": {
            "findings": len(all_findings),
            "critical": sum(1 for item in all_findings if item.get("severity") == "critical"),
            "high": sum(1 for item in all_findings if item.get("severity") == "high"),
            "medium": sum(1 for item in all_findings if item.get("severity") == "medium"),
            "low": sum(1 for item in all_findings if item.get("severity") == "low"),
        },
    }


def _escalate(current: str, new: str) -> str:
    order = {"PASS": 0, "WARN": 1, "BLOCK": 2}
    return new if order[new] > order[current] else current


def evaluate_gate(merged_summary: dict, config: dict) -> dict:
    decision = "PASS"
    reasons: list[str] = []
    stage_decisions: dict[str, str] = {}

    findings = merged_summary.get("findings", [])
    stages = merged_summary.get("stages", {})

    if "playwright" in stages:
        pw_critical = [
            finding
            for finding in findings
            if finding.get("stage") == "playwright" and finding.get("severity") in ("critical", "high")
        ]
        if pw_critical and config.get("playwright_gate_impact", "block_on_critical") == "block_on_critical":
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"Playwright: {len(pw_critical)} critical/high failures")
            stage_decisions["playwright"] = "BLOCK"
        else:
            stage_decisions["playwright"] = "PASS"

    if "k6" in stages:
        metrics = stages["k6"].get("metrics", {})
        p95 = metrics.get("p95_ms", 0)
        error_rate = metrics.get("error_rate", 0)
        if p95 > config.get("k6_p95_block_ms", 4000) or error_rate > config.get("k6_error_rate_block", 0.01):
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"k6: p95={p95}ms, error_rate={error_rate:.2%}")
            stage_decisions["k6"] = "BLOCK"
        elif p95 > config.get("k6_p95_warn_ms", 2000):
            decision = _escalate(decision, "WARN")
            reasons.append(f"k6: p95={p95}ms exceeds warn threshold")
            stage_decisions["k6"] = "WARN"
        else:
            stage_decisions["k6"] = "PASS"

    if "zap" in stages:
        zap_high = [
            finding
            for finding in findings
            if finding.get("stage") == "zap" and finding.get("severity") in ("critical", "high")
        ]
        zap_med = [
            finding
            for finding in findings
            if finding.get("stage") == "zap" and finding.get("severity") == "medium"
        ]
        if zap_high and bool(config.get("zap_high_block", True)):
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"ZAP: {len(zap_high)} high/critical security findings")
            stage_decisions["zap"] = "BLOCK"
        elif zap_med and bool(config.get("zap_medium_warn", True)):
            decision = _escalate(decision, "WARN")
            stage_decisions["zap"] = "WARN"
        else:
            stage_decisions["zap"] = "PASS"

    return {
        "run_id": merged_summary.get("run_id"),
        "decision": decision,
        "reasons": reasons,
        "stage_decisions": stage_decisions,
        "evaluated_at": now_iso(),
        "policy_snapshot": {
            "playwright_gate_impact": config.get("playwright_gate_impact"),
            "k6_p95_warn_ms": config.get("k6_p95_warn_ms"),
            "k6_p95_block_ms": config.get("k6_p95_block_ms"),
            "k6_error_rate_block": config.get("k6_error_rate_block"),
            "zap_high_block": config.get("zap_high_block"),
            "zap_medium_warn": config.get("zap_medium_warn"),
        },
    }


def render_report_html(merged_summary: dict, gate_result: dict) -> str:
    return (
        "<html><body>"
        f"<h1>QUBE Report - {merged_summary.get('run_id')}</h1>"
        f"<p>Decision: {gate_result.get('decision', 'UNKNOWN')}</p>"
        f"<pre>{json.dumps(merged_summary, indent=2)}</pre>"
        "</body></html>"
    )
