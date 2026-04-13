from __future__ import annotations
from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field, model_validator

Severity = Literal["critical", "high", "medium", "low", "info"]
Category = Literal["functional", "performance", "security", "api", "quality"]


class Finding(BaseModel):
    id: str
    title: str
    severity: Severity
    category: Category
    file: str | None = None
    line: int | None = None
    error_message: str | None = None
    evidence: dict[str, Any] | None = None
    screenshot_path: str | None = None
    cwe: str | None = None
    cvss: float | None = None


class Summary(BaseModel):
    total: int = Field(ge=0)
    passed: int = Field(ge=0)
    failed: int = Field(ge=0)
    skipped: int = Field(ge=0)

    @model_validator(mode="after")
    def validate_totals(self) -> "Summary":
        if self.passed + self.failed + self.skipped > self.total:
            raise ValueError("Summary counters cannot exceed total")
        return self


class StageResult(BaseModel):
    stage: str
    run_id: str
    tool: str
    tool_version: str
    started_at: datetime | None = None
    completed_at: datetime | None = None
    status: Literal["passed", "failed"]
    gate_impact: Literal["pass", "warn", "block", "skip"]
    summary: Summary
    findings: list[Finding] = []
    metrics: dict[str, Any] = {}
    artifacts: list[str] = []


def validate_stage_result(payload: dict[str, Any]) -> StageResult:
    return StageResult.model_validate(payload)
