const fs = require("fs");

function arg(name, fallback = "") {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return fallback;
}

function safeParseJson(payload) {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

const rawPath = arg("raw");
const outputPath = arg("output", "/artifacts/artillery_result.json");
const runId = arg("run-id", "run_placeholder");
const startedAt = arg("started-at", new Date().toISOString());
const toolVersion = arg("tool-version", "unknown");
const execError = arg("error", "");

let raw = null;
if (!execError && rawPath && fs.existsSync(rawPath)) {
  raw = safeParseJson(fs.readFileSync(rawPath, "utf-8"));
}

let findings = [];
let summary = { total: 0, passed: 0, failed: 0, skipped: 0 };
let status = "passed";
let gateImpact = "pass";
let metrics = {
  p95_ms: 0,
  rps: 0,
  error_count: 0,
};

let errorMessage = execError;

if (raw) {
  const counters = raw.aggregate && raw.aggregate.counters ? raw.aggregate.counters : {};
  const summaries = raw.aggregate && raw.aggregate.summaries ? raw.aggregate.summaries : {};

  const total = Number(counters["http.requests"] || counters["requests.completed"] || 0);
  const errors = Number(counters["errors.total"] || counters["vusers.failed"] || 0);
  const p95 = Number(
    (summaries["http.response_time"] && summaries["http.response_time"].p95) ||
      (summaries["http.response_time"] && summaries["http.response_time"]["95"]) ||
      0,
  );

  summary = {
    total,
    passed: Math.max(total - errors, 0),
    failed: errors,
    skipped: 0,
  };

  metrics = {
    p95_ms: p95,
    rps: Number(counters["http.request_rate"] || 0),
    error_count: errors,
  };

  if (errors > 0 || p95 > 3000) {
    status = "failed";
    gateImpact = errors > 0 ? "warn" : "pass";
    findings.push({
      id: "f_001",
      title: "Artillery performance degradation detected",
      severity: errors > 0 ? "high" : "medium",
      category: "performance",
      file: null,
      line: null,
      error_message: `errors=${errors}, p95=${p95}ms`,
      evidence: { errors, p95_ms: p95 },
      screenshot_path: null,
      cwe: null,
      cvss: null,
    });
  }
}

if (errorMessage) {
  status = "failed";
  gateImpact = "block";
  findings.unshift({
    id: "f_000",
    title: "Artillery execution error",
    severity: "high",
    category: "quality",
    file: null,
    line: null,
    error_message: errorMessage,
    evidence: null,
    screenshot_path: null,
    cwe: null,
    cvss: null,
  });
  summary = { total: 1, passed: 0, failed: 1, skipped: 0 };
}

const result = {
  stage: "artillery",
  run_id: runId,
  tool: "artillery",
  tool_version: toolVersion,
  started_at: startedAt,
  completed_at: new Date().toISOString(),
  status,
  gate_impact: gateImpact,
  summary,
  findings,
  metrics,
  artifacts: fs.existsSync(rawPath)
    ? ["artillery_result.json", "artillery_raw.json", "artillery_report.html"]
    : ["artillery_result.json"],
};

fs.writeFileSync(outputPath, JSON.stringify(result, null, 2));
