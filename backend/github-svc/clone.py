from __future__ import annotations

import re
import subprocess
from pathlib import Path
from urllib.parse import quote


def _redact(text: str) -> str:
    return re.sub(r"x-access-token:[^@\s]+@github\.com", "x-access-token:***@github.com", text)


def _run(cmd: list[str], cwd: str | None = None) -> str:
    result = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if result.returncode != 0:
        stderr = _redact((result.stderr or result.stdout or "").strip())
        raise RuntimeError(f"Git command failed: {stderr}")
    return (result.stdout or "").strip()


class GitHubRepoSync:
    def __init__(self, token: str | None = None):
        self.token = token or ""

    def _remote_url(self, org: str, repo: str) -> str:
        if not self.token:
            return f"https://github.com/{org}/{repo}.git"
        safe_token = quote(self.token, safe="")
        return f"https://x-access-token:{safe_token}@github.com/{org}/{repo}.git"

    def sync_repo(self, org: str, repo: str, branch: str, sha: str, dest: str) -> dict:
        dest_path = Path(dest)
        dest_path.mkdir(parents=True, exist_ok=True)
        remote_url = self._remote_url(org, repo)
        git_dir = dest_path / ".git"

        if not git_dir.exists():
            if any(dest_path.iterdir()):
                raise RuntimeError(f"Repository path is not empty and not a git repo: {dest_path}")
            _run(["git", "clone", "--depth", "50", "--branch", branch, remote_url, str(dest_path)])
        else:
            _run(["git", "remote", "set-url", "origin", remote_url], cwd=str(dest_path))
            _run(["git", "fetch", "origin", branch, "--depth", "50"], cwd=str(dest_path))

        status = _run(["git", "status", "--porcelain"], cwd=str(dest_path))
        if status.strip():
            _run(["git", "reset", "--hard", "HEAD"], cwd=str(dest_path))
            _run(["git", "clean", "-fd"], cwd=str(dest_path))

        try:
            _run(["git", "checkout", "--force", sha], cwd=str(dest_path))
        except RuntimeError:
            _run(["git", "fetch", "origin", sha, "--depth", "1"], cwd=str(dest_path))
            _run(["git", "checkout", "--force", sha], cwd=str(dest_path))

        checked_sha = _run(["git", "rev-parse", "HEAD"], cwd=str(dest_path))
        return {
            "repo_path": str(dest_path),
            "branch": branch,
            "sha": checked_sha,
            "org": org,
            "repo": repo,
        }
