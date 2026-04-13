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

const runId = process.env.RUN_ID || "run_placeholder";
const outputDir = process.env.OUTPUT_DIR || "/artifacts";
const repoPath = process.env.REPO_PATH || "/repo";
const collectionPath = process.env.NEWMAN_COLLECTION || "/repo/tests/api/collection.json";
const envFile = process.env.NEWMAN_ENV_FILE || "";
const timeoutMs = process.env.NEWMAN_TIMEOUT_MS || "10000";
const gateMode = process.env.NEWMAN_GATE_IMPACT || "warn_on_failure";

const startedAt = new Date().toISOString();
const rawPath = path.join(outputDir, "newman_raw.json");
const resultPath = path.join(outputDir, "newman_result.json");

fs.mkdirSync(outputDir, { recursive: true });

let execError = null;
let raw = null;

if (!fs.existsSync(collectionPath)) {
  execError = `Newman collection not found: ${collectionPath}`;
} else {
  const args = [
    "run",
    collectionPath,
    "--reporters",
    "json",
    "--reporter-json-export",
    rawPath,
    "--timeout-request",
    timeoutMs,
  ];

  if (envFile && fs.existsSync(envFile)) {
    args.push("--environment", envFile);
  }

  const proc = spawnSync("newman", args, {
    cwd: repoPath,
    encoding: "utf-8",
  });

  if (proc.error) {
    execError = proc.error.message;
  }

  if (fs.existsSync(rawPath)) {
    raw = safeParseJson(fs.readFileSync(rawPath, "utf-8"));
  }

  if (!raw && !execError) {
    execError = proc.stderr ? proc.stderr.slice(0, 500) : "Newman did not produce JSON output";
  }
}

let findings = [];
let summary = { total: 0, passed: 0, failed: 0, skipped: 0 };
let status = "passed";
let gateImpact = "pass";
let avgResponseMs = 0;

if (raw && raw.run) {
  const assertions = raw.run.stats && raw.run.stats.assertions ? raw.run.stats.assertions : {};
  const requests = raw.run.stats && raw.run.stats.requests ? raw.run.stats.requests : {};
  const total = Number(assertions.total || requests.total || 0);
  const failed = Number(assertions.failed || requests.failed || 0);
  const skipped = Number(assertions.pending || 0);
  const passed = Math.max(total - failed - skipped, 0);

  summary = { total, passed, failed, skipped };

  const executions = Array.isArray(raw.run.executions) ? raw.run.executions : [];
  let timedResponses = 0;
  let responseSum = 0;

  for (const execution of executions) {
    const responseTime = execution.response && typeof execution.response.responseTime === "number"
      ? execution.response.responseTime
      : null;
    if (responseTime !== null) {
      timedResponses += 1;
      responseSum += responseTime;
    }

    const assertionsList = Array.isArray(execution.assertions) ? execution.assertions : [];
    for (const assertion of assertionsList) {
      if (!assertion.error) {
        continue;
      }

      findings.push({
        id: `f_${String(findings.length + 1).padStart(3, "0")}`,
        title: `${(execution.item && execution.item.name) || "Request"} - ${assertion.assertion || "Assertion"}`,
        severity: "medium",
        category: "api",
        file: null,
        line: null,
        error_message: String(assertion.error.message || assertion.error || "Assertion failed").slice(0, 500),
        evidence: {
          status_code: execution.response ? execution.response.code : null,
          response_time_ms: responseTime,
        },
        screenshot_path: null,
        cwe: null,
        cvss: null,
      });
    }
  }

  if (timedResponses > 0) {
    avgResponseMs = Number((responseSum / timedResponses).toFixed(2));
  }

  if (failed > 0) {
    status = "failed";
    gateImpact = gateMode === "block_on_failure" ? "block" : "warn";
  }
}

if (execError) {
  status = "failed";
  gateImpact = "block";
  findings.unshift({
    id: "f_000",
    title: "Newman execution error",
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
  stage: "newman",
  run_id: runId,
  tool: "newman",
  tool_version: commandVersion("newman", ["-v"]),
  started_at: startedAt,
  completed_at: new Date().toISOString(),
  status,
  gate_impact: gateImpact,
  summary,
  findings,
  metrics: {
    average_response_ms: avgResponseMs,
  },
  artifacts: fs.existsSync(rawPath)
    ? ["newman_result.json", "newman_raw.json"]
    : ["newman_result.json"],
};

fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
