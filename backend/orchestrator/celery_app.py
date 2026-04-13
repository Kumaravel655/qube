from celery import Celery
from shared.settings import settings

celery_app = Celery(
    "qube",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=[
        "pipeline.dag",
        "pipeline.tasks.sync_github",
        "pipeline.tasks.run_playwright",
        "pipeline.tasks.run_k6",
        "pipeline.tasks.run_zap",
        "pipeline.tasks.run_newman",
        "pipeline.tasks.run_artillery",
        "pipeline.tasks.run_lighthouse",
        "pipeline.tasks.run_trivy",
        "pipeline.tasks.run_semgrep",
        "pipeline.tasks.merge_report",
        "pipeline.tasks.finalize_gate",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={
        "pipeline.tasks.sync_github.*": {"queue": "git"},
        "pipeline.tasks.run_*": {"queue": "runners"},
        "pipeline.tasks.merge_report.*": {"queue": "report"},
        "pipeline.tasks.finalize_gate.*": {"queue": "report"},
    },
)
