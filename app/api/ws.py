"""Websocket for live room updates.

Protocol (server -> client):
  {"type": "hello", "room_id", "last_seq", "replayed"}
  {"type": "message", "message": {...}}          # same shape as MessageOut
  {"type": "message_deleted", "room_id", "message_id"}
  {"type": "read", "room_id", "member_id", "last_read_seq"}
  {"type": "pong"}
  {"type": "snapshot", "stale_after_seconds", "members": [...]}   # on connect
  {"type": "delta", "members": [...]}                             # coalesced, 100 ms
  {"type": "gone", "member_ids": [...]}                           # socket closed
  {"type": "error", "code", "detail"}

Client -> server: {"type": "ping"} or
{"type": "pos", "x", "y", "heading"} (at most one per 100 ms); anything else is ignored.

Connect with ?token=<bearer token>&after_seq=<last seq you have> to replay
messages missed while disconnected.
"""

from __future__ import annotations

import json
import logging
import uuid

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from ..errors import AppError, AuthError
from ..presence import presence
from ..realtime import hub
from ..services import chat as chat_service
from .deps import member_from_token

log = logging.getLogger(__name__)
router = APIRouter()


def _token(websocket: WebSocket, query_token: str | None) -> str | None:
    if query_token:
        return query_token
    header = websocket.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        return header.split(" ", 1)[1].strip()
    return None


@router.websocket("/ws/rooms/{room_id}")
async def room_socket(
    websocket: WebSocket,
    room_id: uuid.UUID,
    token: str | None = Query(default=None),
    after_seq: int = Query(default=0, ge=0),
) -> None:
    await websocket.accept()
    room_key = str(room_id)

    try:
        raw_token = _token(websocket, token)
        if not raw_token:
            raise AuthError("Not authenticated")
        member = await run_in_threadpool(member_from_token, raw_token)
        await run_in_threadpool(chat_service.get_room, member, room_id)
    except AppError as exc:
        await websocket.send_json({"type": "error", "code": exc.code, "detail": exc.message})
        await websocket.close(code=4401 if isinstance(exc, AuthError) else 4404)
        return
    except Exception:  # pragma: no cover - defensive
        log.exception("websocket handshake failed")
        await websocket.close(code=1011)
        return

    await hub.join(room_key, websocket)
    try:
        last_seq = await run_in_threadpool(chat_service.last_seq, member, room_id)
        replayed = []
        if after_seq:
            replayed = await run_in_threadpool(
                chat_service.messages_after, member, room_id, after_seq
            )
        await websocket.send_json(
            {
                "type": "hello",
                "room_id": room_key,
                "last_seq": last_seq,
                "replayed": len(replayed),
            }
        )
        for message in replayed:
            await websocket.send_json(chat_service.message_event(message))

        await presence.join(room_id, websocket, member)

        while True:
            raw = await websocket.receive_text()
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if not isinstance(payload, dict):
                continue
            kind = payload.get("type")
            if kind == "ping":
                await websocket.send_json({"type": "pong"})
            elif kind == "pos":
                await presence.move(room_id, websocket, member, payload)
    except WebSocketDisconnect:
        pass
    finally:
        await presence.leave(room_id, websocket)
        await hub.leave(room_key, websocket)
