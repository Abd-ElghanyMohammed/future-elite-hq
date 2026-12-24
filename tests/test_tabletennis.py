"""Table tennis: the board by the court, and the match that puts a name on it.

The server relays a match between two members; it never simulates the ball. So
the parts worth testing are the ones the server owns: who may read the board,
who may start a match, which result is accepted, and what name and score reach
the board.
"""

from __future__ import annotations

import time

from app import db
from app.repositories import tt_results as tt_results_repo

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _leader(client) -> dict[str, str]:
    return auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))


def _room(client, headers, name="Team Lounge") -> dict:
    rooms = client.get("/api/rooms", headers=headers).json()["rooms"]
    return next(room for room in rooms if room["name"] == name)


def _drain(ws, wanted: str, tries: int = 8) -> dict:
    """Read until an event of the wanted type arrives; presence deltas interleave."""
    seen = []
    for _ in range(tries):
        event = ws.receive_json()
        seen.append(event.get("type"))
        if event.get("type") == wanted:
            return event
    raise AssertionError(f"no {wanted} event, saw {seen}")


def _drain_results(ws, wanted: int = 2, tries: int = 10) -> list[dict]:
    """A finished match reaches a player twice: their own channel and the room."""
    seen = []
    events = []
    for _ in range(tries):
        event = ws.receive_json()
        seen.append(event.get("type"))
        if event.get("type") == "tt_result":
            events.append(event)
            if len(events) == wanted:
                return events
    raise AssertionError(f"only {len(events)} tt_result event(s), saw {seen}")


def _types_until_pong(ws, tries: int = 8) -> list[str]:
    """Everything the socket delivers before it answers a ping."""
    seen = []
    for _ in range(tries):
        event = ws.receive_json()
        seen.append(event.get("type"))
        if event.get("type") == "pong":
            return seen
    raise AssertionError(f"no pong, saw {seen}")


