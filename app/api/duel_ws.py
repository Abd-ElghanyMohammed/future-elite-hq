"""The duel's socket: one route, the room socket's handshake, and a loop.

The conversation lives in `duel_table.py`; this file is the transport. The
handshake is the room socket's, imported rather than copied: same token, same
origin rule, same failure limit, so there is no second auth path.
"""

from __future__ import annotations

import contextlib
import json
import logging

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from .. import ratelimit
from ..game.match import away, back, seat_of_member
from .deps import ready_member_from_token
from .duel_table import (
    ERRORS,
    MAX_FRAME_BYTES,
    _accept,
    _action,
    _cancel,
    _decline,
    _invite,
    _join,
    _leave,
    _match_of,
    _now_ms,
    _ready,
    hold,
    table,
)
from .ws import _origin_allowed, _subprotocols, _token

log = logging.getLogger(__name__)

router = APIRouter()

# ---- the socket ------------------------------------------------------------


@router.websocket("/ws/duel")
async def duel_socket(websocket: WebSocket, token: str | None = Query(default=None)) -> None:
    protocols = _subprotocols(websocket)
    uses_bearer = len(protocols) >= 2 and protocols[0].lower() == "bearer"
    await websocket.accept(subprotocol="bearer" if uses_bearer else None)
    ip = ratelimit.client_ip(
        websocket.client.host if websocket.client else None,
        websocket.headers.get("x-forwarded-for"),
    )

    if not _origin_allowed(websocket):
        await websocket.send_json(
            {"type": "duel.error", "code": "forbidden", "detail": "Origin not allowed"}
        )
        await websocket.close(code=4403)
        return

    blocked_for = ratelimit.ws_handshake_blocked(ip)
    if blocked_for:
        await websocket.send_json(
            {
                "type": "duel.error",
                "code": ERRORS["RATE_LIMITED"],
                "detail": f"Too many attempts. Try again in {blocked_for} seconds.",
            }
        )
        await websocket.close(code=4429)
        return

    try:
        raw_token = _token(websocket, token, protocols)
        if not raw_token:
            raise PermissionError("Not authenticated")
        member = await run_in_threadpool(ready_member_from_token, raw_token)
    except PermissionError:
        ratelimit.ws_handshake_failed(ip)
        await websocket.send_json(
            {"type": "duel.error", "code": "unauthorized", "detail": "Not authenticated"}
        )
        await websocket.close(code=4401)
        return
    except Exception:
        log.exception("duel: handshake failed")
        await websocket.close(code=1011)
        return

    me = str(member.id)
    async with table.lock:
        table.sockets[me] = websocket
        table.names[me] = member.display_name or member.username
        held = table.by_member.get(me)
        if held and table.matches.get(held):
            match = back(table.matches[held], seat_of_member(table.matches[held], me), _now_ms())
            table.keep(match)
    await table.online()
    # a finished match is not a table to sit at: release this member rather than
    # handing them a dead one and refusing every invite they send
    async with table.lock:
        table.release_if_finished(me)
    match = _match_of(member)
    if match is not None:
        await table.send_state(match)

    try:
        while True:
            raw = await websocket.receive_text()
            if len(raw) > MAX_FRAME_BYTES:
                continue
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if not isinstance(payload, dict):
                continue
            kind = payload.get("type")
            if kind == "duel.ping":
                await websocket.send_json({"type": "duel.pong"})
            elif kind == "duel.invite":
                await _invite(member, payload)
            elif kind == "duel.accept":
                await _accept(member, payload)
            elif kind == "duel.join":
                await _join(member, payload)
            elif kind == "duel.decline":
                await _decline(member, payload)
            elif kind == "duel.cancel":
                await _cancel(member, payload)
            elif kind == "duel.ready":
                await _ready(member, payload)
            elif kind == "duel.action":
                await _action(member, payload)
            elif kind == "duel.leave":
                await _leave(member, payload)
            elif kind == "duel.rematch":
                await _rematch(member, payload)
    except WebSocketDisconnect:
        pass
    finally:
        async with table.lock:
            table.drop(me, websocket)
            lost = table.forget_invites(me)
            held = table.by_member.get(me)
            if held and table.matches.get(held):
                seat = seat_of_member(table.matches[held], me)
                match = away(table.matches[held], seat, _now_ms())
                # the second seat leaving cancels the match: keep() releases both
                table.keep(match)
                deadline = (
                    match["away"][seat]["deadline"]
                    if seat is not None and match["away"][seat]
                    else None
                )
            else:
                match, deadline = None, None
        for invite in lost:
            # the other side of an invite this member can no longer take or give
            other = invite["from"] if invite["to"] == me else invite["to"]
            await table.send(
                other,
                {
                    "type": "duel.error",
                    "code": ERRORS["INVITE_EXPIRED"],
                    "detail": "They left the room.",
                },
            )
        if not table.sockets:
            table.cancel_timers()
        await table.online()
        if match is not None:
            await table.send_state(match)
            if deadline is not None:
                table.later(
                    max(0.0, (deadline - _now_ms()) / 1000.0) + 0.5,
                    lambda: hold(match["id"], seat),
                )


def _shutdown() -> None:
    for task in list(table.tasks):
        task.cancel()


@contextlib.asynccontextmanager
async def lifespan():
    """Cancel anything still sleeping when the app goes down."""
    try:
        yield
    finally:
        _shutdown()
