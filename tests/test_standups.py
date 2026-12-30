"""Standups: one row per member per day, read by the leader only.

The point of these tests is isolation, not the happy path: a member must not be
able to read another member's lines through any route or any parameter, and the
notification must reach the leader's connections and no member's.
"""

from __future__ import annotations

import uuid

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _room(client, headers, name="Team Lounge") -> dict:
    rooms = client.get("/api/rooms", headers=headers).json()["rooms"]
    return next(room for room in rooms if room["name"] == name)


def _leader(client) -> dict[str, str]:
    return auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))


def _lines(working: str = "Reading the brief") -> dict[str, str]:
    return {"working": working, "blocking": "Waiting on the API key", "finished": "The schema"}


def test_a_member_posts_todays_row_for_themselves(client):
    admin = _leader(client)
    member, token = new_active_member(client, admin)

    posted = client.post("/api/standups", json=_lines(), headers=auth(token))
    assert posted.status_code == 201, posted.text
    entry = posted.json()
    assert entry["member_id"] == member["id"]
    assert entry["display_name"] == member["display_name"]
    assert entry["working"] == "Reading the brief"
    assert entry["blocking"] == "Waiting on the API key"

    mine = client.get("/api/standups/mine", headers=auth(token))
    assert mine.status_code == 200, mine.text
    assert [item["id"] for item in mine.json()["entries"]] == [entry["id"]]


def test_posting_twice_in_one_day_replaces_the_lines(client):
    admin = _leader(client)
    _, token = new_active_member(client, admin)

    first = client.post("/api/standups", json=_lines("First draft"), headers=auth(token)).json()
    second = client.post("/api/standups", json=_lines("Second draft"), headers=auth(token))
    assert second.status_code == 201, second.text
    assert second.json()["id"] == first["id"]
    assert second.json()["working"] == "Second draft"

    mine = client.get("/api/standups/mine", headers=auth(token)).json()["entries"]
    assert len(mine) == 1


def test_a_member_cannot_write_a_row_for_someone_else(client):
    admin = _leader(client)
    victim, _ = new_active_member(client, admin)
    _, token = new_active_member(client, admin)

    # There is no member field on the body at all, and unknown fields are refused.
    response = client.post(
        "/api/standups",
        json={**_lines(), "member_id": victim["id"]},
        headers=auth(token),
    )
    assert response.status_code == 422

    mine = client.get("/api/standups/mine", headers=auth(token)).json()["entries"]
    assert mine == []


def test_mine_never_shows_another_members_rows(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, bob_token = new_active_member(client, admin)

    client.post("/api/standups", json=_lines("Alice line"), headers=auth(alice_token))
    client.post("/api/standups", json=_lines("Bob line"), headers=auth(bob_token))

    alice_rows = client.get("/api/standups/mine", headers=auth(alice_token)).json()["entries"]
    assert [row["member_id"] for row in alice_rows] == [alice["id"]]
    assert "Bob line" not in [row["working"] for row in alice_rows]

    bob_rows = client.get("/api/standups/mine", headers=auth(bob_token)).json()["entries"]
    assert [row["member_id"] for row in bob_rows] == [bob["id"]]


def test_mine_refuses_parameters_that_would_widen_it(client):
    admin = _leader(client)
    other, _ = new_active_member(client, admin)
    _, token = new_active_member(client, admin)

    for query in (f"member_id={other['id']}", "all=true"):
        response = client.get(f"/api/standups/mine?{query}", headers=auth(token))
        assert response.status_code == 422, (query, response.text)


def test_the_inbox_is_refused_for_a_member_before_any_query(client):
    admin = _leader(client)
    _, token = new_active_member(client, admin)
    client.post("/api/standups", json=_lines(), headers=auth(token))

    response = client.get("/api/standups", headers=auth(token))
    assert response.status_code == 403, response.text
    assert response.json()["code"] == "forbidden"

    seen = client.post("/api/standups/seen", headers=auth(token))
    assert seen.status_code == 403


def test_the_leader_sees_everyone_and_the_new_count_clears_after_seen(client):
    admin = _leader(client)
    alice, alice_token = new_active_member(client, admin)
    bob, bob_token = new_active_member(client, admin)

    client.post("/api/standups", json=_lines("Alice line"), headers=auth(alice_token))
    client.post("/api/standups", json=_lines("Bob line"), headers=auth(bob_token))

    inbox = client.get("/api/standups", headers=admin)
    assert inbox.status_code == 200, inbox.text
    body = inbox.json()
    assert {row["member_id"] for row in body["entries"]} == {alice["id"], bob["id"]}
    assert body["new_count"] == 2
    assert body["seen_at"] is None

    seen = client.post("/api/standups/seen", headers=admin)
    assert seen.status_code == 200, seen.text
    assert seen.json()["seen_at"]

    after = client.get("/api/standups", headers=admin).json()
    assert after["new_count"] == 0
    assert len(after["entries"]) == 2

    client.post("/api/standups", json=_lines("Alice again"), headers=auth(alice_token))
    assert client.get("/api/standups", headers=admin).json()["new_count"] == 1


def test_a_deleted_members_standup_does_not_stay_new_forever(client):
    admin = _leader(client)
    member, token = new_active_member(client, admin)
    client.post("/api/standups", json=_lines("Gone soon"), headers=auth(token))

    removed = client.delete(f"/api/admin/members/{member['id']}", headers=admin)
    assert removed.status_code == 204, removed.text

    # The inbox never lists a deleted member's row, so the badge must not count it:
    # otherwise new_count stays at 1 with an empty list and nothing to read.
    body = client.get("/api/standups", headers=admin).json()
    assert body["entries"] == []
    assert body["new_count"] == 0


def _next_of_type(websocket, wanted: str, *, tries: int = 6) -> dict:
    """Read until an event of the wanted type arrives; presence deltas may interleave."""
    seen = []
    for _ in range(tries):
        event = websocket.receive_json()
        seen.append(event.get("type"))
        if event.get("type") == wanted:
            return event
    raise AssertionError(f"no {wanted} event, saw {seen}")


def test_the_socket_delivers_a_standup_to_the_leader_only(client):
    admin = _leader(client)
    leader_token = login(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    _, member_token = new_active_member(client, admin)
    _, poster_token = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={leader_token}") as leader_ws:
        assert _next_of_type(leader_ws, "hello")["room_id"] == room["id"]
        _next_of_type(leader_ws, "snapshot")

        with client.websocket_connect(f"/ws/rooms/{room['id']}?token={member_token}") as member_ws:
            assert _next_of_type(member_ws, "hello")["room_id"] == room["id"]
            _next_of_type(member_ws, "snapshot")

            posted = client.post(
                "/api/standups", json=_lines("Pushed line"), headers=auth(poster_token)
            )
            assert posted.status_code == 201, posted.text

            event = _next_of_type(leader_ws, "standup")
            assert event["entry"]["working"] == "Pushed line"
            assert event["entry"]["member_id"] == posted.json()["member_id"]

            # The member's own socket must not have received it: the next thing it
            # sees is the answer to its own ping.
            member_ws.send_json({"type": "ping"})
            assert _next_of_type(member_ws, "pong")


def test_blank_working_line_is_refused(client):
    admin = _leader(client)
    _, token = new_active_member(client, admin)
    response = client.post(
        "/api/standups",
        json={"working": "   ", "blocking": "", "finished": ""},
        headers=auth(token),
    )
    assert response.status_code == 422
