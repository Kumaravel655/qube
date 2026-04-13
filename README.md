# QUBE (Implementation checkpoint)

This repository is scaffolded from the architecture in [QUBE_ARCHITECTURE.md](QUBE_ARCHITECTURE.md).

## Implemented in this step

- Infrastructure foundation:
  - [docker-compose.yml](docker-compose.yml)
  - [infra/nginx/nginx.conf](infra/nginx/nginx.conf)
  - [infra/minio/init.sh](infra/minio/init.sh)
  - [infra/postgres/init.sql](infra/postgres/init.sql)
- Environment template:
  - [.env.example](.env.example)
- Backend shared modules:
  - settings, database session, Redis helpers, events, storage client
  - normalized stage result schema
- API gateway:
  - auth, projects, config, runs, reports, GitHub routes
  - WebSocket log stream endpoint
  - SQLAlchemy models + Pydantic schemas
- Orchestrator scaffold:
  - Celery app, dynamic DAG wiring from run_stages
  - shared stage execution engine (Docker worker run, event streaming, run_stage DB updates)
  - merge + finalize lifecycle tasks with gate artifact outputs
- Report service scaffold:
  - merger, gate engine, HTML renderer, Slack notification helper
- Worker scaffold:
  - all eight worker directories with Dockerfile + runner entrypoints
- Frontend:
  - Next.js application bootstrap with routes for login, dashboard, runs, live console, report, and config
  - Zustand stores, React Query API hooks, and WebSocket client wiring

## Additional progress after initial scaffold

- Orchestrator and service integration:
  - real GitHub sync in `sync_github` (clone/fetch/checkout target SHA)
  - report merge/finalize tasks now consume shared report and GitHub service modules
  - gate finalization posts GitHub commit status and emits gate_update events
  - optional Slack notifications wired to project config notify flags
- API run filtering:
  - `GET /projects/{project_id}/runs` now supports status aliases (`passed`/`warned`/`blocked`), gate filter, and date-range filters (`from`, `to`)
  - `GET /projects/{project_id}/runs/filters` added for branch/status option hydration in UI
- API report artifacts:
  - `GET /runs/{run_id}/artifacts/presign/{path}` added to return authenticated presigned URLs for artifact open/download actions
- API webhook automation:
  - `POST /webhooks/github/{project_id}` now validates `X-Hub-Signature-256` (when `GITHUB_WEBHOOK_SECRET` is set)
  - push events now create queued runs (`triggered_by=webhook`) and dispatch the pipeline automatically
  - non-push/ping and mismatch/deletion cases are safely ignored with explicit reasons
  - webhook delivery IDs are deduplicated via Redis to prevent duplicate runs on retried deliveries
  - pull_request webhooks (`opened`, `reopened`, `synchronize`) now also trigger queued runs
- Backend service modules:
  - `backend/github-svc` added (`clone.py`, `api.py`, `status.py`)
  - orchestrator image now includes `github-svc` and `report-svc` modules
- Worker hardening:
  - semgrep/trivy workers now emit valid fallback stage_result JSON when parser/runtime dependencies are missing
- Frontend report/live UX:
  - report view now includes export buttons (JSON/HTML), share-link action, and typed data models
  - summary tab includes gate reasons, metric cards, stage summary table, and quality score ring
  - functional/security/API tabs include structured tables and filters
  - gate trace tab now displays decision reasons and policy snapshot
  - live run console supports stage-level log filtering and timestamped log lines
  - run history and project overview tables now include richer metadata, status/gate/date filtering, relative timestamps, and direct report actions
  - run history now uses server-side filtering and branch options endpoint for consistent pagination with active filters
  - findings table now supports expandable diagnostic details and screenshot artifact opening through presigned links
  - report view includes an artifacts panel to open merged outputs and stage artifacts from the UI
  - projects now support both `github` and `zip` source types; ZIP archives can be uploaded, safely extracted, and used for pipeline runs (including k6)

## Quick start

1. Copy `.env.example` to `.env` and set secrets.
2. Start infra stack:
   - `docker compose up -d postgres redis minio minio-init`
3. Build worker images used by orchestrator:
  - PowerShell: `./workers/build-images.ps1`
  - Bash: `./workers/build-images.sh`
4. Start all services:
   - `docker compose up -d --build`
5. Check API health:
   - `curl http://localhost/api/health`

## Notes

- This checkpoint includes a functional orchestration path from run trigger to merge/finalize artifacts, with worker execution via Docker images.
- Worker scripts now attempt tool execution and emit normalized stage_result output; additional hardening is still needed for full production fidelity and edge-case parsing.
