from datetime import datetime, timezone


def merge(run_id: str, stage_results: list[dict]) -> dict:
    all_findings: list[dict] = []
    stage_summaries: dict[str, dict] = {}

    for result in stage_results:
        stage = result.get("stage", "unknown")
        stage_summaries[stage] = {
            "status": result.get("status", "failed"),
            "gate_impact": result.get("gate_impact", "block"),
            "summary": result.get("summary", {}),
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
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "stages": stage_summaries,
        "findings": all_findings,
        "totals": {
            "findings": len(all_findings),
            "critical": sum(1 for f in all_findings if f.get("severity") == "critical"),
            "high": sum(1 for f in all_findings if f.get("severity") == "high"),
            "medium": sum(1 for f in all_findings if f.get("severity") == "medium"),
            "low": sum(1 for f in all_findings if f.get("severity") == "low"),
        },
    }
