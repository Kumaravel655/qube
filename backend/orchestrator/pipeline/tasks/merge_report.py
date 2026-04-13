import json
import os
from celery_app import celery_app
from pipeline.services.external_services import merge_stage_results, render_report_html
from pipeline.tasks.common import (
    emit_log,
    set_run_failed,
)
from shared.storage import storage_client


@celery_app.task(bind=True, name="pipeline.tasks.merge_report.merge_report")
def merge_report(self, stage_results: list[dict], run_id: str) -> dict:
    try:
        merged = merge_stage_results(run_id, stage_results or [])

        os.makedirs(f"/artifacts/{run_id}", exist_ok=True)
        merged_path = f"/artifacts/{run_id}/merged_summary.json"
        with open(merged_path, "w", encoding="utf-8") as handle:
            json.dump(merged, handle, indent=2)

        html = render_report_html(merged, {"decision": "PENDING"})
        html_path = f"/artifacts/{run_id}/report.html"
        with open(html_path, "w", encoding="utf-8") as handle:
            handle.write(html)

        try:
            storage_client.upload_file(f"{run_id}/merged_summary.json", merged_path, content_type="application/json")
            storage_client.upload_file(f"{run_id}/report.html", html_path, content_type="text/html")
        except Exception:
            emit_log(run_id, "report", "MinIO upload skipped due to storage error")

        emit_log(run_id, "report", "Merged summary and HTML report generated")
        return merged
    except Exception as exc:
        emit_log(run_id, "report", f"Merge report failed: {exc}")
        set_run_failed(run_id)
        raise
