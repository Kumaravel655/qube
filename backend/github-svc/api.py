from __future__ import annotations

from typing import Any

import httpx


class GitHubAPI:
    BASE = "https://api.github.com"

    def __init__(self, token: str, timeout: float = 15.0):
        if not token:
            raise ValueError("GitHub token is required")
        self._token = token
        self._timeout = timeout

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"token {self._token}",
            "Accept": "application/vnd.github+json",
        }

    async def _request(self, method: str, path: str, payload: dict[str, Any] | None = None) -> dict | list:
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.request(
                method,
                f"{self.BASE}{path}",
                headers=self._headers(),
                json=payload,
            )
            if response.status_code >= 400:
                raise RuntimeError(f"GitHub API request failed ({response.status_code}): {response.text}")
            if not response.content:
                return {}
            return response.json()

    async def get_orgs(self) -> list[dict]:
        data = await self._request("GET", "/user/orgs")
        return data if isinstance(data, list) else []

    async def get_repos(self, org: str) -> list[dict]:
        data = await self._request("GET", f"/orgs/{org}/repos?per_page=100&sort=updated")
        return data if isinstance(data, list) else []

    async def get_branches(self, org: str, repo: str) -> list[dict]:
        data = await self._request("GET", f"/repos/{org}/{repo}/branches?per_page=100")
        return data if isinstance(data, list) else []

    async def get_commits(self, org: str, repo: str, branch: str, limit: int = 20) -> list[dict]:
        safe_limit = max(1, min(limit, 100))
        data = await self._request("GET", f"/repos/{org}/{repo}/commits?sha={branch}&per_page={safe_limit}")
        return data if isinstance(data, list) else []

    async def get_head_sha(self, org: str, repo: str, branch: str) -> str:
        data = await self._request("GET", f"/repos/{org}/{repo}/branches/{branch}")
        if not isinstance(data, dict):
            raise RuntimeError("Unexpected response while fetching head SHA")
        return str(data.get("commit", {}).get("sha", ""))

    async def post_commit_status(
        self,
        org: str,
        repo: str,
        sha: str,
        gate_decision: str,
        run_id: str,
        target_url: str,
    ) -> dict:
        gh_state = {"PASS": "success", "WARN": "success", "BLOCK": "failure"}.get(gate_decision, "error")
        payload = {
            "state": gh_state,
            "target_url": target_url,
            "description": f"QUBE gate: {gate_decision}",
            "context": "qube/quality-gate",
        }
        data = await self._request("POST", f"/repos/{org}/{repo}/statuses/{sha}", payload)
        if not isinstance(data, dict):
            raise RuntimeError("Unexpected response while posting commit status")
        data["run_id"] = run_id
        return data
