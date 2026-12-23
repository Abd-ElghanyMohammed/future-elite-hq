from __future__ import annotations

import time
import uuid

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _room(client, headers, name="Team Lounge") -> dict:
    rooms = client.get("/api/rooms", headers=headers).json()["rooms"]
    return next(room for room in rooms if room["name"] == name)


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

    # A second report overwrites the entry instead of adding one.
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


def test_a_member_who_stops_reporting_drops_out(client, monkeypatch):
    from app.positions import board

    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers)

    client.post(f"/api/rooms/{room['id']}/position", json={"x": 2, "z": 2}, headers=headers)
    first = client.get(f"/api/rooms/{room['id']}/positions", headers=headers).json()
    assert len(first["positions"]) == 1

    # Age the entry past the TTL instead of waiting for it.
    later = time.monotonic() + first["stale_after_seconds"] + 1
    monkeypatch.setattr(board, "_clock", lambda: later)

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
    after = client.get(f"/api/rooms/{room['id']}/positions", headers=headers).json()
    assert after["positions"] == []


def test_unknown_room_is_404(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    missing = uuid.uuid4()

    post = client.post(f"/api/rooms/{missing}/position", json={"x": 0, "z": 0}, headers=headers)
    assert post.status_code == 404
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

    post = client.post(f"/api/rooms/{room_id}/position", json={"x": 0, "z": 0}, headers=headers)
    assert post.status_code == 404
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


def test_room_access_is_checked_once_per_minute(client, monkeypatch):
    """A poll every 1.5s must not become a query every 1.5s."""
    from app.repositories import rooms as rooms_repo

    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers, "Shared Files")

    calls = []
    real = rooms_repo.can_access

    def counting(*args, **kwargs):
        calls.append(1)
        return real(*args, **kwargs)

    monkeypatch.setattr("app.services.room_positions.rooms_repo.can_access", counting)

    for _ in range(4):
        client.get(f"/api/rooms/{room['id']}/positions", headers=headers)
    assert len(calls) == 1
