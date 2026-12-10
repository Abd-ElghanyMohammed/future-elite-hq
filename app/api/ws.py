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
messages missed while disconnected. A client that would rather keep the token out
of the URL can send it as the second subprotocol value instead:
new WebSocket(url, ["bearer", token]).

The handshake applies the same rules as the HTTP API: a valid token, the
first-login gates, room access, an allowed origin, and a limit on repeated
failures from one address.
"""

from __future__ import annotations

import json
import logging
import uuid
from urllib.parse import urlsplit

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from .. import ratelimit
from ..config import get_settings
from ..errors import AppError, AuthError
from ..presence import presence
from ..realtime import hub, member_channel
from ..services import chat as chat_service
from .deps import ready_member_from_token

log = logging.getLogger(__name__)
router = APIRouter()


def _subprotocols(websocket: WebSocket) -> list[str]:
    raw = websocket.headers.get("sec-websocket-protocol", "")
    return [item.strip() for item in raw.split(",") if item.strip()]


def _token(websocket: WebSocket, query_token: str | None, protocols: list[str]) -> str | None:
    if query_token:
        return query_token
    header = websocket.headers.get("authorization", "")
    if header.lower().startswith("bearer "):
        return header.split(" ", 1)[1].strip()
    # A browser cannot set headers on a WebSocket, so the token may arrive as the
    # second subprotocol value: new WebSocket(url, ["bearer", token]).
    if len(protocols) >= 2 and protocols[0].lower() == "bearer":
        return protocols[1]
    return None


def _origin_allowed(websocket: WebSocket) -> bool:
    """A page on another site must not open this socket.

    A missing Origin means a non-browser client, which is not a cross-site
    request. The host serving the app and anything in CORS_ORIGINS are allowed,
    so the front end works whether this app serves it or it has its own origin.
    """
    origin = websocket.headers.get("origin")
    if not origin:
        return True
    if origin in get_settings().cors_origins:
        return True
    return urlsplit(origin).netloc == websocket.headers.get("host", "")


@router.websocket("/ws/rooms/{room_id}")
async def room_socket(
    websocket: WebSocket,
    room_id: uuid.UUID,
    token: str | None = Query(default=None),
    after_seq: int = Query(default=0, ge=0),
) -> None:
    protocols = _subprotocols(websocket)
    uses_bearer_protocol = len(protocols) >= 2 and protocols[0].lower() == "bearer"
    await websocket.accept(subprotocol="bearer" if uses_bearer_protocol else None)
    room_key = str(room_id)
    ip = ratelimit.client_ip(
        websocket.client.host if websocket.client else None,
        websocket.headers.get("x-forwarded-for"),
    )

    if not _origin_allowed(websocket):
        await websocket.send_json(
            {"type": "error", "code": "forbidden", "detail": "Origin not allowed"}
        )
        await websocket.close(code=4403)
        return

    blocked_for = ratelimit.ws_handshake_blocked(ip)
    if blocked_for:
        await websocket.send_json(
            {
                "type": "error",
                "code": "too_many_attempts",
                "detail": f"Too many failed connections. Try again in {blocked_for} seconds.",
            }
        )
        await websocket.close(code=4429)
        return

    try:
        raw_token = _token(websocket, token, protocols)
        if not raw_token:
            raise AuthError("Not authenticated")
        member = await run_in_threadpool(ready_member_from_token, raw_token)
        await run_in_threadpool(chat_service.get_room, member, room_id)
    except AppError as exc:
        if isinstance(exc, AuthError):
            ratelimit.ws_handshake_failed(ip)
        await websocket.send_json({"type": "error", "code": exc.code, "detail": exc.message})
        await websocket.close(code=4401 if isinstance(exc, AuthError) else 4404)
        return
    except Exception:  # pragma: no cover - defensive
        log.exception("websocket handshake failed")
        await websocket.close(code=1011)
        return

    await hub.join(room_key, websocket)
    # The same socket also listens on the member's own channel, which is how a
    # private push (a standup reaching the leader) skips the room feed entirely.
    personal_key = member_channel(member.id)
    await hub.join(personal_key, websocket)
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
        await hub.leave(personal_key, websocket)
