from __future__ import annotations

import asyncio

import httpx


def _gate_to_github_state(decision: str) -> str:
    return {"PASS": "success", "WARN": "success", "BLOCK": "failure"}.get(decision, "error")


async def post_commit_status(
    token: str,
    org: str,
    repo: str,
    sha: str,
    decision: str,
    run_id: str,
    target_url: str,
) -> dict:
    if not token:
        raise ValueError("GitHub token is required")

    payload = {
        "state": _gate_to_github_state(decision),
        "target_url": target_url,
        "description": f"QUBE gate: {decision}",
        "context": "qube/quality-gate",
    }
    headers = {
        "Authorization": f"token {token}",
        "Accept": "application/vnd.github+json",
    }

    async with httpx.AsyncClient(timeout=15) as client:
        response = await client.post(
            f"https://api.github.com/repos/{org}/{repo}/statuses/{sha}",
            headers=headers,
            json=payload,
        )
        if response.status_code >= 400:
            raise RuntimeError(f"Failed to post GitHub status ({response.status_code}): {response.text}")
        data = response.json() if response.content else {}
        data["run_id"] = run_id
        return data


def post_commit_status_sync(
    token: str,
    org: str,
    repo: str,
    sha: str,
    decision: str,
    run_id: str,
    target_url: str,
) -> dict:
    try:
        running_loop = asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(post_commit_status(token, org, repo, sha, decision, run_id, target_url))

    if running_loop.is_running():
        new_loop = asyncio.new_event_loop()
        try:
            return new_loop.run_until_complete(post_commit_status(token, org, repo, sha, decision, run_id, target_url))
        finally:
            new_loop.close()

    return running_loop.run_until_complete(post_commit_status(token, org, repo, sha, decision, run_id, target_url))