def _board(client, headers, query: str = "") -> list[dict]:
    response = client.get(f"/api/tt/recent{query}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()["results"]


def _wait_for_board(client, headers, count: int, tries: int = 20) -> list[dict]:
    """The result is written from a worker thread, so give it a moment to land."""
    rows: list[dict] = []
    for _ in range(tries):
        rows = _board(client, headers)
        if len(rows) >= count:
            return rows
        time.sleep(0.1)
    return rows


def test_the_board_needs_a_signed_in_member(client):
    assert client.get("/api/tt/recent").status_code == 401
    assert client.get("/api/tt/recent", headers={"Authorization": "Bearer nonsense"}).status_code == 401
    assert _board(client, _leader(client)) == []


def test_the_board_returns_the_newest_results_first_and_honours_the_limit(client):
    admin = _leader(client)
    with db.session() as cur:
        for name, played in (
            ("oldest", "2026-12-01T10:00:00+00:00"),
            ("middle", "2026-12-02T10:00:00+00:00"),
            ("newest", "2026-12-03T10:00:00+00:00"),
        ):
            cur.execute(
                "INSERT INTO tt_results (winner_name, score, played_at) VALUES (%s, %s, %s)",
                (name, "11 - 4", played),
            )

    rows = _board(client, admin)
    assert [row["winner_name"] for row in rows] == ["newest", "middle", "oldest"]
    assert rows[0]["score"] == "11 - 4"
    assert rows[0]["played_at"].startswith("2026-12-03")

    assert [row["winner_name"] for row in _board(client, admin, "?limit=2")] == ["newest", "middle"]
    assert _board(client, admin, "?limit=20") != []


def test_the_limit_bounds_are_enforced(client):
    admin = _leader(client)
    assert client.get("/api/tt/recent?limit=0", headers=admin).status_code == 422
    assert client.get("/api/tt/recent?limit=21", headers=admin).status_code == 422
    assert client.get("/api/tt/recent?limit=abc", headers=admin).status_code == 422


def test_a_finished_match_puts_the_winner_on_the_board(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, bob_token = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={alice_token}") as a:
        _drain(a, "hello")
        _drain(a, "snapshot")
        with client.websocket_connect(f"/ws/rooms/{room['id']}?token={bob_token}") as b:
            _drain(b, "hello")
            _drain(b, "snapshot")

            a.send_json({"type": "tt_challenge", "to": bob["id"]})
            challenge = _drain(b, "tt_challenge")
            assert challenge["from"]["id"] == alice["id"]

            b.send_json({"type": "tt_accept", "to": alice["id"]})
            start = _drain(a, "tt_start")
            assert sorted(start["players"]) == sorted([alice["id"], bob["id"]])
            _drain(b, "tt_start")

            a.send_json(
                {"type": "tt_result", "match_id": start["match_id"], "winner": alice["id"], "score": "11 - 3"}
            )
            results = _drain_results(a)
            assert [event["winner"] for event in results] == [alice["id"], alice["id"]]
            assert results[0]["score"] == "11 - 3"

    rows = _wait_for_board(client, admin, 1)
    assert len(rows) == 1
    assert rows[0]["winner_name"] == alice["display_name"]
    assert rows[0]["score"] == "11 - 3"


def test_the_board_takes_its_name_from_the_server_not_the_client(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, bob_token = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={alice_token}") as a:
        _drain(a, "hello")
        _drain(a, "snapshot")
        with client.websocket_connect(f"/ws/rooms/{room['id']}?token={bob_token}") as b:
            _drain(b, "hello")
            _drain(b, "snapshot")
            a.send_json({"type": "tt_challenge", "to": bob["id"]})
            _drain(b, "tt_challenge")
            b.send_json({"type": "tt_accept", "to": alice["id"]})
            start = _drain(a, "tt_start")
            _drain(b, "tt_start")

            a.send_json(
                {
                    "type": "tt_result",
                    "match_id": start["match_id"],
                    "winner": alice["id"],
                    "winner_name": "Ghost Player",
                    "score": "11 - 0",
                }
            )
            _drain_results(a)

    rows = _wait_for_board(client, admin, 1)
    assert rows[0]["winner_name"] == alice["display_name"]
    assert "Ghost Player" not in [row["winner_name"] for row in rows]


def test_a_winner_who_did_not_play_is_ignored(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, bob_token = new_active_member(client, admin)
    outsider, _ = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={alice_token}") as a:
        _drain(a, "hello")
        _drain(a, "snapshot")
        with client.websocket_connect(f"/ws/rooms/{room['id']}?token={bob_token}") as b:
            _drain(b, "hello")
            _drain(b, "snapshot")
            a.send_json({"type": "tt_challenge", "to": bob["id"]})
            _drain(b, "tt_challenge")
            b.send_json({"type": "tt_accept", "to": alice["id"]})
            start = _drain(a, "tt_start")
            _drain(b, "tt_start")

            a.send_json(
                {
                    "type": "tt_result",
                    "match_id": start["match_id"],
                    "winner": outsider["id"],
                    "score": "11 - 0",
                }
            )
            a.send_json({"type": "ping"})
            assert "tt_result" not in _types_until_pong(a)

    assert _board(client, admin) == []


def test_a_score_that_is_not_a_score_is_not_stored(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, bob_token = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={alice_token}") as a:
        _drain(a, "hello")
        _drain(a, "snapshot")
        with client.websocket_connect(f"/ws/rooms/{room['id']}?token={bob_token}") as b:
            _drain(b, "hello")
            _drain(b, "snapshot")
            a.send_json({"type": "tt_challenge", "to": bob["id"]})
            _drain(b, "tt_challenge")
            b.send_json({"type": "tt_accept", "to": alice["id"]})
            start = _drain(a, "tt_start")
            _drain(b, "tt_start")

            a.send_json(
                {
                    "type": "tt_result",
                    "match_id": start["match_id"],
                    "winner": alice["id"],
                    "score": "I won, obviously",
                }
            )
            results = _drain_results(a)
            assert results[0]["score"] is None

    rows = _wait_for_board(client, admin, 1)
    assert rows[0]["score"] is None
    assert rows[0]["winner_name"] == alice["display_name"]


def test_a_member_cannot_start_a_match_nobody_challenged_them_to(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, _ = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={alice_token}") as a:
        _drain(a, "hello")
        _drain(a, "snapshot")
        # No challenge from bob, so alice cannot open a match against him.
        a.send_json({"type": "tt_accept", "to": bob["id"]})
        a.send_json({"type": "ping"})
        assert "tt_start" not in _types_until_pong(a)

    assert _board(client, admin) == []


def test_a_result_cannot_be_reported_twice(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, bob_token = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={alice_token}") as a:
        _drain(a, "hello")
        _drain(a, "snapshot")
        with client.websocket_connect(f"/ws/rooms/{room['id']}?token={bob_token}") as b:
            _drain(b, "hello")
            _drain(b, "snapshot")
            a.send_json({"type": "tt_challenge", "to": bob["id"]})
            _drain(b, "tt_challenge")
            b.send_json({"type": "tt_accept", "to": alice["id"]})
            start = _drain(a, "tt_start")
            _drain(b, "tt_start")

            payload = {"type": "tt_result", "match_id": start["match_id"], "winner": alice["id"], "score": "11 - 5"}
            a.send_json(payload)
            _drain_results(a)
            # The match is finished: a second result for it goes nowhere.
            a.send_json(payload)
            a.send_json({"type": "ping"})
            assert "tt_result" not in _types_until_pong(a)

    assert len(_wait_for_board(client, admin, 1)) == 1
