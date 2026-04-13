from celery_app import celery_app
from pipeline.tasks.common import run_stage_task


@celery_app.task(bind=True, name="pipeline.tasks.run_newman.run_newman")
def run_newman(self, run_id: str, project_id: str) -> dict:
    return run_stage_task(run_id, project_id, "newman")
