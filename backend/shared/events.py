import json
from datetime import datetime, timezone
from .redis_client import get_sync_events_client


def _utc_ts() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def publish_event(run_id: str, event: dict) -> None:
    payload = dict(event)
    payload["run_id"] = run_id
    payload.setdefault("ts", _utc_ts())

    client = get_sync_events_client()
    channel = f"run:{run_id}:events"
    client.publish(channel, json.dumps(payload))
