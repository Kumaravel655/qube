const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

function safeParseJson(payload) {
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

function commandVersion(command, args) {
  const result = spawnSync(command, args, { encoding: "utf-8" });
  if (result.error || !result.stdout) {
    return "unknown";
  }
  return result.stdout.trim();
}

function scoreOf(category) {
  const score = category && typeof category.score === "number" ? category.score : 0;
  return Math.round(score * 100);
}

const runId = process.env.RUN_ID || "run_placeholder";
const outputDir = process.env.OUTPUT_DIR || "/artifacts";
const targetUrl = process.env.LIGHTHOUSE_URL || process.env.TARGET_URL || "";
const perfWarn = Number(process.env.LIGHTHOUSE_PERF_WARN || 70);
const a11yWarn = Number(process.env.LIGHTHOUSE_A11Y_WARN || 80);

const startedAt = new Date().toISOString();
const rawPath = path.join(outputDir, "lighthouse_raw.json");
const resultPath = path.join(outputDir, "lighthouse_result.json");

fs.mkdirSync(outputDir, { recursive: true });

let raw = null;
let execError = null;

if (!targetUrl) {
  execError = "LIGHTHOUSE_URL (or TARGET_URL) is required";
} else {
  const proc = spawnSync(
    "lighthouse",
    [
      targetUrl,
      "--quiet",
      "--output=json",
      `--output-path=${rawPath}`,
      "--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage --disable-gpu",
    ],
    { encoding: "utf-8" },
  );

  if (proc.error) {
    execError = proc.error.message;
  }

  if (fs.existsSync(rawPath)) {
    raw = safeParseJson(fs.readFileSync(rawPath, "utf-8"));
  }

  if (!raw && !execError) {
    execError = proc.stderr ? proc.stderr.slice(0, 500) : "Lighthouse did not produce JSON output";
  }
}

let findings = [];
let summary = { total: 0, passed: 0, failed: 0, skipped: 0 };
let status = "passed";
let gateImpact = "pass";
let metrics = {};

if (raw && raw.categories) {
  const performance = scoreOf(raw.categories.performance);
  const accessibility = scoreOf(raw.categories.accessibility);
  const bestPractices = scoreOf(raw.categories["best-practices"]);
  const seo = scoreOf(raw.categories.seo);

  metrics = {
    performance_score: performance,
    accessibility_score: accessibility,
    best_practices_score: bestPractices,
    seo_score: seo,
  };

  const checks = [
    { key: "performance", value: performance, threshold: perfWarn },
    { key: "accessibility", value: accessibility, threshold: a11yWarn },
    { key: "best_practices", value: bestPractices, threshold: 80 },
    { key: "seo", value: seo, threshold: 80 },
  ];

  for (const check of checks) {
    if (check.value >= check.threshold) {
      continue;
    }

    findings.push({
      id: `f_${String(findings.length + 1).padStart(3, "0")}`,
      title: `Lighthouse ${check.key} score dropped below threshold`,
      severity: check.key === "performance" ? "high" : "medium",
      category: "performance",
      file: null,
      line: null,
      error_message: `${check.key}=${check.value} < threshold ${check.threshold}`,
      evidence: { score: check.value, threshold: check.threshold },
      screenshot_path: null,
      cwe: null,
      cvss: null,
    });
  }

  summary = {
    total: checks.length,
    passed: checks.length - findings.length,
    failed: findings.length,
    skipped: 0,
  };

  if (findings.length > 0) {
    status = "failed";
    gateImpact = "warn";
  }
}

if (execError) {
  status = "failed";
  gateImpact = "block";
  findings.unshift({
    id: "f_000",
    title: "Lighthouse execution error",
    severity: "high",
    category: "quality",
    file: null,
    line: null,
    error_message: execError,
    evidence: null,
    screenshot_path: null,
    cwe: null,
    cvss: null,
  });
  summary = { total: 1, passed: 0, failed: 1, skipped: 0 };
}

const result = {
  stage: "lighthouse",
  run_id: runId,
  tool: "lighthouse",
  tool_version: commandVersion("lighthouse", ["--version"]),
  started_at: startedAt,
  completed_at: new Date().toISOString(),
  status,
  gate_impact: gateImpact,
  summary,
  findings,
  metrics,
  artifacts: fs.existsSync(rawPath)
    ? ["lighthouse_result.json", "lighthouse_raw.json"]
    : ["lighthouse_result.json"],
};

fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
