from datetime import datetime
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, Field, model_validator

ProjectSourceType = Literal["github", "zip"]


class CreateProjectInput(BaseModel):
    name: str = Field(min_length=1)
    source_type: ProjectSourceType = "github"
    github_org: str | None = None
    github_repo: str | None = None
    default_branch: str = Field(default="main", min_length=1)

    @model_validator(mode="after")
    def validate_source(self) -> "CreateProjectInput":
        if self.source_type == "github":
            if not (self.github_org and self.github_org.strip()):
                raise ValueError("github_org is required for github source type")
            if not (self.github_repo and self.github_repo.strip()):
                raise ValueError("github_repo is required for github source type")
        return self


class UpdateProjectInput(BaseModel):
    name: str | None = None
    source_type: ProjectSourceType | None = None
    github_org: str | None = None
    github_repo: str | None = None
    default_branch: str | None = None


class ProjectOut(BaseModel):
    id: UUID
    name: str
    source_type: ProjectSourceType = "github"
    github_org: str | None = None
    github_repo: str | None = None
    source_ref: str | None = None
    source_archive_name: str | None = None
    source_uploaded_at: datetime | None = None
    default_branch: str
    created_by: str | None
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class SourceUploadOut(BaseModel):
    project_id: UUID
    source_ref: str
    archive_name: str
    extracted_files: int
    detected_k6_script: str | None = None
    k6_script_updated: bool = False
    uploaded_at: datetime
