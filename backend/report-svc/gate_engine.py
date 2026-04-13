from datetime import datetime, timezone


def _cfg(config: dict | object, key: str, default):
    if isinstance(config, dict):
        return config.get(key, default)
    return getattr(config, key, default)


def _escalate(current: str, new: str) -> str:
    order = {"PASS": 0, "WARN": 1, "BLOCK": 2}
    return new if order[new] > order[current] else current


def evaluate(merged_summary: dict, config: dict | object) -> dict:
    decision = "PASS"
    reasons: list[str] = []
    stage_decisions: dict[str, str] = {}

    findings = merged_summary.get("findings", [])
    stages = merged_summary.get("stages", {})

    if "playwright" in stages:
        critical_failures = [
            f for f in findings
            if f.get("stage") == "playwright" and f.get("severity") in ("critical", "high")
        ]
        if critical_failures and _cfg(config, "playwright_gate_impact", "block_on_critical") == "block_on_critical":
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"Playwright: {len(critical_failures)} critical/high failures")
            stage_decisions["playwright"] = "BLOCK"
        elif stages["playwright"].get("summary", {}).get("failed", 0) > 0:
            decision = _escalate(decision, "WARN")
            stage_decisions["playwright"] = "WARN"
        else:
            stage_decisions["playwright"] = "PASS"

    if "k6" in stages:
        k6 = stages["k6"]
        p95 = k6.get("metrics", {}).get("p95_ms", 0)
        err = k6.get("metrics", {}).get("error_rate", 0)
        if p95 > _cfg(config, "k6_p95_block_ms", 4000) or err > _cfg(config, "k6_error_rate_block", 0.01):
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"k6: p95={p95}ms, error_rate={err:.2%}")
            stage_decisions["k6"] = "BLOCK"
        elif p95 > _cfg(config, "k6_p95_warn_ms", 2000):
            decision = _escalate(decision, "WARN")
            reasons.append(f"k6: p95={p95}ms exceeds warn threshold")
            stage_decisions["k6"] = "WARN"
        else:
            stage_decisions["k6"] = "PASS"

    if "zap" in stages:
        sec_high = [
            f for f in findings
            if f.get("stage") == "zap" and f.get("severity") in ("critical", "high")
        ]
        sec_med = [
            f for f in findings
            if f.get("stage") == "zap" and f.get("severity") == "medium"
        ]
        if sec_high and _cfg(config, "zap_high_block", True):
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"ZAP: {len(sec_high)} high/critical security findings")
            stage_decisions["zap"] = "BLOCK"
        elif sec_med and _cfg(config, "zap_medium_warn", True):
            decision = _escalate(decision, "WARN")
            stage_decisions["zap"] = "WARN"
        else:
            stage_decisions["zap"] = "PASS"

    if "newman" in stages:
        failures = stages["newman"].get("summary", {}).get("failed", 0)
        if failures > 0 and _cfg(config, "newman_gate_impact", "warn_on_failure") == "block_on_failure":
            decision = _escalate(decision, "BLOCK")
            stage_decisions["newman"] = "BLOCK"
            reasons.append(f"Newman: {failures} request failures")
        elif failures > 0:
            decision = _escalate(decision, "WARN")
            stage_decisions["newman"] = "WARN"
        else:
            stage_decisions["newman"] = "PASS"

    if "trivy" in stages:
        crit = [f for f in findings if f.get("stage") == "trivy" and f.get("severity") == "critical"]
        if crit and _cfg(config, "trivy_critical_block", True):
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"Trivy: {len(crit)} critical vulnerabilities")
            stage_decisions["trivy"] = "BLOCK"
        else:
            stage_decisions["trivy"] = "PASS"

    if "semgrep" in stages:
        semgrep_hits = [f for f in findings if f.get("stage") == "semgrep"]
        if semgrep_hits and _cfg(config, "semgrep_gate_impact", "warn_on_error") == "warn_on_error":
            decision = _escalate(decision, "WARN")
            stage_decisions["semgrep"] = "WARN"
            reasons.append(f"Semgrep: {len(semgrep_hits)} findings")
        else:
            stage_decisions["semgrep"] = "PASS"

    policy_snapshot = {}
    for key in [
        "playwright_gate_impact",
        "k6_p95_warn_ms",
        "k6_p95_block_ms",
        "k6_error_rate_block",
        "zap_high_block",
        "zap_medium_warn",
        "newman_gate_impact",
        "trivy_critical_block",
        "semgrep_gate_impact",
    ]:
        policy_snapshot[key] = _cfg(config, key, None)

    return {
        "run_id": merged_summary.get("run_id"),
        "decision": decision,
        "reasons": reasons,
        "stage_decisions": stage_decisions,
        "evaluated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "policy_snapshot": policy_snapshot,
    }
