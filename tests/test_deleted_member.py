"""A deleted member must not leave content behind.

Accounts are soft-deleted, so their rows survive in messages, posts and
standups. Reads join the member row, and these tests pin the join to live
members only: what a deleted account wrote stops being served.
"""

from __future__ import annotations

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _admin(client) -> dict:
    return auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))


def _room(client, headers: dict) -> dict:
    return client.get("/api/rooms", headers=headers).json()["rooms"][0]


def test_a_deleted_members_messages_are_not_served(client):
    admin = _admin(client)
    member, token = new_active_member(client, admin)
    room = _room(client, auth(token))

    sent = client.post(
        f"/api/rooms/{room['id']}/messages",
        json={"body": "ghost knock marker"},
        headers=auth(token),
    )
    assert sent.status_code == 201, sent.text

    assert client.delete(f"/api/admin/members/{member['id']}", headers=admin).status_code == 204

    history = client.get(f"/api/rooms/{room['id']}/messages", headers=admin).json()
    assert all(item["author"]["id"] != member["id"] for item in history["messages"])


def test_a_deleted_members_board_posts_are_not_served(client):
    admin = _admin(client)
    member, token = new_active_member(client, admin)

    posted = client.post("/api/posts", json={"text": "hello team"}, headers=auth(token))
    assert posted.status_code == 201, posted.text

    assert client.delete(f"/api/admin/members/{member['id']}", headers=admin).status_code == 204

    feed = client.get("/api/posts", headers=admin).json()
    assert all(item["author"]["id"] != member["id"] for item in feed["posts"])


def test_a_deleted_members_standups_are_not_served(client):
    admin = _admin(client)
    member, token = new_active_member(client, admin)

    posted = client.post(
        "/api/standups",
        json={"working": "the board", "blocking": "nothing", "finished": "the roster"},
        headers=auth(token),
    )
    assert posted.status_code == 201, posted.text

    assert client.delete(f"/api/admin/members/{member['id']}", headers=admin).status_code == 204

    inbox = client.get("/api/standups", headers=admin).json()
    assert all(entry["member"]["id"] != member["id"] for entry in inbox["entries"])
