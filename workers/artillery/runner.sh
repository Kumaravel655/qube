#!/bin/sh
set -u

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

OUTPUT_DIR="${OUTPUT_DIR:-/artifacts}"
RUN_ID="${RUN_ID:-run_placeholder}"
ARTILLERY_CONFIG="${ARTILLERY_CONFIG:-/repo/tests/load/artillery.yml}"

RAW_JSON="$OUTPUT_DIR/artillery_raw.json"
HTML_REPORT="$OUTPUT_DIR/artillery_report.html"
RESULT_JSON="$OUTPUT_DIR/artillery_result.json"

mkdir -p "$OUTPUT_DIR"

TOOL_VERSION="$(artillery --version 2>/dev/null | head -n1 | awk '{print $NF}')"
[ -z "$TOOL_VERSION" ] && TOOL_VERSION="unknown"

EXEC_ERROR=""

if [ ! -f "$ARTILLERY_CONFIG" ]; then
  EXEC_ERROR="Artillery config not found: $ARTILLERY_CONFIG"
else
  TARGET_URL="${TARGET_URL:-}" artillery run "$ARTILLERY_CONFIG" --output "$RAW_JSON" >/tmp/artillery_stdout.log 2>/tmp/artillery_stderr.log || true

  if [ -f "$RAW_JSON" ]; then
    artillery report --output "$HTML_REPORT" "$RAW_JSON" >/tmp/artillery_report.log 2>&1 || true
  elif [ -z "$EXEC_ERROR" ]; then
    EXEC_ERROR="Artillery did not generate output JSON"
  fi
fi

node /app/parse_artillery.js \
  --raw "$RAW_JSON" \
  --output "$RESULT_JSON" \
  --run-id "$RUN_ID" \
  --started-at "$STARTED_AT" \
  --tool-version "$TOOL_VERSION" \
  --error "$EXEC_ERROR"

exit 0
