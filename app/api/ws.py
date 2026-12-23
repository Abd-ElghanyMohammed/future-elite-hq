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

import asyncio
import json
import logging
import re
import time
import uuid
from urllib.parse import urlsplit

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

from .. import ratelimit
from .. import tabletennis as tt
from ..config import get_settings
from ..errors import AppError, AuthError
from ..presence import presence
from ..realtime import hub, member_channel
from ..services import chat as chat_service
from ..session import COOKIE_NAME
from .deps import ready_member_from_token

log = logging.getLogger(__name__)
router = APIRouter()

# ---- table tennis ---------------------------------------------------------
# Two members, one match, the ball relayed between them. The server keeps the
# pairing and passes state; it does not simulate anything.

def _brief(member) -> dict:
    name = getattr(member, "name", None) or getattr(member, "username", None) or ""
    # the id is a UUID on the member row: send it as text, or send_json raises
    # and the hub drops the socket it could not write to
    return {"id": str(member.id), "name": name}


def _target_id(payload):
    # member ids are UUID strings; accept an int too so the shape cannot bite
    raw = payload.get("to")
    if isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return raw
    if isinstance(raw, str) and raw.strip():
        return raw.strip()
    return None


# A pending challenge, so a match can only start when the other side asked for
# one. Keyed (challenger, target); a stale entry is forgotten after five minutes.
CHALLENGE_TTL_SECONDS = 5 * 60
_challenges: dict[tuple[str, str], float] = {}


def _remember_challenge(challenger: str, target: str) -> None:
    now = time.time()
    for key, at in list(_challenges.items()):
        if now - at > CHALLENGE_TTL_SECONDS:
            _challenges.pop(key, None)
    _challenges[(challenger, target)] = now


def _take_challenge(challenger: str, target: str) -> bool:
    """True when `challenger` has an open challenge to `target`; consumes it."""
    now = time.time()
    at = _challenges.pop((challenger, target), None)
    return at is not None and now - at <= CHALLENGE_TTL_SECONDS


# A table tennis score line: two small numbers, "11 - 3" or "9:11". Anything
# else is not a score, and the board stores nothing rather than a free-text field
# a client could fill with anything.
_SCORE_RE = re.compile(r"^\d{1,2}\s*[-:]\s*\d{1,2}$")


def _clean_score(value) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    return text if _SCORE_RE.match(text) else None


def _mode(payload) -> str:
    return "2v2" if payload.get("mode") == "2v2" else "1v1"


def _vec(value) -> list[float] | None:
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        return None
    try:
        return [float(v) for v in value]
    except (TypeError, ValueError):
        return None


async def _tt_challenge(room_key: str, member, payload: dict) -> None:
    target = _target_id(payload)
    if target is None or target == member.id:
        return
    mode = _mode(payload)
    _remember_challenge(str(member.id), target)
    await hub.send_to(
        member_channel(target),
        {"type": "tt_challenge", "from": _brief(member), "mode": mode, "room_id": room_key},
    )

async def _tt_accept(room_key: str, member, payload: dict) -> None:
    target = _target_id(payload)
    if target is None or target == member.id:
        return
    # The target must have challenged this member: nobody gets pulled into a
    # match they did not ask for, and no match exists without both sides.
    if not _take_challenge(str(target), str(member.id)):
        return
    mode = _mode(payload)
    match = tt.create(room_key, [str(target), str(member.id)], mode)
    for seat, who in ((0, target), (1, member.id)):
        await hub.send_to(
            member_channel(who),
            {
                "type": "tt_start",
                "match_id": match.id,
                "seat": seat,
                "mode": mode,
                "players": [str(target), str(member.id)],
            },
        )


async def _tt_leave(member, payload: dict) -> None:
    # one side walked away from a live match: end it for both, so the other
    # screen does not keep playing a match with nobody in it
    match = tt.finish(str(payload.get("match_id") or ""))
    if match is None or str(member.id) not in match.players:
        return
    for other in match.players:
        await hub.send_to(
            member_channel(other),
            {"type": "tt_end", "match_id": match.id, "reason": "left", "by": str(member.id)},
        )


