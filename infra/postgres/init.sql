CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Projects registered in QUBE.
CREATE TABLE IF NOT EXISTS projects (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  github_org     TEXT NOT NULL,
  github_repo    TEXT NOT NULL,
  source_type    TEXT NOT NULL DEFAULT 'github',
  source_ref     TEXT,
  source_archive_name TEXT,
  source_uploaded_at TIMESTAMPTZ,
  default_branch TEXT NOT NULL DEFAULT 'main',
  created_by     TEXT,
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now()
);
COMMENT ON TABLE projects IS 'Registered repositories monitored by QUBE.';

ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'github';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_ref TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_archive_name TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_uploaded_at TIMESTAMPTZ;

-- Per-project stage configuration snapshot source.
CREATE TABLE IF NOT EXISTS project_config (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id              UUID REFERENCES projects(id) ON DELETE CASCADE,
  target_base_url         TEXT NOT NULL DEFAULT '',

  playwright_enabled      BOOLEAN DEFAULT true,
  playwright_test_dir     TEXT    DEFAULT 'tests',
  playwright_browser      TEXT    DEFAULT 'chromium',
  playwright_timeout_ms   INT     DEFAULT 30000,
  playwright_retries      INT     DEFAULT 0,
  playwright_gate_impact  TEXT    DEFAULT 'block_on_critical',

  k6_enabled              BOOLEAN DEFAULT true,
  k6_script_path          TEXT    DEFAULT 'tests/load/main.k6.js',
  k6_vus                  INT     DEFAULT 10,
  k6_duration             TEXT    DEFAULT '1m',
  k6_p95_warn_ms          INT     DEFAULT 2000,
  k6_p95_block_ms         INT     DEFAULT 4000,
  k6_error_rate_block     FLOAT   DEFAULT 0.01,
  k6_gate_impact          TEXT    DEFAULT 'block_on_severe',

  zap_enabled             BOOLEAN DEFAULT true,
  zap_scan_type           TEXT    DEFAULT 'active',
  zap_high_block          BOOLEAN DEFAULT true,
  zap_medium_warn         BOOLEAN DEFAULT true,
  zap_context_path        TEXT,
  zap_gate_impact         TEXT    DEFAULT 'block_on_high',

  newman_enabled          BOOLEAN DEFAULT false,
  newman_collection_path  TEXT    DEFAULT 'tests/api/collection.json',
  newman_env_path         TEXT,
  newman_timeout_ms       INT     DEFAULT 10000,
  newman_gate_impact      TEXT    DEFAULT 'warn_on_failure',

  artillery_enabled       BOOLEAN DEFAULT false,
  artillery_config_path   TEXT    DEFAULT 'tests/load/artillery.yml',
  artillery_gate_impact   TEXT    DEFAULT 'warn_on_severe',

  lighthouse_enabled      BOOLEAN DEFAULT false,
  lighthouse_url          TEXT,
  lighthouse_perf_warn    INT     DEFAULT 70,
  lighthouse_a11y_warn    INT     DEFAULT 80,
  lighthouse_device       TEXT    DEFAULT 'desktop',
  lighthouse_gate_impact  TEXT    DEFAULT 'warn_on_drop',

  trivy_enabled           BOOLEAN DEFAULT false,
  trivy_target            TEXT    DEFAULT '.',
  trivy_critical_block    BOOLEAN DEFAULT true,
  trivy_gate_impact       TEXT    DEFAULT 'block_on_critical',

  semgrep_enabled         BOOLEAN DEFAULT false,
  semgrep_config          TEXT    DEFAULT 'auto',
  semgrep_gate_impact     TEXT    DEFAULT 'warn_on_error',

  slack_webhook_url       TEXT,
  notify_on_block         BOOLEAN DEFAULT true,
  notify_on_warn          BOOLEAN DEFAULT false,
  github_post_status      BOOLEAN DEFAULT true,
  github_open_issues      BOOLEAN DEFAULT false,

  updated_at              TIMESTAMPTZ DEFAULT now(),
  UNIQUE(project_id)
);
COMMENT ON TABLE project_config IS 'Project-level quality stage configuration and thresholds.';

-- Immutable run records for each triggered pipeline execution.
CREATE TABLE IF NOT EXISTS runs (
  id              TEXT PRIMARY KEY,
  project_id      UUID REFERENCES projects(id),
  branch          TEXT NOT NULL,
  commit_sha      TEXT NOT NULL,
  commit_message  TEXT,
  actor           TEXT,
  triggered_by    TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'queued',
  gate_decision   TEXT,
  stages_config   JSONB,
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  artifact_path   TEXT,
  created_at      TIMESTAMPTZ DEFAULT now()
);
COMMENT ON TABLE runs IS 'Pipeline execution records, one row per run ID.';

CREATE INDEX IF NOT EXISTS idx_runs_project_id ON runs(project_id);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);
CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs(created_at DESC);

-- Per-stage execution status for each run.
CREATE TABLE IF NOT EXISTS run_stages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id        TEXT REFERENCES runs(id),
  stage         TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending',
  gate_impact   TEXT,
  started_at    TIMESTAMPTZ,
  completed_at  TIMESTAMPTZ,
  total         INT DEFAULT 0,
  passed        INT DEFAULT 0,
  failed        INT DEFAULT 0,
  error_msg     TEXT,
  artifact_path TEXT,
  UNIQUE(run_id, stage)
);
COMMENT ON TABLE run_stages IS 'Stage-level lifecycle and counters for each run.';

-- Global platform settings (including encrypted integration secrets).
CREATE TABLE IF NOT EXISTS settings (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key         TEXT UNIQUE NOT NULL,
  value       TEXT NOT NULL,
  updated_at  TIMESTAMPTZ DEFAULT now()
);
COMMENT ON TABLE settings IS 'Global key-value settings used by QUBE services.';

INSERT INTO settings (key, value) VALUES
  ('github_token_encrypted', ''),
  ('github_app_id', ''),
  ('github_installation_id', '')
ON CONFLICT (key) DO NOTHING;
