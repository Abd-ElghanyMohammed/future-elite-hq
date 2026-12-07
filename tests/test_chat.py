from __future__ import annotations

import uuid

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _room(client, headers, name="Team Lounge") -> dict:
    rooms = client.get("/api/rooms", headers=headers).json()["rooms"]
    return next(room for room in rooms if room["name"] == name)


def test_default_rooms_exist(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    rooms = client.get("/api/rooms", headers=admin).json()["rooms"]
    names = {room["name"]: room["kind"] for room in rooms}
    assert names["Team Lounge"] == "chat"
    assert names["Shared Files"] == "upload"


def test_send_and_read_messages_with_unread_counts(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    sender, sender_token = new_active_member(client, admin)
    reader, reader_token = new_active_member(client, admin)

    room = _room(client, admin)
    sent = client.post(
        f"/api/rooms/{room['id']}/messages",
        json={"body": "standup in 5"},
        headers=auth(sender_token),
    )
    assert sent.status_code == 201, sent.text
    message = sent.json()
    assert message["seq"] > 0
    assert message["author"]["id"] == sender["id"]
    assert message["kind"] == "text"

    history = client.get(f"/api/rooms/{room['id']}/messages", headers=auth(reader_token)).json()
    assert [item["id"] for item in history["messages"]] == [message["id"]]

    reader_room = _room(client, auth(reader_token))
    assert reader_room["unread_count"] == 1
    assert reader_room["last_message_preview"] == "standup in 5"

    read = client.post(
        f"/api/rooms/{room['id']}/read", json={"seq": message["seq"]}, headers=auth(reader_token)
    )
    assert read.status_code == 200
    assert read.json()["last_read_seq"] == message["seq"]
    assert _room(client, auth(reader_token))["unread_count"] == 0


def test_message_order_and_pagination(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers)

    ids = []
    for index in range(5):
        response = client.post(
            f"/api/rooms/{room['id']}/messages", json={"body": f"msg {index}"}, headers=headers
        )
        assert response.status_code == 201
        ids.append(response.json()["id"])

    page = client.get(f"/api/rooms/{room['id']}/messages?limit=3", headers=headers).json()
    assert [item["id"] for item in page["messages"]] == ids[-3:]
    assert page["next_cursor"] == page["messages"][0]["seq"]

    older = client.get(
        f"/api/rooms/{room['id']}/messages?limit=3&before={page['next_cursor']}", headers=headers
    ).json()
    assert [item["id"] for item in older["messages"]] == ids[:2]
    assert older["next_cursor"] is None


def test_client_message_id_makes_sending_idempotent(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers)
    client_id = str(uuid.uuid4())

    first = client.post(
        f"/api/rooms/{room['id']}/messages",
        json={"body": "retry me", "client_message_id": client_id},
        headers=headers,
    )
    second = client.post(
        f"/api/rooms/{room['id']}/messages",
        json={"body": "retry me", "client_message_id": client_id},
        headers=headers,
    )
    assert first.status_code == 201 and second.status_code == 201
    assert first.json()["id"] == second.json()["id"]

    history = client.get(f"/api/rooms/{room['id']}/messages", headers=headers).json()
    assert len(history["messages"]) == 1


def test_voice_note_upload(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)
    room = _room(client, headers)

    response = client.post(
        f"/api/rooms/{room['id']}/messages/voice",
        files={"file": ("note.webm", b"\x1aE\xdf\xa3fake-webm-bytes", "audio/webm")},
        data={"duration_ms": "4200"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    message = response.json()
    assert message["kind"] == "voice"
    assert message["duration_ms"] == 4200
    assert message["file_url"].startswith("/api/files/voice/")
    assert message["mime_type"] == "audio/webm"

    download = client.get(message["file_url"], headers=headers)
    assert download.status_code == 200
    assert download.content == b"\x1aE\xdf\xa3fake-webm-bytes"

    rejected = client.post(
        f"/api/rooms/{room['id']}/messages/voice",
        files={"file": ("note.txt", b"not audio", "text/plain")},
        headers=headers,
    )
    assert rejected.status_code == 400


def test_delete_message_permissions(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    author, author_token = new_active_member(client, admin)
    other, other_token = new_active_member(client, admin)
    room = _room(client, admin)

    message = client.post(
        f"/api/rooms/{room['id']}/messages", json={"body": "oops"}, headers=auth(author_token)
    ).json()

    assert (
        client.delete(
            f"/api/rooms/{room['id']}/messages/{message['id']}", headers=auth(other_token)
        ).status_code
        == 403
    )
    deleted = client.delete(
        f"/api/rooms/{room['id']}/messages/{message['id']}", headers=auth(author_token)
    )
    assert deleted.status_code == 200
    assert deleted.json()["deleted_at"] is not None

    history = client.get(f"/api/rooms/{room['id']}/messages", headers=auth(other_token)).json()
    assert history["messages"] == []


def test_websocket_pushes_new_messages(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, sender_token = new_active_member(client, admin)
    _, listener_token = new_active_member(client, admin)
    room = _room(client, admin)

    with client.websocket_connect(f"/ws/rooms/{room['id']}?token={listener_token}") as websocket:
        hello = websocket.receive_json()
        assert hello["type"] == "hello"
        assert hello["room_id"] == room["id"]
        assert websocket.receive_json()["type"] == "snapshot"

        sent = client.post(
            f"/api/rooms/{room['id']}/messages",
            json={"body": "live message"},
            headers=auth(sender_token),
        )
        assert sent.status_code == 201

        event = websocket.receive_json()
        assert event["type"] == "message"
        assert event["message"]["id"] == sent.json()["id"]
        assert event["message"]["body"] == "live message"

        websocket.send_json({"type": "ping"})
        assert websocket.receive_json()["type"] == "pong"


def test_websocket_rejects_a_bad_token(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    room = _room(client, admin)
    with client.websocket_connect(f"/ws/rooms/{room['id']}?token=nonsense") as websocket:
        error = websocket.receive_json()
        assert error["type"] == "error"
        assert error["code"] == "unauthorized"
