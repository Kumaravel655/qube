from datetime import datetime
from pydantic import BaseModel


class GateDecisionOut(BaseModel):
    run_id: str
    decision: str
    reasons: list[str]
    stage_decisions: dict[str, str]
    evaluated_at: datetime | str
    policy_snapshot: dict
