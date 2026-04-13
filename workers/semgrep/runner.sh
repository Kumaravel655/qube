#!/bin/sh
set -u

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

OUTPUT_DIR="${OUTPUT_DIR:-/artifacts}"
RUN_ID="${RUN_ID:-run_placeholder}"
SEMGREP_CONFIG="${SEMGREP_CONFIG:-auto}"
SEMGREP_GATE_IMPACT="${SEMGREP_GATE_IMPACT:-warn_on_error}"

RAW_JSON="$OUTPUT_DIR/semgrep_raw.json"
RESULT_JSON="$OUTPUT_DIR/semgrep_result.json"

mkdir -p "$OUTPUT_DIR"

TOOL_VERSION="$(semgrep --version 2>/dev/null | head -n1)"
[ -z "$TOOL_VERSION" ] && TOOL_VERSION="unknown"

EXEC_ERROR=""

if [ -d "/repo" ]; then
  semgrep --json --config "$SEMGREP_CONFIG" /repo > "$RAW_JSON" 2>/tmp/semgrep_stderr.log || true
else
  EXEC_ERROR="/repo mount not available"
fi

if [ ! -f "$RAW_JSON" ] && [ -z "$EXEC_ERROR" ]; then
  EXEC_ERROR="Semgrep did not generate JSON output"
fi

if command -v python3 >/dev/null 2>&1; then
RUN_ID="$RUN_ID" \
RAW_JSON="$RAW_JSON" \
RESULT_JSON="$RESULT_JSON" \
TOOL_VERSION="$TOOL_VERSION" \
STARTED_AT="$STARTED_AT" \
EXEC_ERROR="$EXEC_ERROR" \
SEMGREP_GATE_IMPACT="$SEMGREP_GATE_IMPACT" \
python3 - <<'PY'
import json
import os
from datetime import datetime, timezone


def norm_severity(value: str | None) -> str:
  item = (value or "INFO").strip().lower()
  if item in {"critical", "high", "medium", "low", "info"}:
    return item
  return "info"


run_id = os.getenv("RUN_ID", "run_placeholder")
raw_path = os.getenv("RAW_JSON", "/artifacts/semgrep_raw.json")
result_path = os.getenv("RESULT_JSON", "/artifacts/semgrep_result.json")
started_at = os.getenv("STARTED_AT") or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
completed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
tool_version = os.getenv("TOOL_VERSION", "unknown")
gate_mode = os.getenv("SEMGREP_GATE_IMPACT", "warn_on_error")
exec_error = os.getenv("EXEC_ERROR", "")

findings = []

if not exec_error and os.path.exists(raw_path):
  try:
    payload = json.load(open(raw_path, "r", encoding="utf-8"))
  except Exception as exc:
    exec_error = f"Could not parse semgrep output: {exc}"
    payload = {}

  for entry in payload.get("results", []):
    extra = entry.get("extra", {})
    findings.append(
      {
        "id": f"f_{len(findings) + 1:03d}",
        "title": entry.get("check_id", "Semgrep finding"),
        "severity": norm_severity(extra.get("severity")),
        "category": "security",
        "file": entry.get("path"),
        "line": (entry.get("start") or {}).get("line"),
        "error_message": str(extra.get("message", ""))[:500] or None,
        "evidence": {
          "metadata": extra.get("metadata", {}),
        },
        "screenshot_path": None,
        "cwe": None,
        "cvss": None,
      }
    )
elif not exec_error:
  exec_error = "Semgrep output missing"

status = "passed"
gate_impact = "pass"

if exec_error:
  status = "failed"
  gate_impact = "block"
  findings.insert(
    0,
    {
      "id": "f_000",
      "title": "Semgrep execution error",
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
elif findings:
  status = "failed"
  gate_impact = "warn" if gate_mode == "warn_on_error" else "block"

total = len(findings)
failed = total if status == "failed" else 0
passed = 0 if failed else total

if exec_error:
  total = max(total, 1)
  failed = max(failed, 1)
  passed = 0

result = {
  "stage": "semgrep",
  "run_id": run_id,
  "tool": "semgrep",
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
    "findings": len(findings),
  },
  "artifacts": ["semgrep_result.json", "semgrep_raw.json"],
}

with open(result_path, "w", encoding="utf-8") as handle:
  json.dump(result, handle, indent=2)
PY
else
  PARSER_ERROR="$EXEC_ERROR"
  if [ -z "$PARSER_ERROR" ]; then
    PARSER_ERROR="python3 is required to parse semgrep JSON output"
  fi

  ESCAPED_ERROR="$(printf '%s' "$PARSER_ERROR" | sed 's/\\/\\\\/g; s/"/\\"/g')"
  COMPLETED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

  ARTIFACTS='["semgrep_result.json"]'
  if [ -f "$RAW_JSON" ]; then
    ARTIFACTS='["semgrep_result.json", "semgrep_raw.json"]'
  fi

  cat > "$RESULT_JSON" <<EOF
{
  "stage": "semgrep",
  "run_id": "${RUN_ID}",
  "tool": "semgrep",
  "tool_version": "${TOOL_VERSION}",
  "started_at": "${STARTED_AT}",
  "completed_at": "${COMPLETED_AT}",
  "status": "failed",
  "gate_impact": "block",
  "summary": {"total": 1, "passed": 0, "failed": 1, "skipped": 0},
  "findings": [{
    "id": "f_000",
    "title": "Semgrep parser unavailable",
    "severity": "high",
    "category": "quality",
    "file": null,
    "line": null,
    "error_message": "${ESCAPED_ERROR}",
    "evidence": null,
    "screenshot_path": null,
    "cwe": null,
    "cvss": null
  }],
  "metrics": {},
  "artifacts": ${ARTIFACTS}
}
EOF
fi

exit 0
