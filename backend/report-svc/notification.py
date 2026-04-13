import httpx


def send_slack(webhook_url: str, run_id: str, gate_result: dict, run_meta: dict) -> None:
    badge = gate_result.get("decision", "UNKNOWN")
    reasons = gate_result.get("reasons", [])

    payload = {
        "blocks": [
            {
                "type": "header",
                "text": {
                    "type": "plain_text",
                    "text": f"QUBE Gate: {badge}",
                },
            },
            {
                "type": "section",
                "fields": [
                    {"type": "mrkdwn", "text": f"*Run:* {run_id}"},
                    {"type": "mrkdwn", "text": f"*Branch:* {run_meta.get('branch', '-') }"},
                    {"type": "mrkdwn", "text": f"*SHA:* {run_meta.get('commit_sha', '-') }"},
                    {"type": "mrkdwn", "text": f"*Actor:* {run_meta.get('actor', '-') }"},
                ],
            },
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": "*Reasons:*\n" + ("\n".join([f"- {reason}" for reason in reasons]) if reasons else "- None"),
                },
            },
        ]
    }

    with httpx.Client(timeout=10) as client:
        response = client.post(webhook_url, json=payload)
        response.raise_for_status()
