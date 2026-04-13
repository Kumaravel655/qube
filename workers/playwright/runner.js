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
  const line = result.stdout.trim();
  if (!line) {
    return "unknown";
  }
  const parts = line.split(/\s+/);
  return parts[parts.length - 1] || "unknown";
}

function collectResults(raw, artifactDir) {
  const findings = [];
  const counters = { passed: 0, failed: 0, skipped: 0 };

  function walkSuite(suite) {
    for (const child of suite.suites || []) {
      walkSuite(child);
    }

    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        const results = Array.isArray(test.results) ? test.results : [];
        const latest = results.length > 0 ? results[results.length - 1] : {};
        const status = latest.status || "failed";

        if (status === "passed") {
          counters.passed += 1;
          continue;
        }

        if (status === "skipped" || status === "interrupted") {
          counters.skipped += 1;
          continue;
        }

        counters.failed += 1;

        let screenshotPath = null;
        const attachments = Array.isArray(latest.attachments) ? latest.attachments : [];
        const screenshot = attachments.find((item) => String(item.name || "").toLowerCase().includes("screenshot"));
        if (screenshot && screenshot.path) {
          screenshotPath = String(screenshot.path).replace(`${artifactDir}${path.sep}`, "");
        }

        findings.push({
          id: `f_${String(findings.length + 1).padStart(3, "0")}`,
          title: spec.title || test.title || "Playwright failure",
          severity: String(spec.title || "").toLowerCase().includes("critical") ? "critical" : "high",
          category: "functional",
          file: spec.file || null,
          line: typeof spec.line === "number" ? spec.line : null,
          error_message: latest.error && latest.error.message ? String(latest.error.message).slice(0, 500) : null,
          evidence: null,
          screenshot_path: screenshotPath,
          cwe: null,
          cvss: null,
        });
      }
    }
  }

  for (const suite of raw.suites || []) {
    walkSuite(suite);
  }

  return {
    counters,
    findings,
  };
}

const runId = process.env.RUN_ID || "run_placeholder";
const outputDir = process.env.OUTPUT_DIR || "/artifacts";
const repoPath = process.env.REPO_PATH || "/repo";
const testDir = process.env.PLAYWRIGHT_TEST_DIR || "tests";
const browser = process.env.PLAYWRIGHT_BROWSER || "chromium";
const timeoutMs = process.env.PLAYWRIGHT_TIMEOUT_MS || "30000";
const retries = process.env.PLAYWRIGHT_RETRIES || "0";

const startedAt = new Date().toISOString();
const rawPath = path.join(outputDir, "playwright_raw.json");
const resultPath = path.join(outputDir, "playwright_result.json");
const testTarget = path.join(repoPath, testDir);
const resultsDir = path.join(outputDir, "playwright-results");

fs.mkdirSync(outputDir, { recursive: true });

let execError = null;
let raw = null;

if (!fs.existsSync(testTarget)) {
  execError = `Playwright test directory not found: ${testTarget}`;
} else {
  const proc = spawnSync(
    "npx",
    [
      "playwright",
      "test",
      testTarget,
      "--reporter=json",
      `--output=${resultsDir}`,
      `--browser=${browser}`,
      `--timeout=${timeoutMs}`,
      `--retries=${retries}`,
    ],
    {
      cwd: repoPath,
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: rawPath },
      encoding: "utf-8",
    },
  );

  if (proc.error) {
    execError = proc.error.message;
  }

  if (fs.existsSync(rawPath)) {
    raw = safeParseJson(fs.readFileSync(rawPath, "utf-8"));
  } else if (proc.stdout) {
    raw = safeParseJson(proc.stdout);
  }

  if (!raw && !execError) {
    execError = proc.stderr ? proc.stderr.slice(0, 500) : "Playwright did not produce JSON output";
  }
}

const toolVersion = commandVersion("npx", ["playwright", "--version"]);
const completedAt = new Date().toISOString();

let findings = [];
let summary = { total: 0, passed: 0, failed: 0, skipped: 0 };
let status = "passed";
let gateImpact = "pass";

if (raw) {
  const parsed = collectResults(raw, outputDir);
  findings = parsed.findings;
  summary = {
    total: parsed.counters.passed + parsed.counters.failed + parsed.counters.skipped,
    passed: parsed.counters.passed,
    failed: parsed.counters.failed,
    skipped: parsed.counters.skipped,
  };
  if (parsed.counters.failed > 0) {
    status = "failed";
    gateImpact = "block";
  }
}

if (execError) {
  status = "failed";
  gateImpact = "block";
  findings.unshift({
    id: "f_000",
    title: "Playwright execution error",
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
  if (summary.total === 0) {
    summary = { total: 1, passed: 0, failed: 1, skipped: 0 };
  }
}

const result = {
  stage: "playwright",
  run_id: runId,
  tool: "playwright",
  tool_version: toolVersion,
  started_at: startedAt,
  completed_at: completedAt,
  status,
  gate_impact: gateImpact,
  summary,
  findings,
  metrics: {
    pass_rate: summary.total > 0 ? Number((summary.passed / summary.total).toFixed(4)) : 1,
  },
  artifacts: fs.existsSync(rawPath)
    ? ["playwright_result.json", "playwright_raw.json"]
    : ["playwright_result.json"],
};

fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
