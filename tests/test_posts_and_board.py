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


def test_post_colour_round_trips_and_defaults_to_normal(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)

    colours = {}
    # Only the leader may send a colour other than green, so the coloured notes
    # are written by the leader and the member keeps to ordinary notes.
    for colour in ("IMPORTANT", "ATTENTION", "NORMAL"):
        created = client.post(
            "/api/posts", json={"text": f"Note {colour}", "color": colour}, headers=admin
        )
        assert created.status_code == 201, created.text
        assert created.json()["color"] == colour
        colours[created.json()["id"]] = colour

    default = client.post("/api/posts", json={"text": "No colour sent"}, headers=headers)
    assert default.status_code == 201
    assert default.json()["color"] == "NORMAL"

    feed = client.get("/api/posts", headers=headers).json()["posts"]
    by_id = {item["id"]: item["color"] for item in feed}
    for post_id, colour in colours.items():
        assert by_id[post_id] == colour
    assert by_id[default.json()["id"]] == "NORMAL"

    # A colour outside the three states is rejected, not silently coerced.
    bad = client.post("/api/posts", json={"text": "Purple", "color": "PURPLE"}, headers=headers)
    assert bad.status_code == 422


def test_existing_posts_without_a_colour_read_as_normal(client):
    """Rows written before the colour column existed must not break the feed."""
    import psycopg2

    from .conftest import TEST_DATABASE_URL

    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    post = client.post("/api/posts", json={"text": "Legacy row"}, headers=auth(token)).json()

    conn = psycopg2.connect(TEST_DATABASE_URL)
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute("UPDATE posts SET color = DEFAULT WHERE id = %s", (post["id"],))
    finally:
        conn.close()

    feed = client.get("/api/posts", headers=auth(token)).json()["posts"]
    assert next(item for item in feed if item["id"] == post["id"])["color"] == "NORMAL"


def test_colour_aliases_are_accepted_and_stored_canonically(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    headers = auth(token)

    for sent, canonical in (
        ("red", "IMPORTANT"),
        ("Yellow", "ATTENTION"),
        ("GREEN", "NORMAL"),
        ("important", "IMPORTANT"),
    ):
        created = client.post(
            "/api/posts", json={"text": f"Alias {sent}", "color": sent}, headers=admin
        )
        assert created.status_code == 201, created.text
        assert created.json()["color"] == canonical

    feed = client.get("/api/posts", headers=headers).json()["posts"]
    assert {p["color"] for p in feed} <= {"IMPORTANT", "ATTENTION", "NORMAL"}
    assert (
        client.post(
            "/api/posts", json={"text": "Purple", "color": "purple"}, headers=headers
        ).status_code
        == 422
    )


def test_only_the_leader_writes_an_important_or_urgent_note(client):
    """The colour is the message: yellow and red tell the whole team something
    matters, so a member writes green and the leader writes all three."""
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)

    for colour in ("ATTENTION", "IMPORTANT"):
        refused = client.post(
            "/api/posts", json={"text": "not mine to send", "color": colour}, headers=auth(token)
        )
        assert refused.status_code == 403
        assert refused.json()["detail"] == (
            "Only the team leader can post an important or urgent note"
        )

    ordinary = client.post(
        "/api/posts", json={"text": "an ordinary note", "color": "NORMAL"}, headers=auth(token)
    )
    assert ordinary.status_code == 201
    assert ordinary.json()["color"] == "NORMAL"

    for colour in ("NORMAL", "ATTENTION", "IMPORTANT"):
        made = client.post(
            "/api/posts", json={"text": "a leader note", "color": colour}, headers=admin
        )
        assert made.status_code == 201
        assert made.json()["color"] == colour
