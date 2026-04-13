import hashlib
import shutil
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import zipfile
from uuid import UUID
from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from dependencies import get_current_user, get_db
from models.project import Project
from models.project_config import ProjectConfig
from schemas.project import CreateProjectInput, ProjectOut, SourceUploadOut, UpdateProjectInput
from shared.settings import settings

router = APIRouter()

ZIP_PLACEHOLDER_ORG = "__zip__"
ZIP_PLACEHOLDER_REPO = "__uploaded__"
REPO_ROOT = Path(settings.REPO_ROOT)
MAX_UPLOAD_SIZE_BYTES = 300 * 1024 * 1024
MAX_EXTRACTED_SIZE_BYTES = 1024 * 1024 * 1024
MAX_EXTRACTED_FILES = 20_000
DEFAULT_K6_SCRIPT_PATH = "tests/load/main.k6.js"


def _trim_or_none(value: str | None) -> str | None:
    if value is None:
        return None
    trimmed = value.strip()
    return trimmed or None


def _project_to_out(project: Project) -> ProjectOut:
    payload = ProjectOut.model_validate(project).model_dump()
    if payload.get("source_type") != "github":
        payload["github_org"] = None
        payload["github_repo"] = None
    return ProjectOut(**payload)


def _resolve_source_fields(
    source_type: str,
    github_org: str | None,
    github_repo: str | None,
) -> tuple[str, str]:
    if source_type == "github":
        org = _trim_or_none(github_org)
        repo = _trim_or_none(github_repo)
        if not org or not repo:
            raise HTTPException(status_code=400, detail="github_org and github_repo are required for github source")
        if org == ZIP_PLACEHOLDER_ORG or repo == ZIP_PLACEHOLDER_REPO:
            raise HTTPException(status_code=400, detail="Invalid github_org/github_repo for github source")
        return org, repo

    if source_type == "zip":
        return ZIP_PLACEHOLDER_ORG, ZIP_PLACEHOLDER_REPO

    raise HTTPException(status_code=400, detail="Unsupported source_type")


def _assert_safe_member(info: zipfile.ZipInfo) -> Path:
    normalized = Path(info.filename)
    parts = normalized.parts
    if normalized.is_absolute() or any(part == ".." for part in parts):
        raise HTTPException(status_code=400, detail=f"Unsafe ZIP entry path: {info.filename}")

    if not parts or parts[0] in {"", "."}:
        raise HTTPException(status_code=400, detail=f"Invalid ZIP entry path: {info.filename}")

    file_type = (info.external_attr >> 16) & 0o170000
    if file_type == 0o120000:
        raise HTTPException(status_code=400, detail=f"Symlinks are not allowed in ZIP archives: {info.filename}")

    return normalized


def _extract_zip_archive(payload: bytes, destination: Path) -> int:
    destination = destination.resolve()
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(parents=True, exist_ok=True)

    total_size = 0
    extracted_files = 0

    with zipfile.ZipFile(BytesIO(payload)) as archive:
        for info in archive.infolist():
            if info.is_dir():
                continue

            if extracted_files >= MAX_EXTRACTED_FILES:
                raise HTTPException(status_code=413, detail="ZIP archive contains too many files")

            safe_rel_path = _assert_safe_member(info)
            total_size += max(0, int(info.file_size))
            if total_size > MAX_EXTRACTED_SIZE_BYTES:
                raise HTTPException(status_code=413, detail="ZIP archive is too large after extraction")

            target = (destination / safe_rel_path).resolve(strict=False)
            if destination != target and destination not in target.parents:
                raise HTTPException(status_code=400, detail=f"Unsafe extraction path: {info.filename}")

            target.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(info, "r") as source, open(target, "wb") as sink:
                shutil.copyfileobj(source, sink)
            extracted_files += 1

    if extracted_files == 0:
        raise HTTPException(status_code=400, detail="ZIP archive contains no files")

    return extracted_files


def _k6_script_score(relative_path: str) -> tuple[int, int, int, int, str]:
    normalized = relative_path.strip().lower()
    parts = [part for part in normalized.split("/") if part]
    filename = parts[-1] if parts else normalized

    preferred_name = 0 if filename in {"main.k6.js", "main.k6.ts"} else 1
    preferred_dir = 0 if "tests" in parts else 1
    depth = len(parts)
    return (preferred_name, preferred_dir, depth, len(normalized), normalized)


