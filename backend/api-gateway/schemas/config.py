from datetime import datetime
from uuid import UUID
from pydantic import BaseModel


class ProjectConfigInput(BaseModel):
    target_base_url: str = ""

    playwright_enabled: bool = True
    playwright_test_dir: str = "tests"
    playwright_browser: str = "chromium"
    playwright_timeout_ms: int = 30000
    playwright_retries: int = 0
    playwright_gate_impact: str = "block_on_critical"

    k6_enabled: bool = True
    k6_script_path: str = "tests/load/main.k6.js"
    k6_vus: int = 10
    k6_duration: str = "1m"
    k6_p95_warn_ms: int = 2000
    k6_p95_block_ms: int = 4000
    k6_error_rate_block: float = 0.01
    k6_gate_impact: str = "block_on_severe"

    zap_enabled: bool = True
    zap_scan_type: str = "active"
    zap_high_block: bool = True
    zap_medium_warn: bool = True
    zap_context_path: str | None = None
    zap_gate_impact: str = "block_on_high"

    newman_enabled: bool = False
    newman_collection_path: str = "tests/api/collection.json"
    newman_env_path: str | None = None
    newman_timeout_ms: int = 10000
    newman_gate_impact: str = "warn_on_failure"

    artillery_enabled: bool = False
    artillery_config_path: str = "tests/load/artillery.yml"
    artillery_gate_impact: str = "warn_on_severe"

    lighthouse_enabled: bool = False
    lighthouse_url: str | None = None
    lighthouse_perf_warn: int = 70
    lighthouse_a11y_warn: int = 80
    lighthouse_device: str = "desktop"
    lighthouse_gate_impact: str = "warn_on_drop"

    trivy_enabled: bool = False
    trivy_target: str = "."
    trivy_critical_block: bool = True
    trivy_gate_impact: str = "block_on_critical"

    semgrep_enabled: bool = False
    semgrep_config: str = "auto"
    semgrep_gate_impact: str = "warn_on_error"

    slack_webhook_url: str | None = None
    notify_on_block: bool = True
    notify_on_warn: bool = False
    github_post_status: bool = True
    github_open_issues: bool = False


class ProjectConfigOut(ProjectConfigInput):
    id: UUID
    project_id: UUID
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}
