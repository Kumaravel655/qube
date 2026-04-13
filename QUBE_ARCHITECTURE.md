# QUBE — Complete Technical Architecture & Agent Build Prompt
> Deep technical specification for every layer: frontend, backend, workers, data, infra.  
> Use this document as the authoritative prompt for AI agents building each module.

---

## TABLE OF CONTENTS

1. [System Overview & Guiding Principles](#1-system-overview--guiding-principles)
2. [Repository Structure](#2-repository-structure)
3. [Infrastructure & Docker Compose](#3-infrastructure--docker-compose)
4. [Database Schema (PostgreSQL)](#4-database-schema-postgresql)
5. [Redis Architecture](#5-redis-architecture)
6. [Backend — API Gateway (FastAPI)](#6-backend--api-gateway-fastapi)
7. [Backend — Orchestrator (Celery DAG)](#7-backend--orchestrator-celery-dag)
8. [Backend — GitHub Service](#8-backend--github-service)
9. [Backend — Test Workers (Docker)](#9-backend--test-workers-docker)
10. [Backend — Report Service](#10-backend--report-service)
11. [Backend — Gate Engine](#11-backend--gate-engine)
12. [Backend — WebSocket Log Streaming](#12-backend--websocket-log-streaming)
13. [Frontend — Architecture & Design System](#13-frontend--architecture--design-system)
14. [Frontend — Page: Login](#14-frontend--page-login)
15. [Frontend — Page: Dashboard (Project List)](#15-frontend--page-dashboard-project-list)
16. [Frontend — Page: Project Overview](#16-frontend--page-project-overview)
17. [Frontend — Page: New Run](#17-frontend--page-new-run)
18. [Frontend — Page: Live Run Console](#18-frontend--page-live-run-console)
19. [Frontend — Page: Report Viewer](#19-frontend--page-report-viewer)
20. [Frontend — Page: Run History](#20-frontend--page-run-history)
21. [Frontend — Page: Test Config](#21-frontend--page-test-config)
22. [Frontend — Page: Settings](#22-frontend--page-settings)
23. [Frontend — Shared Components](#23-frontend--shared-components)
24. [Frontend — State Management (Zustand)](#24-frontend--state-management-zustand)
25. [Frontend — API Layer (React Query)](#25-frontend--api-layer-react-query)
26. [Data Contracts & JSON Schemas](#26-data-contracts--json-schemas)
27. [Environment Variables Reference](#27-environment-variables-reference)
28. [Agent Build Prompts — Per Module](#28-agent-build-prompts--per-module)

---

## 1. SYSTEM OVERVIEW & GUIDING PRINCIPLES

### What QUBE Is
QUBE is a unified, self-hosted quality engineering platform. It connects to a GitHub repository, pulls code at a specific branch/SHA, runs a configurable suite of open source testing tools in parallel Docker containers, streams live logs to a browser dashboard, and produces a single merged HTML + JSON report with a binary gate decision (PASS / WARN / BLOCK).

Stage 1 has zero AI features — pure test orchestration, reporting, and GitHub integration. AI (LangGraph agents) is Stage 2.

### Guiding Principles
1. **One run = one report.** Every run produces a deterministic artifact set under `reports/{run_id}/`.
2. **Normalized outputs.** Every test tool, regardless of which tool ran, writes the same `stage_result.json` schema. The report layer never needs to know which tool produced it.
3. **No silent failures.** If a stage fails to produce output, the gate defaults to BLOCK.
4. **Immutable run records.** Runs are never deleted or modified after completion.
5. **Stateless workers.** Each Docker worker is ephemeral; state lives only in the shared artifact volume and PostgreSQL.
6. **WebSocket-first progress.** The frontend polls nothing during an active run. All progress comes via WebSocket events published from Celery workers.
7. **Config-as-code.** All project config is mirrored in `qube.config.yaml` in the user's repo.

---

## 2. REPOSITORY STRUCTURE

```
qube/
├── docker-compose.yml
├── .env.example
├── README.md
│
├── frontend/                          # Next.js 14 (App Router)
│   ├── package.json
│   ├── next.config.ts
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   ├── app/
│   │   ├── layout.tsx                 # Root layout: font, providers, toaster
│   │   ├── page.tsx                   # Redirect → /dashboard
│   │   ├── (auth)/
│   │   │   └── login/
│   │   │       └── page.tsx
│   │   └── dashboard/
│   │       ├── layout.tsx             # Sidebar + topbar shell
│   │       ├── page.tsx               # Project list / home
│   │       └── [projectId]/
│   │           ├── page.tsx           # Project overview
│   │           ├── runs/
│   │           │   ├── page.tsx       # Run history
│   │           │   ├── new/
│   │           │   │   └── page.tsx   # Configure & trigger run
│   │           │   └── [runId]/
│   │           │       ├── page.tsx   # Live run console
│   │           │       └── report/
│   │           │           └── page.tsx  # Unified report viewer
│   │           └── config/
│   │               └── page.tsx       # Test config UI
│   ├── components/
│   │   ├── ui/                        # shadcn/ui primitives
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx
│   │   │   └── Topbar.tsx
│   │   ├── run/
│   │   │   ├── StageProgressBar.tsx
│   │   │   ├── LogTerminal.tsx        # Xterm.js wrapper
│   │   │   ├── GateDecisionPanel.tsx
│   │   │   └── RunMetaCard.tsx
│   │   ├── report/
│   │   │   ├── ReportViewer.tsx       # Tabbed container
│   │   │   ├── SummaryTab.tsx
│   │   │   ├── FunctionalTab.tsx
│   │   │   ├── PerformanceTab.tsx
│   │   │   ├── SecurityTab.tsx
│   │   │   ├── ApiTab.tsx
│   │   │   └── GateTraceTab.tsx
│   │   ├── config/
│   │   │   ├── K6Config.tsx
│   │   │   ├── PlaywrightConfig.tsx
│   │   │   ├── ZapConfig.tsx
│   │   │   ├── NewmanConfig.tsx
│   │   │   ├── ArtilleryConfig.tsx
│   │   │   └── LighthouseConfig.tsx
│   │   └── shared/
│   │       ├── GateBadge.tsx
│   │       ├── SeverityBadge.tsx
│   │       ├── RunStatusBadge.tsx
│   │       ├── TrendChart.tsx
│   │       └── QualityScoreRing.tsx
│   ├── lib/
│   │   ├── api/
│   │   │   ├── client.ts              # axios instance with auth interceptor
│   │   │   ├── projects.ts            # React Query hooks: projects
│   │   │   ├── runs.ts                # React Query hooks: runs
│   │   │   ├── reports.ts             # React Query hooks: reports
│   │   │   └── config.ts              # React Query hooks: project config
│   │   ├── stores/
│   │   │   ├── authStore.ts           # Zustand: session token, user
│   │   │   ├── runStore.ts            # Zustand: active run live state
│   │   │   └── uiStore.ts             # Zustand: sidebar, toasts
│   │   ├── websocket.ts               # WebSocket client with reconnect
│   │   └── utils.ts                   # cn(), formatDuration(), etc.
│   └── public/
│       └── favicon.ico
│
├── backend/
│   ├── api-gateway/                   # FastAPI — single HTTP entry point
│   │   ├── Dockerfile
│   │   ├── requirements.txt
│   │   ├── main.py                    # FastAPI app, CORS, routers, WS
│   │   ├── dependencies.py            # get_db(), get_current_user()
│   │   ├── auth.py                    # JWT encode/decode, GitHub OAuth
│   │   ├── routers/
│   │   │   ├── auth.py                # POST /auth/login, /auth/github/callback
│   │   │   ├── projects.py            # CRUD: /projects
│   │   │   ├── runs.py                # CRUD + trigger: /projects/{id}/runs
│   │   │   ├── reports.py             # GET /runs/{id}/report, /runs/{id}/artifacts
│   │   │   ├── config.py              # GET/PUT /projects/{id}/config
│   │   │   ├── github.py              # GET orgs/repos/branches, POST webhook
│   │   │   └── health.py              # GET /health
│   │   ├── schemas/                   # Pydantic request/response models
│   │   │   ├── project.py
│   │   │   ├── run.py
│   │   │   ├── report.py
│   │   │   └── config.py
│   │   ├── models/                    # SQLAlchemy ORM models
│   │   │   ├── base.py
│   │   │   ├── project.py
│   │   │   ├── run.py
│   │   │   └── project_config.py
│   │   └── websockets/
│   │       └── log_stream.py          # WS: /ws/runs/{run_id}/logs
│   │
│   ├── orchestrator/                  # Celery task DAG
│   │   ├── Dockerfile
│   │   ├── requirements.txt
│   │   ├── celery_app.py              # Celery instance, Redis broker config
│   │   └── pipeline/
│   │       ├── dag.py                 # run_pipeline() — the main chain
│   │       └── tasks/
│   │           ├── sync_github.py
│   │           ├── run_playwright.py
│   │           ├── run_k6.py
│   │           ├── run_zap.py
│   │           ├── run_newman.py
│   │           ├── run_artillery.py
│   │           ├── run_lighthouse.py
│   │           ├── run_trivy.py
│   │           ├── run_semgrep.py
│   │           ├── merge_report.py
│   │           └── finalize_gate.py
│   │
│   ├── github-svc/                    # GitHub API + git operations
│   │   ├── clone.py                   # git clone/fetch/checkout
│   │   ├── api.py                     # GitHub REST API wrapper
│   │   ├── status.py                  # Post commit status checks
│   │   ├── issues.py                  # Create GitHub Issues for blockers
│   │   └── webhook.py                 # Webhook signature verification
│   │
│   ├── report-svc/                    # Report generation
│   │   ├── merger.py                  # Merge all stage_result.json files
│   │   ├── gate_engine.py             # Evaluate gate policy → PASS/WARN/BLOCK
│   │   ├── html_renderer.py           # Render report.html from Jinja2
│   │   └── templates/
│   │       └── report.html.j2
│   │
│   └── shared/                        # Shared Python modules
│       ├── db.py                      # SQLAlchemy session factory
│       ├── redis_client.py            # Redis connection pool
│       ├── storage.py                 # MinIO client wrapper
│       ├── schemas/
│       │   └── stage_result.py        # Pydantic: normalized stage output
│       └── events.py                  # publish_event() → Redis pub/sub
│
├── workers/                           # Docker containers per test tool
│   ├── playwright/
│   │   ├── Dockerfile                 # Node.js 20 + Playwright browsers
│   │   └── runner.js                  # Run tests, write playwright_result.json
│   ├── k6/
│   │   ├── Dockerfile                 # k6 binary
│   │   └── runner.sh                  # k6 run, parse output, write k6_result.json
│   ├── zap/
│   │   ├── Dockerfile                 # OWASP ZAP (Java)
│   │   └── runner.sh
│   ├── newman/
│   │   ├── Dockerfile                 # Node.js + Newman
│   │   └── runner.js
│   ├── artillery/
│   │   ├── Dockerfile
│   │   └── runner.sh
│   ├── lighthouse/
│   │   ├── Dockerfile                 # Node.js + Lighthouse CLI + Chrome
│   │   └── runner.js
│   ├── trivy/
│   │   ├── Dockerfile
│   │   └── runner.sh
│   └── semgrep/
│       ├── Dockerfile
│       └── runner.sh
│
├── infra/
│   ├── postgres/
│   │   └── init.sql                   # Schema DDL, initial seed data
│   ├── nginx/
│   │   └── nginx.conf                 # Reverse proxy: / → frontend, /api → backend, /ws → ws
│   └── minio/
│       └── init.sh                    # Create default bucket on startup
│
└── schemas/                           # JSON Schema definitions (shared truth)
    ├── stage_result.schema.json
    ├── merged_summary.schema.json
    ├── gate_decision.schema.json
    └── project_config.schema.json
```

---

## 3. INFRASTRUCTURE & DOCKER COMPOSE

### Services

| Service | Image / Build | Port (internal) | Purpose |
|---|---|---|---|
| `postgres` | postgres:16 | 5432 | Primary database |
| `redis` | redis:7-alpine | 6379 | Celery broker, pub/sub for WS events, cache |
| `minio` | minio/minio | 9000 | Artifact + report object storage |
| `api` | ./backend/api-gateway | 8000 | FastAPI HTTP + WebSocket |
| `worker` | ./backend/orchestrator | — | Celery worker (all queues) |
| `flower` | mher/flower | 5555 | Celery monitoring (internal only) |
| `frontend` | ./frontend | 3000 | Next.js dev server |
| `nginx` | nginx:alpine | 80 | Reverse proxy |

### Key Docker Compose config

```yaml
version: "3.9"

x-shared-env: &shared-env
  DATABASE_URL: postgresql://qube:qube@postgres:5432/qube
  REDIS_URL: redis://redis:6379/0
  MINIO_ENDPOINT: minio:9000
  MINIO_ACCESS_KEY: minioadmin
  MINIO_SECRET_KEY: minioadmin
  MINIO_BUCKET: qube-artifacts
  GITHUB_TOKEN: ${GITHUB_TOKEN}
  JWT_SECRET: ${JWT_SECRET}

services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: qube
      POSTGRES_PASSWORD: qube
      POSTGRES_DB: qube
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./infra/postgres/init.sql:/docker-entrypoint-initdb.d/init.sql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U qube"]
      interval: 5s
      timeout: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    volumes:
      - redis_data:/data

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minioadmin
      MINIO_ROOT_PASSWORD: minioadmin
    volumes:
      - minio_data:/data

  api:
    build: ./backend/api-gateway
    environment:
      <<: *shared-env
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
    volumes:
      - artifacts:/artifacts

  worker:
    build: ./backend/orchestrator
    environment:
      <<: *shared-env
      DOCKER_HOST: unix:///var/run/docker.sock
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock  # Worker spawns Docker containers
      - artifacts:/artifacts
      - repos:/repos                                # Checked-out source code

  frontend:
    build: ./frontend
    environment:
      NEXT_PUBLIC_API_URL: http://localhost/api
      NEXT_PUBLIC_WS_URL: ws://localhost/ws

  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
    volumes:
      - ./infra/nginx/nginx.conf:/etc/nginx/nginx.conf
    depends_on:
      - api
      - frontend

volumes:
  postgres_data:
  redis_data:
  minio_data:
  artifacts:   # Shared between api and worker: /artifacts/{run_id}/{stage}/
  repos:       # Shared between worker and test containers: /repos/{project_id}/
```

### Nginx Config

```nginx
upstream api  { server api:8000; }
upstream frontend { server frontend:3000; }

server {
  listen 80;

  location /api/ {
    proxy_pass http://api/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }

  location /ws/ {
    proxy_pass http://api/ws/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
  }

  location / {
    proxy_pass http://frontend/;
    proxy_set_header Host $host;
  }
}
```

---

## 4. DATABASE SCHEMA (PostgreSQL)

### Full DDL — `infra/postgres/init.sql`

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─── PROJECTS ────────────────────────────────────────────────
CREATE TABLE projects (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  github_org    TEXT NOT NULL,
  github_repo   TEXT NOT NULL,
  default_branch TEXT NOT NULL DEFAULT 'main',
  created_by    TEXT,                         -- GitHub login of creator
  created_at    TIMESTAMPTZ DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);

-- ─── PROJECT CONFIG (per-stage test settings) ─────────────────
CREATE TABLE project_config (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID REFERENCES projects(id) ON DELETE CASCADE,
  target_base_url TEXT NOT NULL DEFAULT '',

  -- Playwright
  playwright_enabled      BOOLEAN DEFAULT true,
  playwright_test_dir     TEXT    DEFAULT 'tests',
  playwright_browser      TEXT    DEFAULT 'chromium',    -- chromium|firefox|webkit
  playwright_timeout_ms   INT     DEFAULT 30000,
  playwright_retries      INT     DEFAULT 0,
  playwright_gate_impact  TEXT    DEFAULT 'block_on_critical',

  -- k6
  k6_enabled              BOOLEAN DEFAULT true,
  k6_script_path          TEXT    DEFAULT 'tests/load/main.k6.js',
  k6_vus                  INT     DEFAULT 10,
  k6_duration             TEXT    DEFAULT '1m',
  k6_p95_warn_ms          INT     DEFAULT 2000,
  k6_p95_block_ms         INT     DEFAULT 4000,
  k6_error_rate_block     FLOAT   DEFAULT 0.01,
  k6_gate_impact          TEXT    DEFAULT 'block_on_severe',

  -- OWASP ZAP
  zap_enabled             BOOLEAN DEFAULT true,
  zap_scan_type           TEXT    DEFAULT 'active',      -- active|passive|spider
  zap_high_block          BOOLEAN DEFAULT true,
  zap_medium_warn         BOOLEAN DEFAULT true,
  zap_context_path        TEXT,
  zap_gate_impact         TEXT    DEFAULT 'block_on_high',

  -- Newman (Postman)
  newman_enabled          BOOLEAN DEFAULT false,
  newman_collection_path  TEXT    DEFAULT 'tests/api/collection.json',
  newman_env_path         TEXT,
  newman_timeout_ms       INT     DEFAULT 10000,
  newman_gate_impact      TEXT    DEFAULT 'warn_on_failure',

  -- Artillery
  artillery_enabled       BOOLEAN DEFAULT false,
  artillery_config_path   TEXT    DEFAULT 'tests/load/artillery.yml',
  artillery_gate_impact   TEXT    DEFAULT 'warn_on_severe',

  -- Lighthouse
  lighthouse_enabled      BOOLEAN DEFAULT false,
  lighthouse_url          TEXT,
  lighthouse_perf_warn    INT     DEFAULT 70,            -- score 0-100
  lighthouse_a11y_warn    INT     DEFAULT 80,
  lighthouse_device       TEXT    DEFAULT 'desktop',
  lighthouse_gate_impact  TEXT    DEFAULT 'warn_on_drop',

  -- Trivy (security: image/repo scan)
  trivy_enabled           BOOLEAN DEFAULT false,
  trivy_target            TEXT    DEFAULT '.',           -- repo path or image
  trivy_critical_block    BOOLEAN DEFAULT true,
  trivy_gate_impact       TEXT    DEFAULT 'block_on_critical',

  -- Semgrep
  semgrep_enabled         BOOLEAN DEFAULT false,
  semgrep_config          TEXT    DEFAULT 'auto',
  semgrep_gate_impact     TEXT    DEFAULT 'warn_on_error',

  -- Notifications
  slack_webhook_url       TEXT,
  notify_on_block         BOOLEAN DEFAULT true,
  notify_on_warn          BOOLEAN DEFAULT false,
  github_post_status      BOOLEAN DEFAULT true,
  github_open_issues      BOOLEAN DEFAULT false,

  updated_at              TIMESTAMPTZ DEFAULT now(),
  UNIQUE(project_id)
);

-- ─── RUNS ─────────────────────────────────────────────────────
CREATE TABLE runs (
  id              TEXT PRIMARY KEY,             -- "run_{timestamp}_{uuid8}"
  project_id      UUID REFERENCES projects(id),
  branch          TEXT NOT NULL,
  commit_sha      TEXT NOT NULL,
  commit_message  TEXT,
  actor           TEXT,                         -- GitHub login who triggered
  triggered_by    TEXT NOT NULL,               -- 'manual'|'webhook'|'schedule'
  status          TEXT NOT NULL DEFAULT 'queued', -- queued|running|completed|failed|cancelled
  gate_decision   TEXT,                         -- PASS|WARN|BLOCK|null
  stages_config   JSONB,                        -- snapshot of project_config at run time
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  artifact_path   TEXT,                         -- "reports/{run_id}/"
  created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_runs_project_id ON runs(project_id);
CREATE INDEX idx_runs_status ON runs(status);
CREATE INDEX idx_runs_created_at ON runs(created_at DESC);

-- ─── RUN STAGES ───────────────────────────────────────────────
-- Tracks individual stage execution within a run
CREATE TABLE run_stages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id        TEXT REFERENCES runs(id),
  stage         TEXT NOT NULL,               -- 'playwright'|'k6'|'zap'|etc.
  status        TEXT NOT NULL DEFAULT 'pending', -- pending|running|passed|failed|skipped
  gate_impact   TEXT,                        -- 'block'|'warn'|'pass'|'skip'
  started_at    TIMESTAMPTZ,
  completed_at  TIMESTAMPTZ,
  total         INT DEFAULT 0,               -- total test count
  passed        INT DEFAULT 0,
  failed        INT DEFAULT 0,
  error_msg     TEXT,                        -- top-level worker error if crashed
  artifact_path TEXT,                        -- "reports/{run_id}/{stage}/"
  UNIQUE(run_id, stage)
);

-- ─── SETTINGS ─────────────────────────────────────────────────
CREATE TABLE settings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key           TEXT UNIQUE NOT NULL,
  value         TEXT NOT NULL,
  updated_at    TIMESTAMPTZ DEFAULT now()
);

INSERT INTO settings (key, value) VALUES
  ('github_token_encrypted', ''),
  ('github_app_id', ''),
  ('github_installation_id', '');
```

---

## 5. REDIS ARCHITECTURE

Redis serves three distinct purposes. Use separate logical databases (db 0-2) to avoid key collisions.

### DB 0 — Celery Broker
- Celery's default connection. All task queues and results live here.
- Key format: `celery-task-meta-{task_id}`, `_kombu/binding/{queue}`
- **Do not write application keys to DB 0.**

### DB 1 — WebSocket Pub/Sub (Live Events)
- Channel: `run:{run_id}:events`
- The Celery worker publishes JSON events to this channel.
- The FastAPI WebSocket handler subscribes and forwards to connected browsers.

```python
# Event payload published by workers
{
  "type": "stage_update",          # stage_update | log_line | gate_update | run_complete
  "run_id": "run_20240410_abc123",
  "stage": "k6",                   # null for run-level events
  "status": "running",             # matches run_stages.status values
  "ts": "2024-04-10T09:01:00Z",
  "data": {                        # type-specific payload
    "line": "[k6] VU 10/50 running...",   # for log_line
    "total": 0, "passed": 0, "failed": 0  # for stage_update
  }
}
```

### DB 2 — Application Cache
- `project:{project_id}:config` → JSON, TTL 60s (invalidated on PUT /config)
- `run:{run_id}:summary` → JSON merged_summary.json, TTL 3600s
- `github:orgs:{token_hash}` → list of orgs, TTL 300s
- `github:repos:{org}:{token_hash}` → list of repos, TTL 300s
- `github:branches:{org}:{repo}:{token_hash}` → list of branches, TTL 60s

---

## 6. BACKEND — API GATEWAY (FastAPI)

### `main.py` — App Bootstrap

```python
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routers import auth, projects, runs, reports, config, github, health
from websockets.log_stream import router as ws_router

app = FastAPI(title="QUBE API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix="/health", tags=["health"])
app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(projects.router, prefix="/projects", tags=["projects"])
app.include_router(runs.router, prefix="/projects", tags=["runs"])
app.include_router(reports.router, prefix="/runs", tags=["reports"])
app.include_router(config.router, prefix="/projects", tags=["config"])
app.include_router(github.router, prefix="/github", tags=["github"])
app.include_router(ws_router)                             # /ws/runs/{run_id}/logs
```

### Complete API Endpoint Reference

#### Auth — `routers/auth.py`
```
POST   /auth/login                    Body: {token: string}  → {access_token, user}
GET    /auth/github/callback          Query: code, state     → redirect + set cookie
POST   /auth/logout                   → 200
GET    /auth/me                       → {login, avatar_url, name}
```

#### Projects — `routers/projects.py`
```
GET    /projects                      → Project[]
POST   /projects                      Body: CreateProjectInput → Project
GET    /projects/{project_id}         → Project
PUT    /projects/{project_id}         Body: UpdateProjectInput → Project
DELETE /projects/{project_id}         → 204
```

#### Runs — `routers/runs.py`
```
GET    /projects/{project_id}/runs           Query: page, limit, status, branch → RunPage
POST   /projects/{project_id}/runs           Body: TriggerRunInput → Run (triggers Celery)
GET    /projects/{project_id}/runs/{run_id}  → Run (with run_stages[])
DELETE /projects/{project_id}/runs/{run_id}  → 204 (cancel if running)
```

#### Reports — `routers/reports.py`
```
GET    /runs/{run_id}/report           → merged_summary.json (JSON)
GET    /runs/{run_id}/report/html      → report.html (HTML, streamed)
GET    /runs/{run_id}/report/gate      → gate_decision.json
GET    /runs/{run_id}/artifacts        → list of artifact paths in MinIO
GET    /runs/{run_id}/artifacts/{path} → redirect to MinIO presigned URL
```

#### Config — `routers/config.py`
```
GET    /projects/{project_id}/config   → ProjectConfig
PUT    /projects/{project_id}/config   Body: ProjectConfigInput → ProjectConfig
POST   /projects/{project_id}/config/export   → qube.config.yaml (file download)
POST   /projects/{project_id}/config/import   Body: YAML file → ProjectConfig
```

#### GitHub — `routers/github.py`
```
GET    /github/orgs                   → string[] (organisations for authed user)
GET    /github/repos?org=             → Repo[]
GET    /github/branches?org=&repo=    → Branch[]
GET    /github/commits?org=&repo=&branch=&limit=20  → Commit[]
POST   /github/webhook/test/{project_id}   → 200 (verify webhook connectivity)
POST   /webhooks/github/{project_id}       Body: GitHub webhook payload → 200
```

### Key Pydantic Schemas

```python
# schemas/run.py

class TriggerRunInput(BaseModel):
    branch: str
    commit_sha: Optional[str] = None    # If None, HEAD of branch is used
    stages: Optional[list[str]] = None  # If None, all enabled stages run
    override_config: Optional[dict] = None  # Ad-hoc config override for this run only

class RunStageOut(BaseModel):
    stage: str
    status: str
    gate_impact: Optional[str]
    started_at: Optional[datetime]
    completed_at: Optional[datetime]
    total: int
    passed: int
    failed: int
    artifact_path: Optional[str]

class RunOut(BaseModel):
    id: str
    project_id: UUID
    branch: str
    commit_sha: str
    commit_message: Optional[str]
    actor: Optional[str]
    triggered_by: str
    status: str
    gate_decision: Optional[str]
    started_at: Optional[datetime]
    completed_at: Optional[datetime]
    stages: list[RunStageOut] = []
    created_at: datetime
```

### Auth Implementation

```python
# auth.py
# GitHub PAT auth: user provides PAT, we verify it against GitHub API,
# then issue our own JWT for session management.

async def login_with_pat(token: str) -> dict:
    async with httpx.AsyncClient() as client:
        r = await client.get(
            "https://api.github.com/user",
            headers={"Authorization": f"token {token}",
                     "Accept": "application/vnd.github.v3+json"}
        )
        r.raise_for_status()
        gh_user = r.json()

    # Store encrypted PAT for repo operations
    encrypted = encrypt(token, settings.ENCRYPTION_KEY)
    await db.execute(
        "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value=$2",
        ["github_token_encrypted", encrypted]
    )

    jwt_payload = {
        "sub": gh_user["login"],
        "name": gh_user.get("name"),
        "avatar_url": gh_user.get("avatar_url"),
        "exp": datetime.utcnow() + timedelta(days=7)
    }
    access_token = jwt.encode(jwt_payload, settings.JWT_SECRET, algorithm="HS256")
    return {"access_token": access_token, "user": gh_user}
```

### Run Trigger Logic

```python
# routers/runs.py — POST /projects/{project_id}/runs

@router.post("/{project_id}/runs")
async def trigger_run(
    project_id: UUID,
    body: TriggerRunInput,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user)
):
    project = db.query(Project).filter_by(id=project_id).first()
    config = db.query(ProjectConfig).filter_by(project_id=project_id).first()

    # Resolve commit SHA if not provided
    sha = body.commit_sha or await github_api.get_head_sha(
        project.github_org, project.github_repo, body.branch
    )
    commit_info = await github_api.get_commit(
        project.github_org, project.github_repo, sha
    )

    # Create run record
    run_id = f"run_{datetime.utcnow().strftime('%Y%m%d_%H%M%S')}_{uuid4().hex[:8]}"
    run = Run(
        id=run_id,
        project_id=project_id,
        branch=body.branch,
        commit_sha=sha,
        commit_message=commit_info["message"][:200],
        actor=current_user["sub"],
        triggered_by="manual",
        status="queued",
        stages_config=config.to_dict(),   # Snapshot config at run time
    )
    db.add(run)
    db.commit()

    # Create pending stage records for all enabled stages
    enabled_stages = _get_enabled_stages(config, body.stages)
    for stage_name in enabled_stages:
        db.add(RunStage(run_id=run_id, stage=stage_name, status="pending"))
    db.commit()

    # Kick off Celery pipeline
    from orchestrator.pipeline.dag import run_pipeline
    run_pipeline.delay(run_id=run_id, project_id=str(project_id))

    return RunOut.from_orm(run)
```

---

## 7. BACKEND — ORCHESTRATOR (CELERY DAG)

### `celery_app.py`

```python
from celery import Celery

celery_app = Celery(
    "qube",
    broker=settings.REDIS_URL,           # DB 0
    backend=settings.REDIS_URL,
    include=["pipeline.tasks.*"]
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_track_started=True,
    task_acks_late=True,                  # Only ack after task completes
    worker_prefetch_multiplier=1,         # One task at a time per worker
    task_routes={
        "pipeline.tasks.sync_github.*":   {"queue": "git"},
        "pipeline.tasks.run_*":           {"queue": "runners"},
        "pipeline.tasks.merge_report":    {"queue": "report"},
        "pipeline.tasks.finalize_gate":   {"queue": "report"},
    }
)
```

### `pipeline/dag.py` — The Main Pipeline

```python
from celery import chain, group, chord
from pipeline.tasks import (
    sync_github, run_playwright, run_k6, run_zap,
    run_newman, run_artillery, run_lighthouse,
    run_trivy, run_semgrep, merge_report, finalize_gate
)

@celery_app.task(bind=True)
def run_pipeline(self, run_id: str, project_id: str):
    """
    Execution order:
    1. sync_github (sequential — must complete before anything else)
    2. All enabled test stages in parallel (group)
    3. merge_report (sequential — needs all stage outputs)
    4. finalize_gate (sequential — needs merged report)
    """
    config = load_config(project_id)
    enabled = get_enabled_stages(config)

    # Build parallel group of test tasks
    test_tasks = []
    if "playwright" in enabled:
        test_tasks.append(run_playwright.s(run_id, project_id))
    if "k6" in enabled:
        test_tasks.append(run_k6.s(run_id, project_id))
    if "zap" in enabled:
        test_tasks.append(run_zap.s(run_id, project_id))
    if "newman" in enabled:
        test_tasks.append(run_newman.s(run_id, project_id))
    if "artillery" in enabled:
        test_tasks.append(run_artillery.s(run_id, project_id))
    if "lighthouse" in enabled:
        test_tasks.append(run_lighthouse.s(run_id, project_id))
    if "trivy" in enabled:
        test_tasks.append(run_trivy.s(run_id, project_id))
    if "semgrep" in enabled:
        test_tasks.append(run_semgrep.s(run_id, project_id))

    pipeline = chain(
        sync_github.s(run_id, project_id),
        group(test_tasks),           # All tests run in parallel
        merge_report.s(run_id),      # Receives list of stage results
        finalize_gate.s(run_id),     # Receives merged summary
    )
    pipeline.apply_async()
```

### Task Pattern — Every Stage Task Follows This

```python
# pipeline/tasks/run_k6.py

@celery_app.task(bind=True, max_retries=1, default_retry_delay=10)
def run_k6(self, run_id: str, project_id: str) -> dict:
    """
    1. Update run_stages: status=running
    2. Publish 'stage_update' event via Redis pub/sub
    3. Spawn Docker container: qube-k6-worker
    4. Stream container logs → publish 'log_line' events
    5. Wait for container exit
    6. Read k6_result.json from artifact volume
    7. Update run_stages: status=passed|failed, total/passed/failed counts
    8. Publish 'stage_update' event
    9. Return normalized stage_result dict
    """
    stage = "k6"
    update_stage_status(run_id, stage, "running")
    publish_event(run_id, {"type": "stage_update", "stage": stage, "status": "running"})

    config = load_config(project_id)
    artifact_dir = f"/artifacts/{run_id}/k6"
    repo_dir = f"/repos/{project_id}"
    os.makedirs(artifact_dir, exist_ok=True)

    docker_client = docker.from_env()
    try:
        container = docker_client.containers.run(
            image="qube-k6-worker:latest",
            detach=True,
            environment={
                "K6_SCRIPT": f"/repo/{config.k6_script_path}",
                "K6_VUS": str(config.k6_vus),
                "K6_DURATION": config.k6_duration,
                "TARGET_URL": config.target_base_url,
                "OUTPUT_DIR": "/artifacts",
                "RUN_ID": run_id,
            },
            volumes={
                repo_dir: {"bind": "/repo", "mode": "ro"},
                artifact_dir: {"bind": "/artifacts", "mode": "rw"},
            },
            remove=False,
        )

        # Stream logs to Redis pub/sub for WebSocket forwarding
        for log_line in container.logs(stream=True, follow=True):
            publish_event(run_id, {
                "type": "log_line",
                "stage": stage,
                "data": {"line": log_line.decode().rstrip()}
            })

        container.wait()
        exit_code = container.attrs["State"]["ExitCode"]
        container.remove()

    except Exception as e:
        update_stage_status(run_id, stage, "failed", error_msg=str(e))
        publish_event(run_id, {"type": "stage_update", "stage": stage, "status": "failed"})
        return make_error_result(run_id, stage, str(e))

    # Read normalized result written by the worker container
    result_path = f"{artifact_dir}/k6_result.json"
    with open(result_path) as f:
        result = json.load(f)

    # Validate against stage_result schema
    validate_stage_result(result)

    update_stage_status(
        run_id, stage,
        "passed" if result["status"] == "passed" else "failed",
        total=result["summary"]["total"],
        passed=result["summary"]["passed"],
        failed=result["summary"]["failed"],
        gate_impact=result["gate_impact"],
    )
    publish_event(run_id, {
        "type": "stage_update",
        "stage": stage,
        "status": result["status"],
        "data": result["summary"]
    })

    # Upload to MinIO
    upload_artifact(f"{run_id}/k6/k6_result.json", result_path)

    return result  # Returned to group(), collected by merge_report
```

### `tasks/sync_github.py`

```python
@celery_app.task(bind=True)
def sync_github(self, run_id: str, project_id: str) -> dict:
    """
    1. Get run record: branch, commit_sha, project
    2. Update run: status=running, started_at=now
    3. git fetch origin <branch>
    4. git checkout <commit_sha>
    5. Verify no local conflicts (abort if dirty)
    6. Update run record with verified sha
    7. Return {"repo_path": str, "sha": str, "branch": str}
    """
    run = get_run(run_id)
    project = get_project(project_id)
    repo_dir = f"/repos/{project_id}"

    update_run(run_id, status="running", started_at=datetime.utcnow())
    publish_event(run_id, {"type": "run_update", "status": "running"})

    github_svc.sync_repo(
        org=project.github_org,
        repo=project.github_repo,
        branch=run.branch,
        sha=run.commit_sha,
        dest=repo_dir,
    )

    return {"repo_path": repo_dir, "sha": run.commit_sha, "branch": run.branch}
```

### `tasks/merge_report.py`

```python
@celery_app.task(bind=True)
def merge_report(self, stage_results: list[dict], run_id: str) -> dict:
    """
    Receives list of stage_result dicts from the parallel group.
    Merges into merged_summary.json and writes report.html.
    """
    merged = report_svc.merge(run_id, stage_results)
    
    # Write merged_summary.json
    output_path = f"/artifacts/{run_id}/merged_summary.json"
    with open(output_path, "w") as f:
        json.dump(merged, f, indent=2)
    upload_artifact(f"{run_id}/merged_summary.json", output_path)

    # Render HTML report
    html = report_svc.render_html(merged)
    html_path = f"/artifacts/{run_id}/report.html"
    with open(html_path, "w") as f:
        f.write(html)
    upload_artifact(f"{run_id}/report.html", html_path)

    return merged
```

### `tasks/finalize_gate.py`

```python
@celery_app.task(bind=True)
def finalize_gate(self, merged_summary: dict, run_id: str):
    """
    Evaluates gate policy → PASS|WARN|BLOCK.
    Posts GitHub commit status.
    Sends Slack notification if configured.
    """
    config = load_config_for_run(run_id)
    gate_result = gate_engine.evaluate(merged_summary, config)

    # Write gate_decision.json
    gate_path = f"/artifacts/{run_id}/gate_decision.json"
    with open(gate_path, "w") as f:
        json.dump(gate_result, f, indent=2)
    upload_artifact(f"{run_id}/gate_decision.json", gate_path)

    # Update run record
    update_run(run_id,
        status="completed",
        gate_decision=gate_result["decision"],
        completed_at=datetime.utcnow()
    )

    # GitHub commit status
    if config.github_post_status:
        github_svc.post_commit_status(run_id, gate_result["decision"])

    # Slack notification
    if config.slack_webhook_url and should_notify(config, gate_result["decision"]):
        send_slack_notification(config.slack_webhook_url, run_id, gate_result)

    # Final event to WebSocket subscribers
    publish_event(run_id, {
        "type": "run_complete",
        "status": "completed",
        "gate_decision": gate_result["decision"],
    })
```

---

## 8. BACKEND — GITHUB SERVICE

### `github-svc/clone.py`

```python
import subprocess, os, shlex

class GitHubRepoSync:
    def sync_repo(self, org: str, repo: str, branch: str, sha: str, dest: str):
        remote_url = f"https://{self.token}@github.com/{org}/{repo}.git"

        if not os.path.exists(os.path.join(dest, ".git")):
            # First clone
            self._run(["git", "clone", "--depth=50", remote_url, dest])
        else:
            # Subsequent runs: fetch only
            self._run(["git", "-C", dest, "remote", "set-url", "origin", remote_url])
            self._run(["git", "-C", dest, "fetch", "origin", branch, "--depth=50"])

        # Ensure clean working tree
        status = subprocess.check_output(["git", "-C", dest, "status", "--porcelain"]).decode()
        if status.strip():
            self._run(["git", "-C", dest, "reset", "--hard", "HEAD"])
            self._run(["git", "-C", dest, "clean", "-fd"])

        # Checkout exact SHA
        self._run(["git", "-C", dest, "checkout", sha])

    def _run(self, cmd: list):
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            raise RuntimeError(f"Git error: {result.stderr}")
```

### `github-svc/api.py`

```python
class GitHubAPI:
    BASE = "https://api.github.com"

    async def get_orgs(self) -> list[dict]:
        return await self._get("/user/orgs")

    async def get_repos(self, org: str) -> list[dict]:
        return await self._get(f"/orgs/{org}/repos?per_page=100&sort=updated")

    async def get_branches(self, org: str, repo: str) -> list[dict]:
        return await self._get(f"/repos/{org}/{repo}/branches?per_page=100")

    async def get_commits(self, org: str, repo: str, branch: str, limit: int = 20) -> list[dict]:
        return await self._get(f"/repos/{org}/{repo}/commits?sha={branch}&per_page={limit}")

    async def get_head_sha(self, org: str, repo: str, branch: str) -> str:
        data = await self._get(f"/repos/{org}/{repo}/branches/{branch}")
        return data["commit"]["sha"]

    async def post_commit_status(self, org: str, repo: str, sha: str, state: str, run_id: str):
        # state: 'success' | 'failure' | 'pending' | 'error'
        gh_state = {"PASS": "success", "WARN": "success", "BLOCK": "failure"}.get(state, "error")
        await self._post(f"/repos/{org}/{repo}/statuses/{sha}", {
            "state": gh_state,
            "target_url": f"{settings.QUBE_BASE_URL}/dashboard/{project_id}/runs/{run_id}/report",
            "description": f"QUBE gate: {state}",
            "context": "qube/quality-gate"
        })

    async def _get(self, path: str) -> dict | list:
        async with httpx.AsyncClient() as client:
            r = await client.get(
                f"{self.BASE}{path}",
                headers=self._headers(),
                timeout=10
            )
            r.raise_for_status()
            return r.json()
```

---

## 9. BACKEND — TEST WORKERS (DOCKER)

Each worker is a minimal Docker container. Its only job: run the tool, write `{tool}_result.json` to the mounted `/artifacts` directory.

### Normalized `stage_result.json` Schema

```json
{
  "$schema": "...",
  "stage": "k6",
  "run_id": "run_20240410_abc123",
  "tool": "k6",
  "tool_version": "0.49.0",
  "started_at": "2024-04-10T09:00:00Z",
  "completed_at": "2024-04-10T09:02:00Z",
  "status": "passed",
  "gate_impact": "pass",
  "summary": {
    "total": 500,
    "passed": 498,
    "failed": 2,
    "skipped": 0
  },
  "findings": [
    {
      "id": "f_001",
      "title": "p95 latency exceeded threshold",
      "severity": "high",
      "category": "performance",
      "file": null,
      "line": null,
      "error_message": "p95=4200ms > threshold 4000ms",
      "evidence": {"p95_ms": 4200, "threshold_ms": 4000},
      "screenshot_path": null,
      "cwe": null,
      "cvss": null
    }
  ],
  "metrics": {
    "p50_ms": 210,
    "p95_ms": 4200,
    "p99_ms": 6100,
    "error_rate": 0.004,
    "rps": 48.2,
    "vus_peak": 50
  },
  "artifacts": [
    "k6_result.json",
    "k6_summary.html"
  ]
}
```

### k6 Worker — `workers/k6/runner.sh`

```bash
#!/bin/sh
set -e

OUTPUT_JSON="/artifacts/k6_raw.json"
RESULT_JSON="/artifacts/k6_result.json"

# Run k6, output JSON summary
k6 run \
  --vus "$K6_VUS" \
  --duration "$K6_DURATION" \
  --out json="$OUTPUT_JSON" \
  --summary-export "/artifacts/k6_summary.json" \
  "$K6_SCRIPT"

EXIT_CODE=$?

# Parse k6 summary and write normalized stage_result.json
node /app/parse_k6.js \
  --raw "$OUTPUT_JSON" \
  --summary "/artifacts/k6_summary.json" \
  --output "$RESULT_JSON" \
  --run-id "$RUN_ID" \
  --p95-warn "$K6_P95_WARN_MS" \
  --p95-block "$K6_P95_BLOCK_MS" \
  --error-rate-block "$K6_ERROR_RATE_BLOCK"
```

### Playwright Worker — `workers/playwright/runner.js`

```javascript
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const repoPath = process.env.REPO_PATH;
const artifactDir = process.env.OUTPUT_DIR;
const runId = process.env.RUN_ID;
const testDir = process.env.PLAYWRIGHT_TEST_DIR || 'tests';
const browser = process.env.PLAYWRIGHT_BROWSER || 'chromium';

// Run Playwright with JSON reporter
try {
  execSync(
    `npx playwright test --reporter=json --output="${artifactDir}/playwright-results" ` +
    `--browser=${browser} ${path.join(repoPath, testDir)}`,
    {
      cwd: repoPath,
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: `${artifactDir}/playwright_raw.json` },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
} catch (e) {
  // Non-zero exit is expected when tests fail; continue to parse
}

// Parse Playwright JSON output → normalized stage_result.json
const raw = JSON.parse(fs.readFileSync(`${artifactDir}/playwright_raw.json`));
const result = normalizePlaywrightOutput(raw, runId, artifactDir);
fs.writeFileSync(`${artifactDir}/playwright_result.json`, JSON.stringify(result, null, 2));

function normalizePlaywrightOutput(raw, runId, artifactDir) {
  const findings = [];
  let passed = 0, failed = 0, skipped = 0;

  for (const suite of raw.suites || []) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        const status = test.results[0]?.status;
        if (status === 'passed') passed++;
        else if (status === 'skipped') skipped++;
        else {
          failed++;
          findings.push({
            id: `f_${findings.length + 1}`.padStart(6, '0'),
            title: spec.title,
            severity: spec.title.toLowerCase().includes('critical') ? 'critical' : 'high',
            category: 'functional',
            file: spec.file,
            line: spec.line,
            error_message: test.results[0]?.error?.message?.substring(0, 500),
            screenshot_path: test.results[0]?.attachments
              ?.find(a => a.name === 'screenshot')?.path?.replace(artifactDir + '/', '') ?? null,
          });
        }
      }
    }
  }

  const total = passed + failed + skipped;
  const gate_impact = failed > 0 ? 'block' : 'pass';

  return {
    stage: 'playwright',
    run_id: runId,
    tool: 'playwright',
    tool_version: require('@playwright/test/package.json').version,
    status: failed > 0 ? 'failed' : 'passed',
    gate_impact,
    summary: { total, passed, failed, skipped },
    findings,
    metrics: { pass_rate: total > 0 ? passed / total : 1 },
    artifacts: ['playwright_result.json']
  };
}
```

### OWASP ZAP Worker — `workers/zap/runner.sh`

```bash
#!/bin/sh
# ZAP runs via Docker image: ghcr.io/zaproxy/zaproxy:stable

ZAP_REPORT="/artifacts/zap_report.json"
RESULT="/artifacts/zap_result.json"

# Run ZAP active scan
/zap/zap.sh -cmd \
  -quickurl "$TARGET_URL" \
  -quickprogress \
  -quickout "$ZAP_REPORT"

# Parse ZAP JSON report → normalized stage_result.json
python3 /app/parse_zap.py \
  --input "$ZAP_REPORT" \
  --output "$RESULT" \
  --run-id "$RUN_ID" \
  --high-block "$ZAP_HIGH_BLOCK" \
  --medium-warn "$ZAP_MEDIUM_WARN"
```

---

## 10. BACKEND — REPORT SERVICE

### `report-svc/merger.py`

```python
def merge(run_id: str, stage_results: list[dict]) -> dict:
    """
    Combine all stage_result.json files into merged_summary.json.
    """
    all_findings = []
    stage_summaries = {}

    for result in stage_results:
        stage = result["stage"]
        stage_summaries[stage] = {
            "status": result["status"],
            "gate_impact": result["gate_impact"],
            "summary": result["summary"],
            "metrics": result.get("metrics", {}),
            "tool": result["tool"],
            "tool_version": result.get("tool_version"),
            "started_at": result["started_at"],
            "completed_at": result["completed_at"],
        }
        for finding in result.get("findings", []):
            finding["stage"] = stage
            finding["run_id"] = run_id
            all_findings.append(finding)

    # Sort findings: critical → high → medium → low
    severity_order = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}
    all_findings.sort(key=lambda f: severity_order.get(f.get("severity", "info"), 5))

    return {
        "run_id": run_id,
        "generated_at": datetime.utcnow().isoformat() + "Z",
        "stages": stage_summaries,
        "findings": all_findings,
        "totals": {
            "findings": len(all_findings),
            "critical": sum(1 for f in all_findings if f.get("severity") == "critical"),
            "high": sum(1 for f in all_findings if f.get("severity") == "high"),
            "medium": sum(1 for f in all_findings if f.get("severity") == "medium"),
            "low": sum(1 for f in all_findings if f.get("severity") == "low"),
        }
    }
```

---

## 11. BACKEND — GATE ENGINE

### `report-svc/gate_engine.py`

```python
def evaluate(merged_summary: dict, config: ProjectConfig) -> dict:
    """
    Evaluate gate policy against merged findings.
    Decision rules (in priority order):
    1. Any critical finding → BLOCK (unless override flag)
    2. Any high security finding (ZAP/Trivy) + config.zap_high_block → BLOCK
    3. k6 p95 > block threshold → BLOCK
    4. k6 error rate > block threshold → BLOCK
    5. Playwright critical path failure → BLOCK
    6. Any high finding (any stage) → WARN
    7. Any medium finding → WARN or OBSERVE
    8. All clear → PASS
    """
    decision = "PASS"
    reasons = []
    stage_decisions = {}

    findings = merged_summary.get("findings", [])
    stages = merged_summary.get("stages", {})

    # --- Functional gate ---
    if "playwright" in stages:
        pw = stages["playwright"]
        critical_failures = [f for f in findings if f["stage"] == "playwright" and f["severity"] in ("critical", "high")]
        if critical_failures and config.playwright_gate_impact == "block_on_critical":
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"Playwright: {len(critical_failures)} critical/high failures")
            stage_decisions["playwright"] = "BLOCK"
        else:
            stage_decisions["playwright"] = "WARN" if pw["summary"]["failed"] > 0 else "PASS"

    # --- Performance gate ---
    if "k6" in stages:
        k6 = stages["k6"]
        p95 = k6.get("metrics", {}).get("p95_ms", 0)
        err = k6.get("metrics", {}).get("error_rate", 0)
        if p95 > config.k6_p95_block_ms or err > config.k6_error_rate_block:
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"k6: p95={p95}ms, error_rate={err:.2%}")
            stage_decisions["k6"] = "BLOCK"
        elif p95 > config.k6_p95_warn_ms:
            decision = _escalate(decision, "WARN")
            reasons.append(f"k6: p95={p95}ms exceeds warn threshold")
            stage_decisions["k6"] = "WARN"
        else:
            stage_decisions["k6"] = "PASS"

    # --- Security gate ---
    if "zap" in stages:
        sec_high = [f for f in findings if f["stage"] == "zap" and f["severity"] in ("critical", "high")]
        sec_med = [f for f in findings if f["stage"] == "zap" and f["severity"] == "medium"]
        if sec_high and config.zap_high_block:
            decision = _escalate(decision, "BLOCK")
            reasons.append(f"ZAP: {len(sec_high)} high/critical security findings")
            stage_decisions["zap"] = "BLOCK"
        elif sec_med and config.zap_medium_warn:
            decision = _escalate(decision, "WARN")
            stage_decisions["zap"] = "WARN"
        else:
            stage_decisions["zap"] = "PASS"

    return {
        "run_id": merged_summary["run_id"],
        "decision": decision,
        "reasons": reasons,
        "stage_decisions": stage_decisions,
        "evaluated_at": datetime.utcnow().isoformat() + "Z",
        "policy_snapshot": _config_to_policy_dict(config),
    }

def _escalate(current: str, new: str) -> str:
    order = {"PASS": 0, "WARN": 1, "BLOCK": 2}
    return new if order[new] > order[current] else current
```

---

## 12. BACKEND — WEBSOCKET LOG STREAMING

### `websockets/log_stream.py`

```python
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
import redis.asyncio as aioredis
import json

router = APIRouter()

@router.websocket("/ws/runs/{run_id}/logs")
async def stream_run_logs(websocket: WebSocket, run_id: str):
    """
    WebSocket endpoint. Client connects once; receives all events for that run.
    Events are published to Redis channel `run:{run_id}:events` by Celery workers.
    """
    await websocket.accept()

    # Verify run exists and client is authorized (check JWT in query param)
    token = websocket.query_params.get("token")
    if not verify_jwt(token):
        await websocket.close(code=1008)
        return

    r = aioredis.from_url(settings.REDIS_URL.replace("/0", "/1"))
    pubsub = r.pubsub()
    channel = f"run:{run_id}:events"
    await pubsub.subscribe(channel)

    # Send current run state immediately on connect
    current_state = await get_current_run_state(run_id)
    await websocket.send_json({"type": "init", "data": current_state})

    try:
        async for message in pubsub.listen():
            if message["type"] == "message":
                event = json.loads(message["data"])
                await websocket.send_json(event)

                # Close WebSocket when run finishes
                if event.get("type") == "run_complete":
                    await websocket.close(code=1000)
                    break
    except WebSocketDisconnect:
        pass
    finally:
        await pubsub.unsubscribe(channel)
        await r.aclose()
```

### `shared/events.py` — Publish from Celery Workers

```python
import redis, json

_redis = redis.Redis.from_url(settings.REDIS_URL.replace("/0", "/1"))

def publish_event(run_id: str, event: dict):
    event["run_id"] = run_id
    event["ts"] = datetime.utcnow().isoformat() + "Z"
    _redis.publish(f"run:{run_id}:events", json.dumps(event))
```

---

## 13. FRONTEND — ARCHITECTURE & DESIGN SYSTEM

### Technology Stack
- **Framework:** Next.js 14 (App Router, Server Components where data is static, Client Components for interactive UI)
- **Language:** TypeScript strict mode
- **Styling:** Tailwind CSS + shadcn/ui components
- **State:** Zustand (client global state) + React Query (server state + caching)
- **Charts:** Recharts
- **Terminal:** xterm.js + xterm-addon-fit
- **HTTP:** axios with interceptors
- **WebSocket:** native WebSocket API with custom reconnect logic
- **Forms:** react-hook-form + zod validation
- **Icons:** lucide-react

### Design System Tokens (Tailwind + CSS vars)

```css
/* globals.css */
:root {
  --qube-bg: #0a0b0e;
  --qube-surface: #111318;
  --qube-border: #1e2130;
  --qube-text: #e2e4ed;
  --qube-muted: #6b7280;
  --qube-accent: #3b82f6;        /* blue-500 */
  --qube-pass: #22c55e;          /* green-500 */
  --qube-warn: #f59e0b;          /* amber-500 */
  --qube-block: #ef4444;         /* red-500 */
  --qube-code-bg: #0d1117;
  --font-mono: 'JetBrains Mono', monospace;
}
```

### Design Language
Dark, dense, engineering-tool aesthetic. Think: Vercel dashboard + Datadog + Linear. Monochromatic with semantic color only for gate decisions (green/amber/red). Compact layout. No decorative gradients. Monospace font for all code, logs, SHAs, and metric values.

---

## 14. FRONTEND — PAGE: LOGIN

**Route:** `/login`  
**Auth:** Public (redirects to `/dashboard` if session exists)

### Layout
Full-screen centered card. QUBE wordmark top. Two options: GitHub PAT input (text field, hidden input) or "Connect GitHub App" button. On PAT submit → POST `/auth/login` → store JWT → redirect `/dashboard`.

### Component: `LoginForm.tsx`
```tsx
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/stores/authStore";
import { api } from "@/lib/api/client";

export default function LoginForm() {
  const [pat, setPat] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setSession = useAuthStore(s => s.setSession);
  const router = useRouter();

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.post("/auth/login", { token: pat });
      setSession(data.access_token, data.user);
      router.push("/dashboard");
    } catch {
      setError("Invalid GitHub token or insufficient scopes.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 w-full max-w-sm">
      <input
        type="password"
        placeholder="GitHub Personal Access Token"
        value={pat}
        onChange={e => setPat(e.target.value)}
        className="input-field font-mono text-sm"
        onKeyDown={e => e.key === "Enter" && handleLogin()}
      />
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <button onClick={handleLogin} disabled={loading || !pat} className="btn-primary">
        {loading ? "Connecting..." : "Connect with GitHub"}
      </button>
    </div>
  );
}
```

---

## 15. FRONTEND — PAGE: DASHBOARD (PROJECT LIST)

**Route:** `/dashboard`  
**Auth:** Required  
**Data:** `GET /projects`

### What It Shows
- Header: "Projects" + "New Project" button
- Grid of project cards (name, org/repo, last run gate badge, last run timestamp, quality score)
- Empty state: "Connect your first repository"

### New Project Modal
Form fields: Project name · GitHub org (dropdown, fetched from `/github/orgs`) · Repo (dropdown, fetched when org selected) · Default branch · Save → POST `/projects` → redirect to project overview.

---

## 16. FRONTEND — PAGE: PROJECT OVERVIEW

**Route:** `/dashboard/[projectId]`  
**Data:** `GET /projects/{id}`, `GET /projects/{id}/runs?limit=10`

### Layout (3-section)
1. **Header bar:** Project name · `org/repo` badge · "New Run" button · "Config" link
2. **Metric cards row (4 cards):**
   - Quality Score (weighted ring chart: functional 40%, security 35%, performance 25%)
   - Last run gate decision (color badge + timestamp)
   - Total runs (count)
   - Active blockers (count across last 5 runs)
3. **Recent runs table** (10 rows): run ID · branch · SHA (7 chars) · triggered by · gate badge · duration · timestamp · "View" link

### `QualityScoreRing.tsx`
```tsx
// Recharts RadialBarChart showing weighted score 0-100
// Color: green >80, amber 60-80, red <60
```

---

## 17. FRONTEND — PAGE: NEW RUN

**Route:** `/dashboard/[projectId]/runs/new`  
**Auth:** Required

### Form Fields
1. **Branch selector** — dropdown (`GET /github/branches?org=&repo=`), default = project default branch
2. **Commit picker** — dropdown of last 20 commits (`GET /github/commits?...`) OR manual SHA input. Shows: SHA (7) · message (60 chars) · author · relative time
3. **Stages** — toggle list (one per enabled stage): Playwright · k6 · ZAP · Newman · Artillery · Lighthouse · Trivy · Semgrep. Default: all enabled in project config. User can disable any for this run.
4. **Config overrides** — collapsible section. k6: override VUs + duration. ZAP: override scan type.
5. **"Start Run"** button → POST `/projects/{id}/runs` → redirect to `/runs/{runId}` live console

---

## 18. FRONTEND — PAGE: LIVE RUN CONSOLE

**Route:** `/dashboard/[projectId]/runs/[runId]`  
**Real-time:** WebSocket `/ws/runs/{runId}/logs?token={jwt}`

### Layout (3-panel)

#### Panel 1 — Top bar (run metadata)
- Run ID · Branch · SHA (link to GitHub commit) · Triggered by · Started at · Elapsed timer

#### Panel 2 — Stage progress bar + status grid
```
[GitHub Sync ✓] [Playwright ✓] [k6 running...] [ZAP queued] [Newman queued]
```
Each stage chip shows: icon · name · status badge · pass/fail count (updates in real time)

#### Panel 3 — Split layout (60/40)
- **Left: Log terminal** (Xterm.js, dark, monospace, auto-scrolls)
  - Log lines stream in via WebSocket
  - Stage header lines injected as colored separators: `=== PLAYWRIGHT ===`
  - Filter buttons: All · Playwright · k6 · ZAP

- **Right: Gate decision panel**
  - Shows current highest gate impact: large colored badge (BLOCK/WARN/PASS)
  - Updates in real time as each stage completes
  - On run complete: show final gate + "View Report" button + "View run history" link

### WebSocket Client — `lib/websocket.ts`

```typescript
export class RunWebSocket {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnects = 5;

  constructor(
    private runId: string,
    private token: string,
    private onEvent: (event: RunEvent) => void
  ) {}

  connect() {
    const url = `${process.env.NEXT_PUBLIC_WS_URL}/ws/runs/${this.runId}/logs?token=${this.token}`;
    this.ws = new WebSocket(url);

    this.ws.onmessage = (e) => {
      const event: RunEvent = JSON.parse(e.data);
      this.onEvent(event);
    };

    this.ws.onclose = (e) => {
      if (e.code !== 1000 && this.reconnectAttempts < this.maxReconnects) {
        setTimeout(() => {
          this.reconnectAttempts++;
          this.connect();
        }, 1000 * 2 ** this.reconnectAttempts);
      }
    };
  }

  disconnect() {
    this.ws?.close(1000);
  }
}
```

### Zustand Run Store — `lib/stores/runStore.ts`

```typescript
interface StageState {
  status: "pending" | "running" | "passed" | "failed" | "skipped";
  total: number;
  passed: number;
  failed: number;
  gate_impact?: string;
}

interface RunLiveState {
  run_id: string;
  status: string;
  gate_decision: string | null;
  stages: Record<string, StageState>;
  logs: LogLine[];    // Last 2000 lines, ring buffer
}

interface RunStore {
  liveRun: RunLiveState | null;
  initRun: (init: RunLiveState) => void;
  applyEvent: (event: RunEvent) => void;  // WebSocket event handler
}

const useRunStore = create<RunStore>((set) => ({
  liveRun: null,
  initRun: (init) => set({ liveRun: init }),
  applyEvent: (event) => set((state) => {
    if (!state.liveRun) return state;
    const run = { ...state.liveRun };

    if (event.type === "stage_update") {
      run.stages[event.stage] = {
        ...run.stages[event.stage],
        status: event.status,
        ...(event.data ?? {}),
      };
    } else if (event.type === "log_line") {
      const line: LogLine = { stage: event.stage, text: event.data.line, ts: event.ts };
      run.logs = [...run.logs.slice(-1999), line];
    } else if (event.type === "gate_update") {
      run.gate_decision = event.data.decision;
    } else if (event.type === "run_complete") {
      run.status = "completed";
      run.gate_decision = event.gate_decision;
    }

    return { liveRun: run };
  }),
}));
```

---

## 19. FRONTEND — PAGE: REPORT VIEWER

**Route:** `/dashboard/[projectId]/runs/[runId]/report`  
**Data:** `GET /runs/{runId}/report` (JSON), `GET /runs/{runId}/report/gate`

### Layout
Tab bar at top (6 tabs). Content area below. Export button (HTML / JSON download). Share link button (copies read-only URL).

### Tab 1 — Summary
- Large gate badge (BLOCK/WARN/PASS) + reasons list
- 4 metric cards: Total findings · Critical+High · Pass rate · Total duration
- Stage summary table: stage · tool · status · passed · failed · gate impact · duration
- Quality score ring (weighted)

### Tab 2 — Functional (Playwright results)
- Filter bar: status (all/failed/passed) · severity · file path search
- Table columns: Title · File:Line · Severity · Status · Error message · Screenshot (thumbnail link)
- Clicking a row expands: full error stack · screenshot image

### Tab 3 — Performance (k6 + Artillery + Lighthouse)
- k6 section: p50 / p95 / p99 bars + threshold lines · error rate · RPS · VU ramp chart
- Artillery section: response time distribution · scenario pass/fail
- Lighthouse section: score gauges (Performance / Accessibility / Best Practices / SEO)

### Tab 4 — Security (ZAP + Trivy + Semgrep)
- Filter: severity · tool · category
- Findings table: Risk · Alert name · Evidence · URL/file · CWE · Tool
- Grouped by: Critical → High → Medium → Low

### Tab 5 — API (Newman)
- Collection name · Environment · Total requests · Pass / Fail
- Table: Request name · Method · URL · Status code · Response time · Pass/Fail

### Tab 6 — Gate Trace
- Shows exact policy rules evaluated and their values:
  - `k6 p95 = 3200ms < threshold 4000ms → PASS`
  - `ZAP high findings = 2, zap_high_block=true → BLOCK`
- Config snapshot at run time (key thresholds)

---

## 20. FRONTEND — PAGE: RUN HISTORY

**Route:** `/dashboard/[projectId]/runs`  
**Data:** `GET /projects/{id}/runs?page=1&limit=20&status=&branch=`

### Layout
Filter bar: Status (all/passed/warned/blocked/running/failed) · Branch dropdown · Date range. Table with pagination.

### Table Columns
| Column | Content |
|---|---|
| Run ID | `run_20240410_abc123` (monospace, link to live console or report) |
| Branch | branch name badge |
| Commit | SHA 7 chars + message truncated + author avatar |
| Triggered | manual / webhook + actor login |
| Gate | PASS / WARN / BLOCK colored badge |
| Duration | `8m 42s` |
| Started | relative time (`2 hours ago`) with hover absolute |
| Actions | "View report" link |

---

## 21. FRONTEND — PAGE: TEST CONFIG

**Route:** `/dashboard/[projectId]/config`  
**Data:** `GET /projects/{id}/config`, `PUT /projects/{id}/config`

### Layout
Accordion / tab per stage. "Save" button per section + global "Save all". Each section maps to `ProjectConfig` fields.

### `K6Config.tsx`
```tsx
interface K6ConfigProps {
  config: ProjectConfig;
  onChange: (patch: Partial<ProjectConfig>) => void;
}

export function K6Config({ config, onChange }: K6ConfigProps) {
  return (
    <div className="space-y-4">
      <Toggle
        label="Enable k6 load testing"
        checked={config.k6_enabled}
        onChange={v => onChange({ k6_enabled: v })}
      />
      {config.k6_enabled && (
        <>
          <Field label="Test script path" description="Relative to repo root">
            <Input value={config.k6_script_path}
              onChange={e => onChange({ k6_script_path: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Virtual users (VUs)">
              <NumberInput value={config.k6_vus} min={1} max={1000}
                onChange={v => onChange({ k6_vus: v })} />
            </Field>
            <Field label="Duration">
              <Input value={config.k6_duration} placeholder="2m"
                onChange={e => onChange({ k6_duration: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="p95 warn threshold (ms)">
              <NumberInput value={config.k6_p95_warn_ms}
                onChange={v => onChange({ k6_p95_warn_ms: v })} />
            </Field>
            <Field label="p95 block threshold (ms)">
              <NumberInput value={config.k6_p95_block_ms}
                onChange={v => onChange({ k6_p95_block_ms: v })} />
            </Field>
          </div>
          <Field label="Error rate block threshold" description="e.g. 0.01 = 1%">
            <NumberInput value={config.k6_error_rate_block} step={0.001}
              onChange={v => onChange({ k6_error_rate_block: v })} />
          </Field>
          <SelectField label="Gate impact"
            options={GATE_IMPACT_OPTIONS}
            value={config.k6_gate_impact}
            onChange={v => onChange({ k6_gate_impact: v })} />
        </>
      )}
    </div>
  );
}
```

---

## 22. FRONTEND — PAGE: SETTINGS

**Route:** `/dashboard/settings`

### Sections
1. **GitHub Connection:** Current connected account (avatar + login). Rotate PAT. Disconnect.
2. **Notifications:** Global Slack webhook URL (used as fallback if project has none). Email (future).
3. **Platform:** QUBE base URL (used for GitHub callback links). Timezone display preference.
4. **Danger zone:** Delete all runs older than N days. Reset platform.

---

## 23. FRONTEND — SHARED COMPONENTS

### `GateBadge.tsx`
```tsx
const GateBadge = ({ decision }: { decision: "PASS" | "WARN" | "BLOCK" | null }) => {
  const styles = {
    PASS:  "bg-green-950 text-green-400 border-green-800",
    WARN:  "bg-amber-950 text-amber-400 border-amber-800",
    BLOCK: "bg-red-950 text-red-400 border-red-800",
  };
  if (!decision) return <span className="text-muted text-xs">—</span>;
  return (
    <span className={`font-mono text-xs font-semibold px-2 py-0.5 rounded border ${styles[decision]}`}>
      {decision}
    </span>
  );
};
```

### `SeverityBadge.tsx`
Maps: `critical` → red, `high` → orange, `medium` → amber, `low` → blue, `info` → gray.

### `TrendChart.tsx`
Recharts `LineChart` showing pass rate (0–100%) over last N runs. X-axis: run dates. Y-axis: pass %. Color line by gate decision.

### `StageProgressBar.tsx`
Horizontal strip of stage chips. Each chip: icon + name + status color. Connected by thin lines. Animates left-to-right as stages complete.

### `LogTerminal.tsx`
```tsx
"use client";
import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

interface LogTerminalProps {
  lines: LogLine[];
  filter?: string;    // stage filter
}

export function LogTerminal({ lines, filter }: LogTerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);

  useEffect(() => {
    const term = new Terminal({
      theme: { background: "#0d1117", foreground: "#e2e4ed" },
      fontFamily: "JetBrains Mono, monospace",
      fontSize: 12,
      cursorBlink: false,
      disableStdin: true,
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current!);
    fitAddon.fit();
    termRef.current = term;
    return () => term.dispose();
  }, []);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    term.clear();
    const filtered = filter ? lines.filter(l => l.stage === filter) : lines;
    for (const line of filtered) {
      term.writeln(line.text);
    }
    term.scrollToBottom();
  }, [lines, filter]);

  return <div ref={containerRef} className="h-full w-full" />;
}
```

---

## 24. FRONTEND — STATE MANAGEMENT (ZUSTAND)

### `stores/authStore.ts`
```typescript
interface AuthStore {
  token: string | null;
  user: GHUser | null;
  setSession: (token: string, user: GHUser) => void;
  clearSession: () => void;
}

const useAuthStore = create<AuthStore>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setSession: (token, user) => set({ token, user }),
      clearSession: () => set({ token: null, user: null }),
    }),
    { name: "qube-auth", storage: createJSONStorage(() => localStorage) }
  )
);
```

### `stores/uiStore.ts`
```typescript
interface UIStore {
  sidebarOpen: boolean;
  toasts: Toast[];
  toggleSidebar: () => void;
  addToast: (toast: Toast) => void;
  removeToast: (id: string) => void;
}
```

---

## 25. FRONTEND — API LAYER (REACT QUERY)

### `lib/api/client.ts`

```typescript
import axios from "axios";
import { useAuthStore } from "@/lib/stores/authStore";

export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL,
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      useAuthStore.getState().clearSession();
      window.location.href = "/login";
    }
    return Promise.reject(err);
  }
);
```

### `lib/api/runs.ts`

```typescript
export const useRuns = (projectId: string, filters: RunFilters) =>
  useQuery({
    queryKey: ["runs", projectId, filters],
    queryFn: () => api.get(`/projects/${projectId}/runs`, { params: filters }).then(r => r.data),
    staleTime: 30_000,
  });

export const useRun = (projectId: string, runId: string) =>
  useQuery({
    queryKey: ["run", runId],
    queryFn: () => api.get(`/projects/${projectId}/runs/${runId}`).then(r => r.data),
    refetchInterval: (data) =>
      data?.status === "running" || data?.status === "queued" ? 2000 : false,
  });

export const useTriggerRun = (projectId: string) =>
  useMutation({
    mutationFn: (body: TriggerRunInput) =>
      api.post(`/projects/${projectId}/runs`, body).then(r => r.data),
    onSuccess: (run) => {
      queryClient.invalidateQueries({ queryKey: ["runs", projectId] });
      router.push(`/dashboard/${projectId}/runs/${run.id}`);
    },
  });
```

---

## 26. DATA CONTRACTS & JSON SCHEMAS

### `gate_decision.json`

```json
{
  "run_id": "run_20240410_abc123",
  "decision": "BLOCK",
  "reasons": [
    "Playwright: 5 critical/high failures",
    "ZAP: 2 high/critical security findings"
  ],
  "stage_decisions": {
    "playwright": "BLOCK",
    "k6": "PASS",
    "zap": "BLOCK",
    "newman": "PASS"
  },
  "evaluated_at": "2024-04-10T09:12:00Z",
  "policy_snapshot": {
    "playwright_gate_impact": "block_on_critical",
    "k6_p95_block_ms": 4000,
    "k6_error_rate_block": 0.01,
    "zap_high_block": true,
    "zap_medium_warn": true
  }
}
```

---

## 27. ENVIRONMENT VARIABLES REFERENCE

```env
# ─── Backend ────────────────────────────────────────────
DATABASE_URL=postgresql://qube:qube@postgres:5432/qube
REDIS_URL=redis://redis:6379/0
MINIO_ENDPOINT=minio:9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin
MINIO_BUCKET=qube-artifacts
JWT_SECRET=change-me-in-production
ENCRYPTION_KEY=change-me-in-production-32-chars
QUBE_BASE_URL=http://localhost

# ─── GitHub ─────────────────────────────────────────────
GITHUB_TOKEN=ghp_...
GITHUB_APP_ID=
GITHUB_APP_PRIVATE_KEY_PATH=

# ─── Frontend ───────────────────────────────────────────
NEXT_PUBLIC_API_URL=http://localhost/api
NEXT_PUBLIC_WS_URL=ws://localhost/ws
```

---

## 28. AGENT BUILD PROMPTS — PER MODULE

These are the exact prompts to give an AI coding agent for each module. Each prompt is self-contained with context.

---

### AGENT PROMPT A — Database & Infra Setup

```
You are building QUBE, a unified quality engineering platform.

TASK: Set up the database schema and Docker Compose infrastructure.

CREATE these files:
1. infra/postgres/init.sql
   - All tables as specified: projects, project_config, runs, run_stages, settings
   - All indexes
   - Use gen_random_uuid() for UUID PKs
   - Include comments on each table

2. docker-compose.yml
   - Services: postgres, redis, minio, api (placeholder), worker (placeholder), frontend (placeholder), nginx
   - Shared volumes: artifacts (bind-mounted to /artifacts in api+worker), repos (bind-mounted to /repos in worker)
   - Health checks on postgres
   - x-shared-env anchor for common env vars

3. infra/nginx/nginx.conf
   - Reverse proxy: / → frontend:3000, /api → api:8000, /ws → api:8000 (WebSocket upgrade)

4. .env.example with all env vars documented

5. infra/minio/init.sh
   - Wait for MinIO to be ready, create bucket 'qube-artifacts' with mc

Use PostgreSQL 16, Redis 7 alpine, MinIO latest.
Do not use any AI/ML libraries or Anthropic SDK — this is Stage 1 (no AI features).
```

---

### AGENT PROMPT B — FastAPI Backend (API Gateway)

```
You are building the QUBE API Gateway service in Python 3.12 with FastAPI.

CONTEXT:
- Database: PostgreSQL via SQLAlchemy async (asyncpg driver)
- Cache: Redis (aioredis)
- Auth: GitHub PAT → JWT session (no OAuth in Stage 1, just PAT)
- All endpoints must return Pydantic response models
- All DB operations use async/await

TASK: Implement the complete FastAPI application in backend/api-gateway/.

File structure required:
  main.py, dependencies.py, auth.py
  routers/: auth.py, projects.py, runs.py, reports.py, config.py, github.py, health.py
  schemas/: project.py, run.py, report.py, config.py
  models/: base.py, project.py, run.py, project_config.py
  websockets/log_stream.py

Implement every endpoint listed below exactly:
  POST /auth/login         — verify GitHub PAT → issue JWT
  GET  /auth/me            — decode JWT → return user info
  GET  /projects           — list all projects
  POST /projects           — create project
  GET  /projects/{id}      — get single project
  PUT  /projects/{id}      — update project
  GET  /projects/{id}/runs — paginated run list (filter: status, branch)
  POST /projects/{id}/runs — trigger new run (→ enqueue Celery task run_pipeline)
  GET  /projects/{id}/runs/{runId} — run detail with stages[]
  GET  /runs/{id}/report   — return merged_summary.json from MinIO
  GET  /runs/{id}/report/html — stream report.html from MinIO
  GET  /runs/{id}/report/gate — return gate_decision.json
  GET  /github/orgs        — list GitHub orgs for authed user (cache 5min in Redis db2)
  GET  /github/repos       — list repos for org (cache 5min)
  GET  /github/branches    — list branches (cache 1min)
  GET  /github/commits     — last 20 commits for branch
  POST /webhooks/github/{project_id} — validate HMAC sig, trigger run if push/PR event
  WS   /ws/runs/{runId}/logs — subscribe to Redis pub/sub channel run:{runId}:events

Key implementation details:
- JWT: use python-jose, HS256, 7-day expiry
- GitHub PAT: encrypt before storing in settings table using Fernet (cryptography library)
- WebSocket: use aioredis pubsub, forward all messages, close connection on run_complete event
- Run ID format: "run_{YYYYMMDD_HHMMSS}_{uuid4().hex[:8]}"
- When POST /runs is called: create run record, create pending run_stages for all enabled stages, then celery.send_task('pipeline.dag.run_pipeline', kwargs={run_id, project_id})

Do not implement any AI/LLM calls. This is Stage 1.
Use requirements.txt: fastapi, uvicorn, sqlalchemy[asyncio], asyncpg, aioredis, python-jose[cryptography], cryptography, httpx, minio, celery, pydantic-settings
```

---

### AGENT PROMPT C — Celery Orchestrator & Pipeline DAG

```
You are building the QUBE test orchestration engine using Celery + Redis.

CONTEXT:
- Celery broker: Redis db0
- Workers spawn Docker containers using the docker Python SDK
- Shared volumes: /artifacts (per-run outputs) and /repos (git checkouts)
- All stage tasks publish events to Redis db1 (pub/sub) for WebSocket forwarding
- Each stage task must: update run_stages in PostgreSQL, spawn Docker container, stream logs, read result JSON, update DB, publish final event

TASK: Implement backend/orchestrator/ completely.

Required files:
  celery_app.py              — Celery instance configured for Redis
  pipeline/dag.py            — run_pipeline() task: chain of sync_github + group(test tasks) + merge_report + finalize_gate
  pipeline/tasks/sync_github.py
  pipeline/tasks/run_playwright.py
  pipeline/tasks/run_k6.py
  pipeline/tasks/run_zap.py
  pipeline/tasks/run_newman.py
  pipeline/tasks/run_artillery.py
  pipeline/tasks/run_lighthouse.py
  pipeline/tasks/run_trivy.py
  pipeline/tasks/run_semgrep.py
  pipeline/tasks/merge_report.py
  pipeline/tasks/finalize_gate.py

Every stage task must follow this exact pattern:
  1. update_stage_status(run_id, stage, "running") in PostgreSQL
  2. publish_event(run_id, {type: "stage_update", stage, status: "running"})
  3. Spawn Docker container (image: qube-{tool}-worker:latest)
     - Mount /repos/{project_id} → /repo:ro
     - Mount /artifacts/{run_id}/{stage} → /artifacts:rw
     - Pass all config as environment variables
  4. Stream container stdout/stderr → publish log_line events
  5. Wait for container exit
  6. Read /{artifacts}/{stage}_result.json
  7. Validate against stage_result schema (pydantic)
  8. update_stage_status(..., "passed"|"failed", total/passed/failed counts)
  9. publish_event(run_id, {type: "stage_update", status, data: summary})
  10. Upload result JSON to MinIO at {run_id}/{stage}/{stage}_result.json
  11. Return stage_result dict

merge_report task:
  - Receives list of stage_result dicts from group()
  - Call report_svc.merge(run_id, results) → merged_summary
  - Write merged_summary.json to /artifacts/{run_id}/
  - Call report_svc.render_html(merged_summary) → write report.html
  - Upload both to MinIO
  - Return merged_summary

finalize_gate task:
  - Call gate_engine.evaluate(merged_summary, config)
  - Write gate_decision.json
  - update run: status=completed, gate_decision=decision, completed_at=now()
  - Call github_svc.post_commit_status() if config.github_post_status
  - Send Slack notification if configured and gate matches notify rules
  - publish_event run_complete event

publish_event function (shared/events.py):
  - Connect to Redis db1
  - PUBLISH run:{run_id}:events JSON.dumps(event)
  - Always include: run_id, ts (ISO), type fields

Do not implement any AI/LLM features.
```

---

### AGENT PROMPT D — Test Workers (Docker containers)

```
You are building the Docker-based test worker containers for QUBE.

Each worker is a minimal container that:
1. Receives test config via environment variables
2. Runs a specific open source test tool against the target
3. Writes a normalized stage_result.json to /artifacts/
4. Exits with code 0 (even on test failures — exit 1 only for infra errors)

TASK: Build all 8 workers in workers/ directory.

Normalized stage_result.json schema (all workers must output this exactly):
{
  "stage": string,              // worker name: playwright|k6|zap|newman|artillery|lighthouse|trivy|semgrep
  "run_id": string,
  "tool": string,               // exact tool name
  "tool_version": string,
  "started_at": ISO string,
  "completed_at": ISO string,
  "status": "passed"|"failed",
  "gate_impact": "pass"|"warn"|"block",
  "summary": { "total": int, "passed": int, "failed": int, "skipped": int },
  "findings": [...],            // array of normalized Finding objects
  "metrics": {},                // tool-specific numeric metrics
  "artifacts": []               // filenames written to /artifacts/
}

Finding object:
{
  "id": string,         // f_001, f_002, etc.
  "title": string,
  "severity": "critical"|"high"|"medium"|"low"|"info",
  "category": "functional"|"performance"|"security"|"api"|"quality",
  "file": string|null,
  "line": int|null,
  "error_message": string|null,
  "evidence": {}|null,
  "screenshot_path": string|null,
  "cwe": string|null,
  "cvss": float|null
}

Build these workers:

workers/playwright/
  Dockerfile: FROM node:20-slim + playwright install chromium
  runner.js: npx playwright test → parse JSON output → write playwright_result.json
  Env: REPO_PATH, OUTPUT_DIR, RUN_ID, PLAYWRIGHT_TEST_DIR, PLAYWRIGHT_BROWSER

workers/k6/
  Dockerfile: FROM grafana/k6:latest (scratch + k6 binary + node for parsing)
  runner.sh + parse_k6.js: k6 run --out json → parse thresholds → write k6_result.json
  gate_impact based on: p95 vs K6_P95_WARN_MS/K6_P95_BLOCK_MS, error_rate vs K6_ERROR_RATE_BLOCK
  Env: K6_SCRIPT, K6_VUS, K6_DURATION, TARGET_URL, K6_P95_WARN_MS, K6_P95_BLOCK_MS, K6_ERROR_RATE_BLOCK

workers/zap/
  Dockerfile: FROM ghcr.io/zaproxy/zaproxy:stable
  runner.sh + parse_zap.py: zap.sh -cmd -quickurl → parse zap JSON → write zap_result.json
  gate_impact: block if any High when ZAP_HIGH_BLOCK=true, warn if Medium when ZAP_MEDIUM_WARN=true
  Env: TARGET_URL, ZAP_SCAN_TYPE, ZAP_HIGH_BLOCK, ZAP_MEDIUM_WARN

workers/newman/
  Dockerfile: FROM node:20-slim + newman npm install
  runner.js: newman run --reporters json → parse → write newman_result.json
  Env: NEWMAN_COLLECTION, NEWMAN_ENV_FILE, NEWMAN_TIMEOUT_MS

workers/artillery/
  Dockerfile: FROM node:20-slim + artillery npm install
  runner.sh + parse.js: artillery run --output json → parse → write artillery_result.json

workers/lighthouse/
  Dockerfile: FROM node:20-slim + lighthouse + chrome-headless
  runner.js: lighthouse --output json → parse scores → write lighthouse_result.json

workers/trivy/
  Dockerfile: FROM aquasec/trivy:latest + python3 for parsing
  runner.sh: trivy fs --format json . → parse CVEs → write trivy_result.json

workers/semgrep/
  Dockerfile: FROM returntocorp/semgrep:latest
  runner.sh: semgrep --json → parse findings → write semgrep_result.json
```

---

### AGENT PROMPT E — Frontend (Next.js 14)

```
You are building the QUBE frontend in Next.js 14 with App Router, TypeScript, Tailwind CSS, and shadcn/ui.

DESIGN DIRECTION:
Dark engineering-tool aesthetic. Dense, information-rich. Monochromatic with semantic color only for gate decisions.
Colors: bg=#0a0b0e, surface=#111318, border=#1e2130, text=#e2e4ed, accent=#3b82f6, pass=#22c55e, warn=#f59e0b, block=#ef4444
Font: JetBrains Mono for all code/metrics/SHAs. System sans-serif for UI labels.
No decorative gradients. No rounded hero cards. Think Vercel + Linear + Datadog.

TASK: Build the complete frontend application.

PAGES TO BUILD:

1. /login — GitHub PAT input form. POST /auth/login. Redirect to /dashboard on success.

2. /dashboard — Project grid. Each card: name, org/repo, last run gate badge, quality score (weighted ring).
   "New Project" button opens a modal: project name + GitHub org/repo/branch picker (3 cascading dropdowns calling /github/orgs, /github/repos, /github/branches).

3. /dashboard/[projectId] — Project overview.
   Top: 4 metric cards (quality score ring, last gate decision, total runs, active blockers).
   Bottom: Recent runs table (10 rows) with columns: run ID, branch, SHA, actor, gate badge, duration, timestamp, view link.

4. /dashboard/[projectId]/runs/new — New run form.
   Branch dropdown → Commit picker (dropdown of 20 commits with SHA + message + author).
   Stage toggles (one per stage with enabled/disabled from project config).
   Config overrides (collapsible). "Start Run" → POST /projects/{id}/runs → redirect to live console.

5. /dashboard/[projectId]/runs/[runId] — Live run console.
   Top bar: run metadata.
   Stage progress strip: chips left to right, each updates via WebSocket events.
   Split: left=Xterm.js log terminal (60%), right=gate decision panel (40%).
   WebSocket: connect to /ws/runs/{runId}/logs, apply events to Zustand runStore.
   Gate panel updates in real time. Shows "View Report" button on run_complete event.

6. /dashboard/[projectId]/runs/[runId]/report — Report viewer.
   Tabbed layout: Summary | Functional | Performance | Security | API | Gate Trace.
   Summary tab: large gate badge + reasons + stage table + quality score.
   Functional tab: findings table with filter bar, expandable rows showing error + screenshot.
   Performance tab: k6 metrics (p50/p95/p99 bars + threshold indicators), Lighthouse gauges.
   Security tab: findings table grouped by severity with CWE links.
   API tab: Newman request results table.
   Gate Trace tab: policy rules evaluated with actual vs threshold values.
   Export buttons: Download HTML, Download JSON.

7. /dashboard/[projectId]/runs — Run history.
   Filterable table (status, branch, date range). Pagination. Same columns as project overview recent runs table.

8. /dashboard/[projectId]/config — Test config.
   Accordion per stage (Playwright, k6, ZAP, Newman, Artillery, Lighthouse, Trivy, Semgrep).
   Each section maps to project_config fields. Toggle enable/disable per stage.
   Threshold number inputs with ms/% labels. Gate impact selects. Save button per section.

SHARED COMPONENTS to build:
- GateBadge: PASS=green, WARN=amber, BLOCK=red, null=dash
- SeverityBadge: critical=red, high=orange, medium=amber, low=blue, info=gray
- RunStatusBadge: queued|running|completed|failed|cancelled
- StageProgressBar: horizontal chip strip, animated status
- LogTerminal: Xterm.js wrapper, dark theme, auto-scroll, clear on filter change
- TrendChart: Recharts LineChart, pass rate over last 30 runs
- QualityScoreRing: Recharts RadialBarChart, three segments, weighted score 0-100

STATE (Zustand):
- authStore: token (JWT), user {login, avatar_url, name}, persist to localStorage
- runStore: liveRun state (stages, logs ring buffer, gate_decision), applyEvent(RunEvent)
- uiStore: sidebarOpen, toasts[]

API LAYER (React Query):
- useProjects(), useProject(id)
- useRuns(projectId, filters), useRun(projectId, runId) [refetch every 2s when running]
- useTriggerRun(projectId) mutation
- useProjectConfig(projectId), useUpdateConfig(projectId) mutation
- useGitHubOrgs(), useGitHubRepos(org), useGitHubBranches(org, repo), useGitHubCommits(org, repo, branch)
- useReport(runId), useGateDecision(runId)

WEBSOCKET (lib/websocket.ts):
- Connect on run page mount, disconnect on unmount
- Exponential backoff reconnect (max 5 attempts)
- Send JWT as query param ?token=
- On message: parse JSON, call runStore.applyEvent()
- On run_complete event: do not reconnect

IMPORTANT:
- No AI/LLM features in Stage 1
- All API calls go through axios instance with JWT interceptor
- 401 responses → clear auth, redirect to /login
- All pages require auth (middleware.ts check)
```

---

### AGENT PROMPT F — Report Service & Gate Engine

```
You are building the QUBE report generation and gate evaluation service.

TASK: Implement backend/report-svc/ completely.

merger.py — merge_stage_results(run_id: str, stage_results: list[dict]) -> dict
  - Takes list of normalized stage_result dicts
  - Builds merged_summary.json structure:
    {
      run_id, generated_at,
      stages: { [stage_name]: { status, gate_impact, summary, metrics, tool, tool_version, started_at, completed_at } },
      findings: [all findings from all stages, with stage field added],  // sorted: critical→high→medium→low
      totals: { findings, critical, high, medium, low }
    }

gate_engine.py — evaluate(merged_summary: dict, config: ProjectConfig) -> dict
  - Returns gate_decision.json structure
  - Decision priority: BLOCK > WARN > PASS
  - Stage-by-stage rules:
    Playwright: any finding with severity in (critical, high) AND config.playwright_gate_impact=="block_on_critical" → BLOCK stage, escalate run
    k6: p95_ms > config.k6_p95_block_ms OR error_rate > config.k6_error_rate_block → BLOCK; p95_ms > k6_p95_warn_ms → WARN
    ZAP: any finding severity in (critical, high) AND config.zap_high_block → BLOCK; medium AND config.zap_medium_warn → WARN
    Newman: any failure AND config.newman_gate_impact=="block_on_failure" → BLOCK; "warn_on_failure" → WARN
    Artillery: similar to k6
    Lighthouse: score < perf_warn → WARN
    Trivy: critical CVE AND trivy_critical_block → BLOCK
    Semgrep: finding AND semgrep_gate_impact=="warn_on_error" → WARN
  - Output: { run_id, decision, reasons:[], stage_decisions:{}, evaluated_at, policy_snapshot:{} }

html_renderer.py — render_html(merged_summary: dict, gate_decision: dict) -> str
  - Use Jinja2 to render report.html.j2
  - Pass all merged_summary data to template
  - Template must produce a self-contained HTML file (inline CSS, no external CDN)
  - Include all 6 sections: Summary, Functional, Performance, Security, API, Gate Trace
  - Dark theme matching platform aesthetic

notification.py — send_slack(webhook_url: str, run_id: str, gate_result: dict, run_meta: dict)
  - POST to Slack webhook
  - Payload: Block Kit message with gate badge, branch, SHA, commit message, reasons list, link to report
  - Only called if gate matches notify rules (notify_on_block or notify_on_warn)
```

---

*End of QUBE Stage 1 Technical Architecture Document*  
*Version 1.0 — Stage 1 (No AI features)*
