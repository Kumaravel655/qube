import os
import sys
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

BASE_DIR = os.path.dirname(os.path.dirname(__file__))
if BASE_DIR not in sys.path:
    sys.path.append(BASE_DIR)

from routers import auth, config, github, health, projects, reports, runs
from shared.db import engine
from shared.settings import settings
from websockets.log_stream import router as ws_router

app = FastAPI(title="QUBE API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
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
app.include_router(github.webhook_router, tags=["webhooks"])
app.include_router(ws_router)


@app.on_event("startup")
async def ensure_project_source_columns() -> None:
    async with engine.begin() as conn:
        table_exists = await conn.execute(text("SELECT to_regclass('public.projects')"))
        if table_exists.scalar_one_or_none() is None:
            return

        await conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'github'"))
        await conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_ref TEXT"))
        await conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_archive_name TEXT"))
        await conn.execute(text("ALTER TABLE projects ADD COLUMN IF NOT EXISTS source_uploaded_at TIMESTAMPTZ"))