async def _tt_ball(member, payload: dict) -> None:
    match = tt.get(str(payload.get("match_id") or ""))
    if match is None or str(member.id) not in match.players:
        return
    position = _vec(payload.get("p"))
    velocity = _vec(payload.get("v"))
    if position is None or velocity is None:
        return
    for other in match.players:
        if other == str(member.id):
            continue
        await hub.send_to(
            member_channel(other),
            {
                "type": "tt_ball",
                "match_id": match.id,
                "from": str(member.id),
                "p": position,
                "v": velocity,
                # optional: the owner's score line, forwarded as-is.
                # A client that does not know the field ignores it.
                "hud": payload.get("hud"),
            },
        )


async def _tt_result(room_key: str, member, payload: dict) -> None:
    match = tt.finish(str(payload.get("match_id") or ""))
    if match is None or str(member.id) not in match.players:
        return
    winner = str(payload.get("winner") or "")
    if winner not in match.players:
        # A winner has to be one of the two people who played.
        return
    score = _clean_score(payload.get("score"))
    name = await asyncio.to_thread(_winner_name, winner)
    for other in match.players:
        await hub.send_to(
            member_channel(other),
            {"type": "tt_result", "match_id": match.id, "winner": winner, "score": score},
        )
    # the room hears the result, so the board by the court can show it
    await hub.send_to(
        room_key,
        {
            "type": "tt_result",
            "match_id": match.id,
            "winner": winner,
            "winner_name": name,
            "mode": match.mode,
            "score": score,
        },
    )
    # the shared board: one row per finished match, written here so every
    # member's board agrees. A failure here never affects the result itself.
    try:
        # The name on the board is the server's, looked up from the winner's row:
        # a client cannot sign the board with someone else's name.
        if name:
            await asyncio.to_thread(_record_tt_result, name, score)
    except Exception:  # noqa: BLE001
        log.exception("tt_result: could not record the result for the board")


def _winner_name(member_id: str) -> str:
    """The winner's display name, from the database. Sync on purpose: it runs in a thread."""
    from .. import db
    from ..repositories import members as members_repo

    try:
        with db.session() as cur:
            member = members_repo.find_by_id(cur, uuid.UUID(member_id))
    except Exception:  # noqa: BLE001
        log.exception("tt_result: could not read the winner")
        return ""
    if member is None:
        return ""
    return getattr(member, "display_name", None) or getattr(member, "username", "") or ""


def _record_tt_result(winner_name: str, score) -> None:
    """One row for the board by the court. Sync on purpose: it runs in a thread."""
    from .. import db
    from ..repositories import tt_results as tt_results_repo

    with db.session() as cur:
        tt_results_repo.add(cur, winner_name, score if isinstance(score, str) else None)




def _subprotocols(websocket: WebSocket) -> list[str]:
    raw = websocket.headers.get("sec-websocket-protocol", "")
    return [item.strip() for item in raw.split(",") if item.strip()]


def _token(websocket: WebSocket, query_token: str | None, protocols: list[str]) -> str | None:
    if query_token:
        return query_token
    # the session cookie is the normal route now: the browser sends it on the
    # handshake by itself, so the page never has to hold the token
    cookie = websocket.cookies.get(COOKIE_NAME)
    if cookie:
        return cookie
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
            elif kind == "tt_challenge":
                await _tt_challenge(room_key, member, payload)
            elif kind == "tt_accept":
                await _tt_accept(room_key, member, payload)
            elif kind == "tt_leave":
                await _tt_leave(member, payload)
            elif kind == "tt_ball":
                await _tt_ball(member, payload)
            elif kind == "tt_result":
                await _tt_result(room_key, member, payload)
    except WebSocketDisconnect:
        pass
    finally:
        await presence.leave(room_id, websocket)
        await hub.leave(room_key, websocket)
        await hub.leave(personal_key, websocket)
