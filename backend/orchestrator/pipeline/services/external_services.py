from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType


BASE_DIR = Path(__file__).resolve().parents[3]
REPORT_SVC_DIR = BASE_DIR / "report-svc"
GITHUB_SVC_DIR = BASE_DIR / "github-svc"


def _load_module(name: str, module_path: Path) -> ModuleType:
    if not module_path.exists():
        raise ImportError(f"Missing service module: {module_path}")

    spec = importlib.util.spec_from_file_location(name, module_path)
    if spec is None or spec.loader is None:
        raise ImportError(f"Unable to load module spec for: {module_path}")

    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


_report_merger = _load_module("qube_report_merger", REPORT_SVC_DIR / "merger.py")
_report_gate_engine = _load_module("qube_report_gate_engine", REPORT_SVC_DIR / "gate_engine.py")
_report_renderer = _load_module("qube_report_renderer", REPORT_SVC_DIR / "html_renderer.py")
_report_notification = _load_module("qube_report_notification", REPORT_SVC_DIR / "notification.py")

_github_clone = _load_module("qube_github_clone", GITHUB_SVC_DIR / "clone.py")
_github_status = _load_module("qube_github_status", GITHUB_SVC_DIR / "status.py")


def merge_stage_results(run_id: str, stage_results: list[dict]) -> dict:
    return _report_merger.merge(run_id, stage_results)


def evaluate_gate(merged_summary: dict, config: dict | object) -> dict:
    return _report_gate_engine.evaluate(merged_summary, config)


def render_report_html(merged_summary: dict, gate_decision: dict | None = None) -> str:
    return _report_renderer.render_html(merged_summary, gate_decision)


def send_slack_notification(webhook_url: str, run_id: str, gate_result: dict, run_meta: dict) -> None:
    _report_notification.send_slack(webhook_url, run_id, gate_result, run_meta)


def sync_repository(token: str | None, org: str, repo: str, branch: str, sha: str, destination: str) -> dict:
    syncer = _github_clone.GitHubRepoSync(token)
    return syncer.sync_repo(org=org, repo=repo, branch=branch, sha=sha, dest=destination)


def post_commit_status(
    token: str,
    org: str,
    repo: str,
    sha: str,
    decision: str,
    run_id: str,
    target_url: str,
) -> dict:
    return _github_status.post_commit_status_sync(
        token=token,
        org=org,
        repo=repo,
        sha=sha,
        decision=decision,
        run_id=run_id,
        target_url=target_url,
    )
