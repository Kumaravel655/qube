from celery import chain, group
from celery_app import celery_app
from pipeline.tasks.common import get_enabled_stages_for_run
from pipeline.tasks.finalize_gate import finalize_gate
from pipeline.tasks.merge_report import merge_report
from pipeline.tasks.run_artillery import run_artillery
from pipeline.tasks.run_k6 import run_k6
from pipeline.tasks.run_lighthouse import run_lighthouse
from pipeline.tasks.run_newman import run_newman
from pipeline.tasks.run_playwright import run_playwright
from pipeline.tasks.run_semgrep import run_semgrep
from pipeline.tasks.run_trivy import run_trivy
from pipeline.tasks.run_zap import run_zap
from pipeline.tasks.sync_github import sync_github


STAGE_TASKS = {
    "playwright": run_playwright,
    "k6": run_k6,
    "zap": run_zap,
    "newman": run_newman,
    "artillery": run_artillery,
    "lighthouse": run_lighthouse,
    "trivy": run_trivy,
    "semgrep": run_semgrep,
}


@celery_app.task(bind=True, name="pipeline.dag.run_pipeline")
def run_pipeline(self, run_id: str, project_id: str):
    enabled_stages = get_enabled_stages_for_run(run_id)
    signatures = [
        STAGE_TASKS[stage].si(run_id, project_id)
        for stage in enabled_stages
        if stage in STAGE_TASKS
    ]

    if signatures:
        pipeline = chain(
            sync_github.si(run_id, project_id),
            group(signatures),
            merge_report.s(run_id),
            finalize_gate.s(run_id),
        )
    else:
        pipeline = chain(
            sync_github.si(run_id, project_id),
            merge_report.si([], run_id),
            finalize_gate.s(run_id),
        )

    pipeline.apply_async()
    return {
        "run_id": run_id,
        "project_id": project_id,
        "enabled_stages": enabled_stages,
        "status": "queued",
    }
