import json
import os
from celery_app import celery_app
from pipeline.services.external_services import evaluate_gate, post_commit_status, send_slack_notification
from pipeline.tasks.common import (
    emit_log,
    get_github_token,
    get_run_snapshot,
    set_run_completed,
    set_run_failed,
)
from shared.events import publish_event
from shared.settings import settings
from shared.storage import storage_client


def _should_notify(run_config: dict, decision: str) -> bool:
    if decision == "BLOCK":
        return bool(run_config.get("notify_on_block", True))
    if decision == "WARN":
        return bool(run_config.get("notify_on_warn", False))
    return False


def _report_url(project_id: str | None, run_id: str) -> str:
    base = settings.QUBE_BASE_URL.rstrip("/")
    if project_id:
        return f"{base}/dashboard/{project_id}/runs/{run_id}/report"
    return f"{base}/dashboard/runs/{run_id}/report"


@celery_app.task(bind=True, name="pipeline.tasks.finalize_gate.finalize_gate")
def finalize_gate(self, merged_summary: dict, run_id: str) -> dict:
    try:
        snapshot = get_run_snapshot(run_id)
        run_config = snapshot.get("stages_config") or {}
        gate = evaluate_gate(merged_summary, run_config)

        os.makedirs(f"/artifacts/{run_id}", exist_ok=True)
        gate_path = f"/artifacts/{run_id}/gate_decision.json"
        with open(gate_path, "w", encoding="utf-8") as handle:
            json.dump(gate, handle, indent=2)

        try:
            storage_client.upload_file(f"{run_id}/gate_decision.json", gate_path, content_type="application/json")
        except Exception:
            emit_log(run_id, "gate", "MinIO upload skipped due to storage error")

        publish_event(
            run_id,
            {
                "type": "gate_update",
                "data": {
                    "decision": gate["decision"],
                    "reasons": gate.get("reasons", []),
                    "stage_decisions": gate.get("stage_decisions", {}),
                },
            },
        )

        source_type = str(snapshot.get("source_type") or "github").lower()

        if source_type == "github" and bool(run_config.get("github_post_status", True)):
            token = get_github_token()
            github_org = snapshot.get("github_org")
            github_repo = snapshot.get("github_repo")
            commit_sha = snapshot.get("commit_sha")
            if token and github_org and github_repo and commit_sha:
                try:
                    post_commit_status(
                        token=token,
                        org=github_org,
                        repo=github_repo,
                        sha=commit_sha,
                        decision=gate["decision"],
                        run_id=run_id,
                        target_url=_report_url(str(snapshot.get("project_id") or ""), run_id),
                    )
                    emit_log(run_id, "gate", "GitHub commit status published")
                except Exception as exc:
                    emit_log(run_id, "gate", f"GitHub status publish failed: {exc}")
            else:
                emit_log(run_id, "gate", "GitHub status skipped: missing token or repository metadata")
        elif source_type != "github":
            emit_log(run_id, "gate", "GitHub status skipped: project uses non-GitHub source")

        slack_webhook = run_config.get("slack_webhook_url")
        if slack_webhook and _should_notify(run_config, gate["decision"]):
            try:
                send_slack_notification(
                    webhook_url=slack_webhook,
                    run_id=run_id,
                    gate_result=gate,
                    run_meta={
                        "branch": snapshot.get("branch"),
                        "commit_sha": snapshot.get("commit_sha"),
                        "actor": snapshot.get("actor"),
                    },
                )
                emit_log(run_id, "gate", "Slack notification sent")
            except Exception as exc:
                emit_log(run_id, "gate", f"Slack notification failed: {exc}")

        set_run_completed(run_id, gate["decision"])

        publish_event(
            run_id,
            {
                "type": "run_complete",
                "status": "completed",
                "gate_decision": gate["decision"],
            },
        )
        return gate
    except Exception as exc:
        emit_log(run_id, "gate", f"Finalize gate failed: {exc}")
        set_run_failed(run_id)
        publish_event(run_id, {"type": "run_complete", "status": "failed", "gate_decision": "BLOCK"})
        raise
