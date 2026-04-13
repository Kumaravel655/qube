from datetime import datetime
from uuid import UUID
from pydantic import BaseModel


class TriggerRunInput(BaseModel):
    branch: str
    commit_sha: str | None = None
    stages: list[str] | None = None
    override_config: dict | None = None


class RunStageOut(BaseModel):
    stage: str
    status: str
    gate_impact: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    total: int = 0
    passed: int = 0
    failed: int = 0
    artifact_path: str | None = None

    model_config = {"from_attributes": True}


class RunOut(BaseModel):
    id: str
    project_id: UUID
    branch: str
    commit_sha: str
    commit_message: str | None = None
    actor: str | None = None
    triggered_by: str
    status: str
    gate_decision: str | None = None
    started_at: datetime | None = None
    completed_at: datetime | None = None
    stages: list[RunStageOut] = []
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class RunPage(BaseModel):
    items: list[RunOut]
    total: int
    page: int
    limit: int