def _detect_k6_script_path(destination: Path) -> str | None:
    candidates: list[str] = []
    for path in destination.rglob("*"):
        if not path.is_file():
            continue
        lower_name = path.name.lower()
        if not (lower_name.endswith(".k6.js") or lower_name.endswith(".k6.ts")):
            continue
        relative = path.relative_to(destination).as_posix()
        candidates.append(relative)

    if not candidates:
        return None

    candidates.sort(key=_k6_script_score)
    return candidates[0]


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> list[ProjectOut]:
    result = await db.execute(select(Project).order_by(Project.created_at.desc()))
    return [_project_to_out(project) for project in result.scalars().all()]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(
    body: CreateProjectInput,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
) -> ProjectOut:
    source_type = body.source_type
    github_org, github_repo = _resolve_source_fields(source_type, body.github_org, body.github_repo)

    default_branch = body.default_branch.strip()
    if not default_branch:
        default_branch = "uploaded" if source_type == "zip" else "main"

    project = Project(
        name=body.name,
        source_type=source_type,
        github_org=github_org,
        github_repo=github_repo,
        default_branch=default_branch,
        created_by=current_user.get("sub"),
    )
    db.add(project)
    await db.flush()

    db.add(ProjectConfig(project_id=project.id))
    await db.commit()
    await db.refresh(project)
    return _project_to_out(project)


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> ProjectOut:
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return _project_to_out(project)


@router.put("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: UUID,
    body: UpdateProjectInput,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> ProjectOut:
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    updates = body.model_dump(exclude_none=True)
    target_source_type = updates.get("source_type", project.source_type)

    if "default_branch" in updates and isinstance(updates["default_branch"], str):
        updates["default_branch"] = updates["default_branch"].strip()
        if not updates["default_branch"]:
            updates["default_branch"] = "uploaded" if target_source_type == "zip" else "main"

    if target_source_type:
        github_org, github_repo = _resolve_source_fields(
            target_source_type,
            updates.get("github_org", project.github_org),
            updates.get("github_repo", project.github_repo),
        )
        updates["github_org"] = github_org
        updates["github_repo"] = github_repo

        if target_source_type == "github" and project.source_type != "github":
            updates["source_ref"] = None
            updates["source_archive_name"] = None
            updates["source_uploaded_at"] = None

    for key, value in updates.items():
        setattr(project, key, value)

    await db.commit()
    await db.refresh(project)
    return _project_to_out(project)


@router.post("/{project_id}/source/upload", response_model=SourceUploadOut)
async def upload_project_source_zip(
    project_id: UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> SourceUploadOut:
    project_result = await db.execute(select(Project).where(Project.id == project_id))
    project = project_result.scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    if (project.source_type or "github") != "zip":
        raise HTTPException(status_code=400, detail="ZIP upload is only available for zip source projects")

    filename = (file.filename or "source.zip").strip() or "source.zip"
    if not filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Only .zip uploads are supported")

    payload = await file.read()
    if not payload:
        raise HTTPException(status_code=400, detail="Uploaded ZIP file is empty")
    if len(payload) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded ZIP file is too large")

    destination = REPO_ROOT / str(project_id)
    try:
        extracted_files = _extract_zip_archive(payload, destination)
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=400, detail="Invalid ZIP file") from exc

    uploaded_at = datetime.now(timezone.utc)
    source_ref = hashlib.sha256(payload).hexdigest()[:16]
    project.source_ref = source_ref
    project.source_archive_name = filename
    project.source_uploaded_at = uploaded_at

    config_result = await db.execute(select(ProjectConfig).where(ProjectConfig.project_id == project_id))
    config = config_result.scalar_one_or_none()

    detected_k6_script = _detect_k6_script_path(destination)
    k6_script_updated = False
    if config is not None and detected_k6_script:
        configured = (config.k6_script_path or "").strip()
        configured_exists = bool(configured) and (destination / configured).is_file()
        if (not configured) or configured == DEFAULT_K6_SCRIPT_PATH or not configured_exists:
            config.k6_script_path = detected_k6_script
            k6_script_updated = True

    await db.commit()
    await db.refresh(project)

    return SourceUploadOut(
        project_id=project_id,
        source_ref=source_ref,
        archive_name=filename,
        extracted_files=extracted_files,
        detected_k6_script=detected_k6_script,
        k6_script_updated=k6_script_updated,
        uploaded_at=uploaded_at,
    )


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    _user: dict = Depends(get_current_user),
) -> Response:
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalar_one_or_none()
    if project is None:
        raise HTTPException(status_code=404, detail="Project not found")

    repo_dir = REPO_ROOT / str(project_id)
    if repo_dir.exists():
        shutil.rmtree(repo_dir)

    await db.delete(project)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
