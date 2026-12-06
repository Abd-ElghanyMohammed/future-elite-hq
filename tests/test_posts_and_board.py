from __future__ import annotations

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def test_post_create_and_feed(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    author, author_token = new_active_member(client, admin)

    created = client.post(
        "/api/posts", json={"text": "First post on the new board"}, headers=auth(author_token)
    )
    assert created.status_code == 201
    post = created.json()
    assert post["author"]["id"] == author["id"]
    assert post["reactions"] == []
    assert post["reaction_total"] == 0

    feed = client.get("/api/posts", headers=auth(author_token)).json()
    assert [item["id"] for item in feed["posts"]] == [post["id"]]
    assert feed["next_cursor"] is None


def test_post_length_is_validated(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)

    assert client.post("/api/posts", json={"text": ""}, headers=auth(token)).status_code == 422
    assert (
        client.post("/api/posts", json={"text": "x" * 2001}, headers=auth(token)).status_code == 422
    )


def test_reactions_toggle_and_are_idempotent(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    author, author_token = new_active_member(client, admin)
    reader, reader_token = new_active_member(client, admin)

    post = client.post("/api/posts", json={"text": "Ship it"}, headers=auth(author_token)).json()

    first = client.put(f"/api/posts/{post['id']}/reactions/🔥", headers=auth(reader_token))
    assert first.status_code == 200
    again = client.put(f"/api/posts/{post['id']}/reactions/🔥", headers=auth(reader_token))
    assert again.status_code == 200

    reactions = again.json()["reactions"]
    assert len(reactions) == 1
    assert reactions[0]["emoji"] == "🔥"
    assert reactions[0]["count"] == 1
    assert reactions[0]["by_me"] is True
    assert reactions[0]["member_ids"] == [reader["id"]]

    assert (
        client.put(f"/api/posts/{post['id']}/reactions/😀", headers=auth(reader_token)).status_code
        == 422
    )

    removed = client.delete(f"/api/posts/{post['id']}/reactions/🔥", headers=auth(reader_token))
    assert removed.status_code == 200
    assert removed.json()["reactions"] == []


def test_only_the_author_or_admin_can_delete_a_post(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    author, author_token = new_active_member(client, admin)
    other, other_token = new_active_member(client, admin)

    post = client.post("/api/posts", json={"text": "Temporary"}, headers=auth(author_token)).json()
    assert client.delete(f"/api/posts/{post['id']}", headers=auth(other_token)).status_code == 403
    assert client.delete(f"/api/posts/{post['id']}", headers=auth(author_token)).status_code == 204
    assert client.get("/api/posts", headers=admin).json()["posts"] == []


def test_board_unread_counts_track_seen_state(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    author, author_token = new_active_member(client, admin)
    reader, reader_token = new_active_member(client, admin)

    client.post("/api/posts", json={"text": "One"}, headers=auth(author_token))
    client.post("/api/posts", json={"text": "Two"}, headers=auth(author_token))

    reader_headers = auth(reader_token)
    summary = client.get("/api/board/summary", headers=reader_headers).json()
    assert summary["unseen_posts"] == 2
    assert summary["total_posts"] == 2
    assert summary["last_seen_at"] is None
    assert summary["away_notice"] is None

    marked = client.post("/api/board/seen", headers=reader_headers)
    assert marked.status_code == 200
    assert marked.json()["marked"] == 2
    assert marked.json()["unseen_posts"] == 0
    assert client.get("/api/board/summary", headers=reader_headers).json()["unseen_posts"] == 0

    newest = client.post("/api/posts", json={"text": "Three"}, headers=auth(author_token)).json()
    assert client.get("/api/board/summary", headers=reader_headers).json()["unseen_posts"] == 1

    one = client.post("/api/board/seen", json={"post_id": newest["id"]}, headers=reader_headers)
    assert one.json()["unseen_posts"] == 0

    # your own posts never count as unread for you
    assert client.get("/api/board/summary", headers=auth(author_token)).json()["unseen_posts"] == 0


def test_feed_pagination(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)

    for index in range(5):
        assert (
            client.post("/api/posts", json={"text": f"post {index}"}, headers=headers).status_code
            == 201
        )

    first_page = client.get("/api/posts?limit=2", headers=headers).json()
    assert len(first_page["posts"]) == 2
    assert first_page["next_cursor"]

    second_page = client.get(
        f"/api/posts?limit=2&before={first_page['next_cursor']}", headers=headers
    ).json()
    first_ids = {item["id"] for item in first_page["posts"]}
    assert first_ids.isdisjoint({item["id"] for item in second_page["posts"]})
