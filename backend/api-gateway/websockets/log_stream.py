import json
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from auth import decode_access_token
from models.run import Run, RunStage
from shared.db import SessionLocal
from shared.redis_client import get_async_events_client

router = APIRouter()


async def _get_current_run_state(run_id: str) -> dict:
    async with SessionLocal() as db:
        run_result = await db.execute(select(Run).where(Run.id == run_id))
        run = run_result.scalar_one_or_none()

        stage_result = await db.execute(select(RunStage).where(RunStage.run_id == run_id))
        stages = {
            stage.stage: {
                "status": stage.status,
                "total": stage.total,
                "passed": stage.passed,
                "failed": stage.failed,
                "gate_impact": stage.gate_impact,
            }
            for stage in stage_result.scalars().all()
        }

        return {
            "run_id": run_id,
            "status": run.status if run else "unknown",
            "gate_decision": run.gate_decision if run else None,
            "stages": stages,
            "logs": [],
        }


@router.websocket("/ws/runs/{run_id}/logs")
async def stream_run_logs(websocket: WebSocket, run_id: str) -> None:
    await websocket.accept()

    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=1008)
        return

    try:
        decode_access_token(token)
    except Exception:
        await websocket.close(code=1008)
        return

    redis_client = get_async_events_client()
    pubsub = redis_client.pubsub()
    channel = f"run:{run_id}:events"
    await pubsub.subscribe(channel)

    init_state = await _get_current_run_state(run_id)
    await websocket.send_json({"type": "init", "data": init_state})

    try:
        async for message in pubsub.listen():
            if message.get("type") != "message":
                continue

            payload = message.get("data")
            if isinstance(payload, bytes):
                payload = payload.decode("utf-8")
            event = json.loads(payload)
            await websocket.send_json(event)

            if event.get("type") == "run_complete":
                await websocket.close(code=1000)
                break
    except WebSocketDisconnect:
        pass
    finally:
        await pubsub.unsubscribe(channel)
        await redis_client.aclose()
