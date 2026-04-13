#!/bin/sh
set -u

STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

OUTPUT_DIR="${OUTPUT_DIR:-/artifacts}"
RUN_ID="${RUN_ID:-run_placeholder}"
K6_SCRIPT="${K6_SCRIPT:-/repo/tests/load/main.k6.js}"
K6_VUS="${K6_VUS:-10}"
K6_DURATION="${K6_DURATION:-1m}"
K6_P95_WARN_MS="${K6_P95_WARN_MS:-2000}"
K6_P95_BLOCK_MS="${K6_P95_BLOCK_MS:-4000}"
K6_ERROR_RATE_BLOCK="${K6_ERROR_RATE_BLOCK:-0.01}"

RAW_JSON="$OUTPUT_DIR/k6_raw.json"
SUMMARY_JSON="$OUTPUT_DIR/k6_summary.json"
RESULT_JSON="$OUTPUT_DIR/k6_result.json"

mkdir -p "$OUTPUT_DIR"

TOOL_VERSION="$(k6 version 2>/dev/null | awk '{print $2}')"
[ -z "$TOOL_VERSION" ] && TOOL_VERSION="unknown"

EXEC_ERROR=""

if [ ! -f "$K6_SCRIPT" ]; then
  EXEC_ERROR="k6 script not found: $K6_SCRIPT"
else
  k6 run \
    --vus "$K6_VUS" \
    --duration "$K6_DURATION" \
    --out "json=$RAW_JSON" \
    --summary-export "$SUMMARY_JSON" \
    "$K6_SCRIPT" \
    >/tmp/k6_stdout.log 2>/tmp/k6_stderr.log || true
fi

P95="0"
ERR_RATE="0"
CHECK_PASSED="0"
CHECK_FAILED="0"
RPS="0"
VUS_PEAK="0"

if [ -f "$SUMMARY_JSON" ]; then
  P95="$(jq -r '.metrics.http_req_duration["p(95)"] // 0' "$SUMMARY_JSON" 2>/dev/null || echo 0)"
  ERR_RATE="$(jq -r '.metrics.http_req_failed.rate // 0' "$SUMMARY_JSON" 2>/dev/null || echo 0)"
  CHECK_PASSED="$(jq -r '.metrics.checks.passes // 0' "$SUMMARY_JSON" 2>/dev/null || echo 0)"
  CHECK_FAILED="$(jq -r '.metrics.checks.fails // 0' "$SUMMARY_JSON" 2>/dev/null || echo 0)"
  RPS="$(jq -r '.metrics.http_reqs.rate // 0' "$SUMMARY_JSON" 2>/dev/null || echo 0)"
  VUS_PEAK="$(jq -r '.metrics.vus.max // .metrics.vus.value // 0' "$SUMMARY_JSON" 2>/dev/null || echo 0)"
elif [ -z "$EXEC_ERROR" ]; then
  EXEC_ERROR="k6 summary file not generated"
fi

TOTAL=$((CHECK_PASSED + CHECK_FAILED))

IS_BLOCK="$(awk -v p95="$P95" -v b="$K6_P95_BLOCK_MS" -v er="$ERR_RATE" -v eb="$K6_ERROR_RATE_BLOCK" 'BEGIN { if (p95 > b || er > eb) print 1; else print 0 }')"
IS_WARN="$(awk -v p95="$P95" -v w="$K6_P95_WARN_MS" 'BEGIN { if (p95 > w) print 1; else print 0 }')"

STATUS="passed"
GATE_IMPACT="pass"
HAS_FINDING=0
FINDING_TITLE=""
FINDING_SEVERITY=""
FINDING_MESSAGE=""

if [ -n "$EXEC_ERROR" ]; then
  STATUS="failed"
  GATE_IMPACT="block"
  HAS_FINDING=1
  FINDING_TITLE="k6 execution error"
  FINDING_SEVERITY="high"
  FINDING_MESSAGE="$EXEC_ERROR"
  TOTAL=1
  CHECK_PASSED=0
  CHECK_FAILED=1
elif [ "$IS_BLOCK" = "1" ]; then
  STATUS="failed"
  GATE_IMPACT="block"
  HAS_FINDING=1
  FINDING_TITLE="k6 threshold block"
  FINDING_SEVERITY="high"
  FINDING_MESSAGE="p95=${P95}ms or error_rate=${ERR_RATE} exceeded block threshold"
elif [ "$IS_WARN" = "1" ]; then
  STATUS="passed"
  GATE_IMPACT="warn"
  HAS_FINDING=1
  FINDING_TITLE="k6 threshold warning"
  FINDING_SEVERITY="medium"
  FINDING_MESSAGE="p95=${P95}ms exceeded warn threshold"
fi

if [ "$HAS_FINDING" -eq 1 ]; then
  FINDINGS_JSON="$(jq -n \
    --arg title "$FINDING_TITLE" \
    --arg severity "$FINDING_SEVERITY" \
    --arg message "$FINDING_MESSAGE" \
    --arg p95 "$P95" \
    --arg err "$ERR_RATE" \
    --arg block "$K6_P95_BLOCK_MS" \
    --arg err_block "$K6_ERROR_RATE_BLOCK" \
    '[{
      id: "f_001",
      title: $title,
      severity: $severity,
      category: "performance",
      file: null,
      line: null,
      error_message: $message,
      evidence: {
        p95_ms: ($p95 | tonumber? // 0),
        error_rate: ($err | tonumber? // 0),
        p95_block_ms: ($block | tonumber? // 0),
        error_rate_block: ($err_block | tonumber? // 0)
      },
      screenshot_path: null,
      cwe: null,
      cvss: null
    }]')"
else
  FINDINGS_JSON='[]'
fi

ARTIFACTS_JSON='["k6_result.json"]'
if [ -f "$SUMMARY_JSON" ] && [ -f "$RAW_JSON" ]; then
  ARTIFACTS_JSON='["k6_result.json", "k6_summary.json", "k6_raw.json"]'
elif [ -f "$SUMMARY_JSON" ]; then
  ARTIFACTS_JSON='["k6_result.json", "k6_summary.json"]'
fi

COMPLETED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

jq -n \
  --arg run_id "$RUN_ID" \
  --arg tool_version "$TOOL_VERSION" \
  --arg started_at "$STARTED_AT" \
  --arg completed_at "$COMPLETED_AT" \
  --arg status "$STATUS" \
  --arg gate_impact "$GATE_IMPACT" \
  --arg total "$TOTAL" \
  --arg passed "$CHECK_PASSED" \
  --arg failed "$CHECK_FAILED" \
  --arg p95 "$P95" \
  --arg err "$ERR_RATE" \
  --arg rps "$RPS" \
  --arg vus_peak "$VUS_PEAK" \
  --argjson findings "$FINDINGS_JSON" \
  --argjson artifacts "$ARTIFACTS_JSON" \
  '{
    stage: "k6",
    run_id: $run_id,
    tool: "k6",
    tool_version: $tool_version,
    started_at: $started_at,
    completed_at: $completed_at,
    status: $status,
    gate_impact: $gate_impact,
    summary: {
      total: ($total | tonumber? // 0),
      passed: ($passed | tonumber? // 0),
      failed: ($failed | tonumber? // 0),
      skipped: 0
    },
    findings: $findings,
    metrics: {
      p95_ms: ($p95 | tonumber? // 0),
      error_rate: ($err | tonumber? // 0),
      rps: ($rps | tonumber? // 0),
      vus_peak: ($vus_peak | tonumber? // 0)
    },
    artifacts: $artifacts
  }' > "$RESULT_JSON"

exit 0
