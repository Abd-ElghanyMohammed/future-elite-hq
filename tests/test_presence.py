from __future__ import annotations

import time

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _room(client, headers, name="Team Lounge") -> dict:
    rooms = client.get("/api/rooms", headers=headers).json()["rooms"]
    return next(room for room in rooms if room["name"] == name)


def _open(client, room_id, token):
    return client.websocket_connect(f"/ws/rooms/{room_id}?token={token}")


def test_socket_sends_snapshot_then_delta_then_gone(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    walker, walker_token = new_active_member(client, admin)
    watcher, watcher_token = new_active_member(client, admin)
    room = _room(client, auth(walker_token))

    with _open(client, room["id"], watcher_token) as watching:
        assert watching.receive_json()["type"] == "hello"
        snapshot = watching.receive_json()
        assert snapshot["type"] == "snapshot"
        assert snapshot["stale_after_seconds"] > 0
        assert snapshot["members"] == []

        with _open(client, room["id"], walker_token) as walking:
            assert walking.receive_json()["type"] == "hello"
            assert walking.receive_json()["members"] == []
            walking.send_json({"type": "pos", "x": 1.5, "y": -2.5, "heading": 90})

            delta = watching.receive_json()
            assert delta["type"] == "delta"
            [row] = delta["members"]
            assert row["member_id"] == walker["id"]
            assert row["name"] == walker["display_name"]
            assert (row["x"], row["y"], row["heading"]) == (1.5, -2.5, 90.0)
            assert row["ts"]

        gone = watching.receive_json()
        assert gone == {"type": "gone", "member_ids": [walker["id"]]}


def test_a_new_socket_gets_a_snapshot_of_who_is_already_there(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    first, first_token = new_active_member(client, admin)
    second, second_token = new_active_member(client, admin)
    room = _room(client, auth(first_token))

    with _open(client, room["id"], first_token) as one:
        assert one.receive_json()["type"] == "hello"
        assert one.receive_json()["members"] == []
        one.send_json({"type": "pos", "x": 3, "y": 4, "heading": 0})
        time.sleep(0.25)

        with _open(client, room["id"], second_token) as two:
            assert two.receive_json()["type"] == "hello"
            snapshot = two.receive_json()
            assert snapshot["type"] == "snapshot"
            [row] = snapshot["members"]
            assert row["member_id"] == first["id"]
            assert (row["x"], row["y"]) == (3.0, 4.0)


def test_frames_faster_than_the_window_are_dropped_and_the_rest_coalesce(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    walker, walker_token = new_active_member(client, admin)
    watcher, watcher_token = new_active_member(client, admin)
    room = _room(client, auth(walker_token))

    with _open(client, room["id"], watcher_token) as watching:
        watching.receive_json()
        watching.receive_json()
        with _open(client, room["id"], walker_token) as walking:
            walking.receive_json()
            walking.receive_json()
            walking.send_json({"type": "pos", "x": 1, "y": 1, "heading": 0})
            walking.send_json({"type": "pos", "x": 2, "y": 2, "heading": 0})
            first = watching.receive_json()
            assert first["type"] == "delta"
            assert (first["members"][0]["x"], first["members"][0]["y"]) == (1.0, 1.0)

            time.sleep(0.2)
            walking.send_json({"type": "pos", "x": 2, "y": 2, "heading": 45})
            second = watching.receive_json()
            assert second["type"] == "delta"
            assert (second["members"][0]["x"], second["members"][0]["heading"]) == (2.0, 45.0)


def test_an_idle_member_with_an_open_socket_is_not_dropped_for_age(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    idle, idle_token = new_active_member(client, admin)
    watcher, watcher_token = new_active_member(client, admin)
    room = _room(client, auth(watcher_token))

    with _open(client, room["id"], idle_token) as sitting:
        sitting.receive_json()
        sitting.receive_json()
        sitting.send_json({"type": "pos", "x": 5, "y": 6, "heading": 0})
        time.sleep(0.25)

        # The HTTP fallback read uses the 15 s TTL, but a socket-present member is kept.
        seen = client.get(f"/api/rooms/{room['id']}/positions", headers=auth(watcher_token))
        assert seen.status_code == 200
        rows = seen.json()["positions"]
        assert [row["member"]["id"] for row in rows] == [idle["id"]]
