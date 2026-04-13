import uuid
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column
from .base import Base


class ProjectConfig(Base):
    __tablename__ = "project_config"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), unique=True)
    target_base_url: Mapped[str] = mapped_column(Text, default="")

    playwright_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    playwright_test_dir: Mapped[str] = mapped_column(Text, default="tests")
    playwright_browser: Mapped[str] = mapped_column(Text, default="chromium")
    playwright_timeout_ms: Mapped[int] = mapped_column(Integer, default=30000)
    playwright_retries: Mapped[int] = mapped_column(Integer, default=0)
    playwright_gate_impact: Mapped[str] = mapped_column(Text, default="block_on_critical")

    k6_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    k6_script_path: Mapped[str] = mapped_column(Text, default="tests/load/main.k6.js")
    k6_vus: Mapped[int] = mapped_column(Integer, default=10)
    k6_duration: Mapped[str] = mapped_column(Text, default="1m")
    k6_p95_warn_ms: Mapped[int] = mapped_column(Integer, default=2000)
    k6_p95_block_ms: Mapped[int] = mapped_column(Integer, default=4000)
    k6_error_rate_block: Mapped[float] = mapped_column(Float, default=0.01)
    k6_gate_impact: Mapped[str] = mapped_column(Text, default="block_on_severe")

    zap_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    zap_scan_type: Mapped[str] = mapped_column(Text, default="active")
    zap_high_block: Mapped[bool] = mapped_column(Boolean, default=True)
    zap_medium_warn: Mapped[bool] = mapped_column(Boolean, default=True)
    zap_context_path: Mapped[str | None] = mapped_column(Text)
    zap_gate_impact: Mapped[str] = mapped_column(Text, default="block_on_high")

    newman_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    newman_collection_path: Mapped[str] = mapped_column(Text, default="tests/api/collection.json")
    newman_env_path: Mapped[str | None] = mapped_column(Text)
    newman_timeout_ms: Mapped[int] = mapped_column(Integer, default=10000)
    newman_gate_impact: Mapped[str] = mapped_column(Text, default="warn_on_failure")

    artillery_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    artillery_config_path: Mapped[str] = mapped_column(Text, default="tests/load/artillery.yml")
    artillery_gate_impact: Mapped[str] = mapped_column(Text, default="warn_on_severe")

    lighthouse_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    lighthouse_url: Mapped[str | None] = mapped_column(Text)
    lighthouse_perf_warn: Mapped[int] = mapped_column(Integer, default=70)
    lighthouse_a11y_warn: Mapped[int] = mapped_column(Integer, default=80)
    lighthouse_device: Mapped[str] = mapped_column(Text, default="desktop")
    lighthouse_gate_impact: Mapped[str] = mapped_column(Text, default="warn_on_drop")

    trivy_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    trivy_target: Mapped[str] = mapped_column(Text, default=".")
    trivy_critical_block: Mapped[bool] = mapped_column(Boolean, default=True)
    trivy_gate_impact: Mapped[str] = mapped_column(Text, default="block_on_critical")

    semgrep_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    semgrep_config: Mapped[str] = mapped_column(Text, default="auto")
    semgrep_gate_impact: Mapped[str] = mapped_column(Text, default="warn_on_error")

    slack_webhook_url: Mapped[str | None] = mapped_column(Text)
    notify_on_block: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_on_warn: Mapped[bool] = mapped_column(Boolean, default=False)
    github_post_status: Mapped[bool] = mapped_column(Boolean, default=True)
    github_open_issues: Mapped[bool] = mapped_column(Boolean, default=False)

    updated_at: Mapped[str] = mapped_column(DateTime(timezone=True), server_default=func.now())
