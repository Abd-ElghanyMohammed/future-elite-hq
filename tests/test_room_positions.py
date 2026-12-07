from __future__ import annotations

import uuid

import psycopg2

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME, TEST_DATABASE_URL
from .helpers import auth, login, new_active_member


def _room(client, headers, name="Team Lounge") -> dict:
    rooms = client.get("/api/rooms", headers=headers).json()["rooms"]
    return next(room for room in rooms if room["name"] == name)


def _backdate(room_id: str, member_id: str, seconds: int) -> None:
    """Age one stored position, so the stale filter can be tested without waiting."""
    conn = psycopg2.connect(TEST_DATABASE_URL)
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE room_positions SET updated_at = now() - make_interval(secs => %s) "
                "WHERE room_id = %s AND member_id = %s",
                (seconds, room_id, member_id),
            )
    finally:
        conn.close()


def test_two_members_see_each_other_move(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    walker, walker_token = new_active_member(client, admin)
    watcher, watcher_token = new_active_member(client, admin)
    room = _room(client, auth(walker_token))

    posted = client.post(
        f"/api/rooms/{room['id']}/position",
        json={"x": 1.5, "z": -2.25, "heading": 90},
        headers=auth(walker_token),
    )
    assert posted.status_code == 200, posted.text
    own = posted.json()
    assert own["room_id"] == room["id"]
    assert own["member"]["id"] == walker["id"]
    assert (own["x"], own["z"], own["heading"]) == (1.5, -2.25, 90.0)
    assert own["updated_at"]

    seen = client.get(f"/api/rooms/{room['id']}/positions", headers=auth(watcher_token))
    assert seen.status_code == 200, seen.text
    body = seen.json()
    assert body["room_id"] == room["id"]
    assert body["stale_after_seconds"] > 0
    assert [(item["member"]["id"], item["x"], item["z"]) for item in body["positions"]] == [
        (walker["id"], 1.5, -2.25)
    ]

    # The watcher reports too, and the walker's next poll sees both, itself included.
    client.post(
        f"/api/rooms/{room['id']}/position",
        json={"x": 0, "z": 0},
        headers=auth(watcher_token),
    )
    both = client.get(f"/api/rooms/{room['id']}/positions", headers=auth(walker_token)).json()
    assert {item["member"]["id"] for item in both["positions"]} == {walker["id"], watcher["id"]}

    # A second report overwrites the row instead of adding one.
    client.post(
        f"/api/rooms/{room['id']}/position",
        json={"x": 4, "z": 5, "heading": 180},
        headers=auth(walker_token),
    )
    moved = client.get(f"/api/rooms/{room['id']}/positions", headers=auth(watcher_token)).json()
    assert len(moved["positions"]) == 2
    walker_row = next(item for item in moved["positions"] if item["member"]["id"] == walker["id"])
    assert (walker_row["x"], walker_row["z"], walker_row["heading"]) == (4.0, 5.0, 180.0)


def test_positions_are_per_room(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    lounge = _room(client, headers, "Team Lounge")
    files = _room(client, headers, "Shared Files")

    client.post(f"/api/rooms/{lounge['id']}/position", json={"x": 1, "z": 1}, headers=headers)
    elsewhere = client.get(f"/api/rooms/{files['id']}/positions", headers=headers).json()
    assert elsewhere["positions"] == []


def test_a_member_who_stops_reporting_drops_out(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers)

    client.post(f"/api/rooms/{room['id']}/position", json={"x": 2, "z": 2}, headers=headers)
    assert (
        len(client.get(f"/api/rooms/{room['id']}/positions", headers=headers).json()["positions"])
        == 1
    )

    ttl = client.get(f"/api/rooms/{room['id']}/positions", headers=headers).json()[
        "stale_after_seconds"
    ]
    _backdate(room["id"], member["id"], ttl + 5)

    stale = client.get(f"/api/rooms/{room['id']}/positions", headers=headers).json()
    assert stale["positions"] == []

    # Reporting again brings them back.
    client.post(f"/api/rooms/{room['id']}/position", json={"x": 3, "z": 3}, headers=headers)
    back = client.get(f"/api/rooms/{room['id']}/positions", headers=headers).json()
    assert [item["x"] for item in back["positions"]] == [3.0]


def test_leaving_the_room_clears_the_position(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers)

    client.post(f"/api/rooms/{room['id']}/position", json={"x": 1, "z": 1}, headers=headers)
    left = client.delete(f"/api/rooms/{room['id']}/position", headers=headers)
    assert left.status_code == 204, left.text
    assert (
        client.get(f"/api/rooms/{room['id']}/positions", headers=headers).json()["positions"] == []
    )


def test_unknown_room_is_404(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    missing = uuid.uuid4()

    assert (
        client.post(
            f"/api/rooms/{missing}/position", json={"x": 0, "z": 0}, headers=headers
        ).status_code
        == 404
    )
    assert client.get(f"/api/rooms/{missing}/positions", headers=headers).status_code == 404
    assert client.delete(f"/api/rooms/{missing}/position", headers=headers).status_code == 404


def test_meeting_room_positions_are_members_only(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)

    created = client.post(
        "/api/admin/rooms", json={"name": "Board room", "kind": "meeting"}, headers=admin
    )
    assert created.status_code == 201, created.text
    room_id = created.json()["id"]

    assert (
        client.post(
            f"/api/rooms/{room_id}/position", json={"x": 0, "z": 0}, headers=headers
        ).status_code
        == 404
    )
    assert client.get(f"/api/rooms/{room_id}/positions", headers=headers).status_code == 404


def test_positions_need_a_token(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    room = _room(client, auth(token))
    assert client.get(f"/api/rooms/{room['id']}/positions").status_code == 401
    assert (
        client.post(f"/api/rooms/{room['id']}/position", json={"x": 0, "z": 0}).status_code == 401
    )


def test_bad_coordinates_are_rejected(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers)
    url = f"/api/rooms/{room['id']}/position"

    assert client.post(url, json={"x": 1e12, "z": 0}, headers=headers).status_code == 422
    assert client.post(url, json={"x": "left", "z": 0}, headers=headers).status_code == 422
    assert client.post(url, json={"x": 0, "z": 0, "y": 3}, headers=headers).status_code == 422
    assert client.post(url, json={"z": 0}, headers=headers).status_code == 422
    # httpx refuses to encode NaN, so post the raw JSON a broken client could send.
    raw = client.post(
        url,
        content='{"x": NaN, "z": 0}',
        headers={**headers, "content-type": "application/json"},
    )
    assert raw.status_code == 422, raw.text

    # heading is optional and defaults to 0
    ok = client.post(url, json={"x": 0, "z": 0}, headers=headers)
    assert ok.status_code == 200, ok.text
    assert ok.json()["heading"] == 0.0
