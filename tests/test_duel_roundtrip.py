"""The duel over a real websocket: invite, accept, ready, a shot, a win.

The other two duel tests stop short of the transport: one drives the rules, the
other drives the conversation with fake sockets. This one opens two real
websockets against the actual route, with only the token lookup stubbed (there
is no database here), and plays a round to a winner.

It is the test that would catch a route that never registers, a handshake that
drops the connection, or a frame the client would refuse to parse.
"""

from __future__ import annotations

import sys
import threading
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.api import duel_table, duel_ws


def _member(token: str):
    return SimpleNamespace(id=token, display_name=token.upper(), username=token)


def _app() -> TestClient:
    duel_ws.table.__init__()
    # A window long enough that the accept lands inside it. This used to be 0,
    # which read as "keep the expiry timer short" but meant the invite expired a
    # second after it was sent: the accept then found it gone, the server said
    # "That invite is gone." to the invitee, and the host's socket - waiting for
    # the lobby state - waited forever. The timer this leaves behind is dropped
    # with the event loop at the end of the test.
    duel_table.INVITE_SECONDS = 30
    duel_ws.ready_member_from_token = _member  # the only stub: there is no database here
    app = FastAPI()
    app.include_router(duel_ws.router)
    return TestClient(app)


# A read that never comes back costs the whole suite: the runner has no timeout of
# its own, so one frame that never arrives hangs every test behind it and the
# report says nothing about what was wrong. Every read here is bounded instead,
# and the failure names the frames that did arrive.
READ_TIMEOUT_SECONDS = 10.0


def _recv(socket, timeout: float = READ_TIMEOUT_SECONDS):
    """One frame, or None if nothing arrives inside the timeout."""
    box: list[dict] = []
    reader = threading.Thread(target=lambda: box.append(socket.receive_json()), daemon=True)
    reader.start()
    reader.join(timeout)
    return box[0] if box else None


def _expect(socket, kind: str, limit: int = 12) -> dict:
    """Read until `kind` arrives. Anything else is a frame we did not need."""
    seen: list[str] = []
    for _ in range(limit):
        message = _recv(socket)
        if message is None:
            raise AssertionError(
                f"no {kind} within {READ_TIMEOUT_SECONDS}s; frames that did arrive: {seen}"
            )
        seen.append(message["type"])
        if message["type"] == kind:
            return message
    raise AssertionError(f"no {kind} in {limit} frames; frames that did arrive: {seen}")


def test_a_whole_round_over_two_real_sockets():
    client = _app()
    with (
        client.websocket_connect("/ws/duel?token=a") as a,
        client.websocket_connect("/ws/duel?token=b") as b,
    ):
        # a connected first, so its first online frame is only itself; the
        # second one is the room as it stands now
        first = _expect(a, "duel.online")
        assert {m["id"] for m in first["members"]} == {"a"}
        assert {m["id"] for m in _expect(b, "duel.online")["members"]} == {"a", "b"}
        assert {m["id"] for m in _expect(a, "duel.online")["members"]} == {"a", "b"}

        a.send_json({"type": "duel.invite", "to": "b"})
        invite = _expect(b, "duel.invited")["challenge"]
        assert invite["from"] == "a" and invite["id"]

        b.send_json({"type": "duel.accept", "challenge": invite["id"]})
        lobby = _expect(a, "duel.state")["match"]
        assert lobby["phase"] == "lobby" and len(lobby["seats"]) == 2

        a.send_json({"type": "duel.ready", "game": lobby["id"]})
        _expect(a, "duel.state")
        b.send_json({"type": "duel.ready", "game": lobby["id"]})

        playing = _expect(a, "duel.state")["match"]
        assert playing["phase"] == "playing"
        assert playing["game"]["tube"]["left"] > 0
        kinds = [m["event"]["kind"] for m in (_expect(a, "duel.event"), _expect(a, "duel.event"))]
        assert kinds == ["toss", "load"], kinds

        for _ in range(40):
            state = playing
            if state["phase"] == "over":
                break
            if state["phase"] == "between":
                # a round just ended. The next one is dealt when both seats say
                # ready, so a loop that only ever shoots would sit here getting
                # not_your_turn until it timed out.
                a.send_json({"type": "duel.ready", "game": state["id"]})
                b.send_json({"type": "duel.ready", "game": state["id"]})
                playing = _expect(a, "duel.state", limit=40)["match"]
                continue
            seat = state["game"]["turn"]
            socket = a if seat == state["you"] else b
            socket.send_json(
                {
                    "type": "duel.action",
                    "game": state["id"],
                    "action": {"kind": "shoot", "at": "other"},
                }
            )
            playing = _expect(a, "duel.state", limit=40)["match"]

        assert playing["phase"] == "over", "the round has to end"
        assert playing["winner"] in (0, 1)
        # b has been quiet the whole round, so its queue is long: drain it
        ended = _expect(b, "duel.ended", limit=400)
        assert ended["winner"] in (0, 1)
        assert ended["match"]["phase"] == "over"
