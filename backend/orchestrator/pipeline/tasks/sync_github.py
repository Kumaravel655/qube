import os
from pathlib import Path

from celery_app import celery_app
from pipeline.services.external_services import sync_repository
from pipeline.tasks.common import emit_log, get_github_token, get_run_snapshot, set_run_failed, set_run_running
from shared.events import publish_event
from shared.settings import settings

REPO_ROOT = Path(settings.REPO_ROOT)


@celery_app.task(bind=True, name="pipeline.tasks.sync_github.sync_github")
def sync_github(self, run_id: str, project_id: str) -> dict:
    repo_dir = REPO_ROOT / project_id

    snapshot = get_run_snapshot(run_id)
    source_type = str(snapshot.get("source_type") or "github").lower()
    source_ref = str(snapshot.get("source_ref") or "").strip()
    github_org = snapshot.get("github_org")
    github_repo = snapshot.get("github_repo")
    branch = snapshot.get("branch")
    commit_sha = snapshot.get("commit_sha")
    token = get_github_token()

    set_run_running(run_id)
    publish_event(run_id, {"type": "run_update", "status": "running"})

    try:
        if source_type == "zip":
            if not repo_dir.exists() or not any(repo_dir.iterdir()):
                raise RuntimeError("ZIP source is missing. Upload and extract a ZIP archive before running pipeline.")

            ref = source_ref or str(commit_sha or "uploaded")
            emit_log(run_id, "sync", f"Using uploaded ZIP source ({ref[:12]})")
            return {
                "repo_path": str(repo_dir),
                "sha": ref,
                "branch": branch or "uploaded",
                "source_type": "zip",
            }

        os.makedirs(repo_dir, exist_ok=True)

        if not github_org or not github_repo:
            raise RuntimeError("Run is missing GitHub repository metadata")
        if not branch or not commit_sha:
            raise RuntimeError("Run is missing branch or commit SHA")

        emit_log(run_id, "sync", f"Sync started for {github_org}/{github_repo} ({branch}@{commit_sha[:7]})")
        result = sync_repository(
            token=token,
            org=github_org,
            repo=github_repo,
            branch=branch,
            sha=commit_sha,
            destination=str(repo_dir),
        )
        emit_log(run_id, "sync", f"Repository synced at {result['sha'][:7]}")
        return {
            "repo_path": result["repo_path"],
            "sha": result["sha"],
            "branch": result["branch"],
        }
    except Exception as exc:
        emit_log(run_id, "sync", f"Sync failed: {exc}")
        set_run_failed(run_id)
        publish_event(run_id, {"type": "run_complete", "status": "failed", "gate_decision": "BLOCK"})
        raise
