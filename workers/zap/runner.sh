#!/bin/sh
set -u

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

OUTPUT_DIR="${OUTPUT_DIR:-/artifacts}"
RUN_ID="${RUN_ID:-run_placeholder}"
TARGET_URL="${TARGET_URL:-}"
ZAP_SCAN_TYPE="${ZAP_SCAN_TYPE:-active}"
ZAP_HIGH_BLOCK="${ZAP_HIGH_BLOCK:-true}"
ZAP_MEDIUM_WARN="${ZAP_MEDIUM_WARN:-true}"

ZAP_REPORT="$OUTPUT_DIR/zap_report.json"
RESULT_JSON="$OUTPUT_DIR/zap_result.json"

mkdir -p "$OUTPUT_DIR"

TOOL_VERSION="$(/zap/zap.sh -version 2>/dev/null | head -n1 | awk '{print $2}')"
[ -z "$TOOL_VERSION" ] && TOOL_VERSION="unknown"

EXEC_ERROR=""

if [ -z "$TARGET_URL" ]; then
  EXEC_ERROR="TARGET_URL is required"
else
  if [ "$ZAP_SCAN_TYPE" = "passive" ] || [ "$ZAP_SCAN_TYPE" = "spider" ]; then
  /zap/zap-baseline.py -t "$TARGET_URL" -J "$ZAP_REPORT" -r "$OUTPUT_DIR/zap_report.html" -m 2 >/tmp/zap_stdout.log 2>/tmp/zap_stderr.log || true
  else
  /zap/zap-full-scan.py -t "$TARGET_URL" -J "$ZAP_REPORT" -r "$OUTPUT_DIR/zap_report.html" -m 1 >/tmp/zap_stdout.log 2>/tmp/zap_stderr.log || true
  fi
fi

if command -v python3 >/dev/null 2>&1; then
  RUN_ID="$RUN_ID" \
  ZAP_REPORT="$ZAP_REPORT" \
  RESULT_JSON="$RESULT_JSON" \
  TOOL_VERSION="$TOOL_VERSION" \
  STARTED_AT="$STARTED_AT" \
  EXEC_ERROR="$EXEC_ERROR" \
  ZAP_HIGH_BLOCK="$ZAP_HIGH_BLOCK" \
  ZAP_MEDIUM_WARN="$ZAP_MEDIUM_WARN" \
  python3 - <<'PY'
import json
import os
from datetime import datetime, timezone


def bool_env(name: str, default: bool) -> bool:
  value = os.getenv(name)
  if value is None:
    return default
  return value.strip().lower() in {"1", "true", "yes", "on"}


run_id = os.getenv("RUN_ID", "run_placeholder")
report_path = os.getenv("ZAP_REPORT", "/artifacts/zap_report.json")
result_path = os.getenv("RESULT_JSON", "/artifacts/zap_result.json")
tool_version = os.getenv("TOOL_VERSION", "unknown")
started_at = os.getenv("STARTED_AT") or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
completed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
exec_error = os.getenv("EXEC_ERROR", "")

high_block = bool_env("ZAP_HIGH_BLOCK", True)
medium_warn = bool_env("ZAP_MEDIUM_WARN", True)

findings = []
high_count = 0
medium_count = 0
low_count = 0
info_count = 0

if not exec_error and os.path.exists(report_path):
  try:
    report = json.load(open(report_path, "r", encoding="utf-8"))
  except Exception as exc:
    exec_error = f"Could not parse ZAP report: {exc}"
    report = {}

  for site in report.get("site", []):
    for alert in site.get("alerts", []):
      risk = str(alert.get("riskcode", "0"))
      if risk == "3":
        severity = "high"
        high_count += 1
      elif risk == "2":
        severity = "medium"
        medium_count += 1
      elif risk == "1":
        severity = "low"
        low_count += 1
      else:
        severity = "info"
        info_count += 1

      instances = alert.get("instances", [])
      first_instance = instances[0] if instances else {}

      findings.append(
        {
          "id": f"f_{len(findings) + 1:03d}",
          "title": alert.get("name", "ZAP finding"),
          "severity": severity,
          "category": "security",
          "file": None,
          "line": None,
          "error_message": str(alert.get("desc", ""))[:500] or None,
          "evidence": {
            "url": first_instance.get("uri"),
            "risk": alert.get("riskdesc"),
          },
          "screenshot_path": None,
          "cwe": str(alert.get("cweid") or "") or None,
          "cvss": None,
        }
      )
elif not exec_error:
  exec_error = "ZAP report was not generated"

status = "passed"
gate_impact = "pass"

if exec_error:
  status = "failed"
  gate_impact = "block"
  findings.insert(
    0,
    {
      "id": "f_000",
      "title": "ZAP execution error",
      "severity": "high",
      "category": "quality",
      "file": None,
      "line": None,
      "error_message": exec_error[:500],
      "evidence": None,
      "screenshot_path": None,
      "cwe": None,
      "cvss": None,
    },
  )
elif high_count > 0 and high_block:
  status = "failed"
  gate_impact = "block"
elif medium_count > 0 and medium_warn:
  status = "passed"
  gate_impact = "warn"

total = high_count + medium_count + low_count + info_count
failed = high_count + medium_count if status == "failed" else high_count
passed = max(total - failed, 0)

if exec_error:
  total = max(total, 1)
  failed = max(failed, 1)
  passed = 0

result = {
  "stage": "zap",
  "run_id": run_id,
  "tool": "zap",
  "tool_version": tool_version,
  "started_at": started_at,
  "completed_at": completed_at,
  "status": status,
  "gate_impact": gate_impact,
  "summary": {
    "total": total,
    "passed": passed,
    "failed": failed,
    "skipped": 0,
  },
  "findings": findings,
  "metrics": {
    "high": high_count,
    "medium": medium_count,
    "low": low_count,
    "info": info_count,
  },
  "artifacts": ["zap_result.json", "zap_report.json", "zap_report.html"],
}

with open(result_path, "w", encoding="utf-8") as handle:
  json.dump(result, handle, indent=2)
PY
else
  COMPLETED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  cat > "$RESULT_JSON" <<EOF
{
  "stage": "zap",
  "run_id": "${RUN_ID}",
  "tool": "zap",
  "tool_version": "${TOOL_VERSION}",
  "started_at": "${STARTED_AT}",
  "completed_at": "${COMPLETED_AT}",
  "status": "failed",
  "gate_impact": "block",
  "summary": {"total": 1, "passed": 0, "failed": 1, "skipped": 0},
  "findings": [{
  "id": "f_000",
  "title": "ZAP parser unavailable",
  "severity": "high",
  "category": "quality",
  "file": null,
  "line": null,
  "error_message": "python3 is required to parse zap_report.json",
  "evidence": null,
  "screenshot_path": null,
  "cwe": null,
  "cvss": null
  }],
  "metrics": {},
  "artifacts": ["zap_result.json"]
}
EOF
fi

exit 0
