"""GET /api/meta is what the front end reads instead of hard-coding team rules."""

from __future__ import annotations

from app.constants import DEPARTMENT


def test_meta_publishes_the_fixed_department(client):
    response = client.get("/api/meta")
    assert response.status_code == 200

    body = response.json()
    assert body["department"] == "Cybersecurity"
    assert body["department"] == DEPARTMENT
    assert "departments" not in body


def test_meta_publishes_the_rest_of_the_front_end_contract(client):
    body = client.get("/api/meta").json()
    assert body["emojis"] == ["🔥", "👏", "😂", "🎯", "👍"]
    assert body["message_kinds"] == ["text", "voice"]
    assert body["max_post_length"] == 2000
    assert body["task_statuses"]
    assert body["meeting_kinds"]
    assert body["room_kinds"]
