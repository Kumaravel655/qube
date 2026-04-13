#!/bin/sh
set -u

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

OUTPUT_DIR="${OUTPUT_DIR:-/artifacts}"
RUN_ID="${RUN_ID:-run_placeholder}"
TRIVY_TARGET="${TRIVY_TARGET:-/repo}"
TRIVY_CRITICAL_BLOCK="${TRIVY_CRITICAL_BLOCK:-true}"

RAW_JSON="$OUTPUT_DIR/trivy_raw.json"
RESULT_JSON="$OUTPUT_DIR/trivy_result.json"

mkdir -p "$OUTPUT_DIR"

TOOL_VERSION="$(trivy --version 2>/dev/null | head -n1 | awk '{print $2}')"
[ -z "$TOOL_VERSION" ] && TOOL_VERSION="unknown"

EXEC_ERROR=""

if [ ! -e "$TRIVY_TARGET" ]; then
  EXEC_ERROR="Trivy target not found: $TRIVY_TARGET"
else
  trivy fs --format json --output "$RAW_JSON" "$TRIVY_TARGET" >/tmp/trivy_stdout.log 2>/tmp/trivy_stderr.log || true
fi

CRITICAL_COUNT=0
HIGH_COUNT=0
MEDIUM_COUNT=0

if [ -f "$RAW_JSON" ]; then
  CRITICAL_COUNT="$(grep -o '"Severity":"CRITICAL"' "$RAW_JSON" | wc -l | tr -d ' ' || echo 0)"
  HIGH_COUNT="$(grep -o '"Severity":"HIGH"' "$RAW_JSON" | wc -l | tr -d ' ' || echo 0)"
  MEDIUM_COUNT="$(grep -o '"Severity":"MEDIUM"' "$RAW_JSON" | wc -l | tr -d ' ' || echo 0)"
elif [ -z "$EXEC_ERROR" ]; then
  EXEC_ERROR="Trivy did not generate JSON output"
fi

CRIT_BLOCK_NORM="$(echo "$TRIVY_CRITICAL_BLOCK" | tr '[:upper:]' '[:lower:]')"

STATUS="passed"
GATE_IMPACT="pass"
TOTAL=$((CRITICAL_COUNT + HIGH_COUNT + MEDIUM_COUNT))
FAILED=0
PASSED=$TOTAL
FINDINGS='[]'

if [ -n "$EXEC_ERROR" ]; then
  ESCAPED_ERROR="$(printf '%s' "$EXEC_ERROR" | sed 's/\\/\\\\/g; s/"/\\"/g')"
  STATUS="failed"
  GATE_IMPACT="block"
  TOTAL=1
  FAILED=1
  PASSED=0
  FINDINGS="$(cat <<EOF
[{"id":"f_000","title":"Trivy execution error","severity":"high","category":"quality","file":null,"line":null,"error_message":"$ESCAPED_ERROR","evidence":null,"screenshot_path":null,"cwe":null,"cvss":null}]
EOF
)"
elif [ "$CRITICAL_COUNT" -gt 0 ] && { [ "$CRIT_BLOCK_NORM" = "true" ] || [ "$CRIT_BLOCK_NORM" = "1" ] || [ "$CRIT_BLOCK_NORM" = "yes" ]; }; then
  STATUS="failed"
  GATE_IMPACT="block"
  FAILED=$CRITICAL_COUNT
  PASSED=$((TOTAL - FAILED))
  FINDINGS="$(cat <<EOF
[{"id":"f_001","title":"Critical vulnerabilities found","severity":"critical","category":"security","file":null,"line":null,"error_message":"critical=$CRITICAL_COUNT high=$HIGH_COUNT medium=$MEDIUM_COUNT","evidence":{"critical":$CRITICAL_COUNT,"high":$HIGH_COUNT,"medium":$MEDIUM_COUNT},"screenshot_path":null,"cwe":null,"cvss":null}]
EOF
)"
elif [ "$TOTAL" -gt 0 ]; then
  STATUS="failed"
  GATE_IMPACT="warn"
  FAILED=$TOTAL
  PASSED=0
  FINDINGS="$(cat <<EOF
[{"id":"f_001","title":"Vulnerabilities found","severity":"high","category":"security","file":null,"line":null,"error_message":"critical=$CRITICAL_COUNT high=$HIGH_COUNT medium=$MEDIUM_COUNT","evidence":{"critical":$CRITICAL_COUNT,"high":$HIGH_COUNT,"medium":$MEDIUM_COUNT},"screenshot_path":null,"cwe":null,"cvss":null}]
EOF
)"
fi

COMPLETED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

ARTIFACTS='["trivy_result.json"]'
if [ -f "$RAW_JSON" ]; then
  ARTIFACTS='["trivy_result.json", "trivy_raw.json"]'
fi

cat > "$RESULT_JSON" <<EOF
{
  "stage": "trivy",
  "run_id": "${RUN_ID}",
  "tool": "trivy",
  "tool_version": "${TOOL_VERSION}",
  "started_at": "${STARTED_AT}",
  "completed_at": "${COMPLETED_AT}",
  "status": "${STATUS}",
  "gate_impact": "${GATE_IMPACT}",
  "summary": {"total": ${TOTAL}, "passed": ${PASSED}, "failed": ${FAILED}, "skipped": 0},
  "findings": ${FINDINGS},
  "metrics": {"critical": ${CRITICAL_COUNT}, "high": ${HIGH_COUNT}, "medium": ${MEDIUM_COUNT}},
  "artifacts": ${ARTIFACTS}
}
EOF

exit 0
