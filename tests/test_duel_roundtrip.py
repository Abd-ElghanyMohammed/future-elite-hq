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
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.api import duel_table, duel_ws  # noqa: E402


def _member(token: str):
    return SimpleNamespace(id=token, display_name=token.upper(), username=token)


def _app() -> TestClient:
    duel_ws.table.__init__()
    # the invite's expiry timer outlives the match by a minute, and a test that
    # waits for it is a test nobody runs
    duel_table.INVITE_SECONDS = 0
    duel_ws.ready_member_from_token = _member  # the only stub: there is no database here
    app = FastAPI()
    app.include_router(duel_ws.router)
    return TestClient(app)


def _expect(socket, kind: str, limit: int = 12) -> dict:
    """Read until `kind` arrives. Anything else is a frame we did not need."""
    for _ in range(limit):
        message = socket.receive_json()
        if message["type"] == kind:
            return message
    raise AssertionError(f"no {kind} arrived")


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
