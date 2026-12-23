"""What a member may hand in with a task.

A submission is a note, a file or a voice note, so the upload allow-list has to
take the audio a browser recorder produces as well as documents and images, and
it has to keep the same ceiling for all of them.
"""

from __future__ import annotations

import pytest

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member

AUDIO_TYPES = [
    ("audio/webm", "voice.webm"),
    ("audio/ogg", "voice.ogg"),
    ("audio/mp4", "voice.m4a"),
    ("audio/mpeg", "voice.mp3"),
    ("audio/wav", "voice.wav"),
]


def _task(client, admin, assignee_id) -> dict:
    response = client.post(
        "/api/admin/tasks",
        json={"title": "Record the briefing", "assignee_id": assignee_id},
        headers=admin,
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.parametrize("mime,filename", AUDIO_TYPES)
def test_a_voice_note_can_be_submitted(client, mime, filename):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)
    task = _task(client, admin, member["id"])

    submitted = client.post(
        f"/api/tasks/{task['id']}/submissions",
        files={"file": (filename, b"\x1aE\xdf\xa3fake-audio-bytes", mime)},
        headers=auth(token),
    )
    assert submitted.status_code == 201, submitted.text
    body = submitted.json()
    assert body["mime_type"] == mime
    assert body["file_name"] == filename
    assert body["file_size"] == len(b"\x1aE\xdf\xa3fake-audio-bytes")
    assert body["file_url"]

    listing = client.get(f"/api/tasks/{task['id']}/submissions", headers=auth(token)).json()
    assert [item["id"] for item in listing["submissions"]] == [body["id"]]
    assert listing["task"]["status"] == "submitted"


def test_an_audio_submission_is_downloadable(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)
    task = _task(client, admin, member["id"])

    submitted = client.post(
        f"/api/tasks/{task['id']}/submissions",
        files={"file": ("voice.webm", b"the-actual-voice-note", "audio/webm")},
        headers=auth(token),
    )
    assert submitted.status_code == 201, submitted.text
    download = client.get(submitted.json()["file_url"], headers=admin)
    assert download.status_code == 200
    assert download.content == b"the-actual-voice-note"


def test_a_type_outside_the_list_is_still_refused(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)
    task = _task(client, admin, member["id"])

    refused = client.post(
        f"/api/tasks/{task['id']}/submissions",
        files={"file": ("payload.exe", b"MZ\x00\x00", "application/x-msdownload")},
        headers=auth(token),
    )
    assert refused.status_code == 400, refused.text
    assert refused.json()["code"] == "upload_rejected"
    assert "unsupported file type" in refused.json()["detail"]

    # nothing was written: the task is still waiting for its first submission
    listing = client.get(f"/api/tasks/{task['id']}/submissions", headers=auth(token)).json()
    assert listing["submissions"] == []
    assert listing["task"]["status"] == "assigned"


def test_a_voice_note_over_the_ceiling_is_refused(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)
    task = _task(client, admin, member["id"])

    too_big = b"\x00" * (10 * 1024 * 1024 + 1)
    refused = client.post(
        f"/api/tasks/{task['id']}/submissions",
        files={"file": ("long-voice.webm", too_big, "audio/webm")},
        headers=auth(token),
    )
    assert refused.status_code == 400, refused.text
    assert refused.json()["code"] == "upload_rejected"

    listing = client.get(f"/api/tasks/{task['id']}/submissions", headers=auth(token)).json()
    assert listing["submissions"] == []
    assert listing["task"]["status"] == "assigned"


def test_the_documents_that_were_accepted_still_are(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)
    task = _task(client, admin, member["id"])

    for mime, name in (
        ("application/pdf", "brief.pdf"),
        ("image/png", "shot.png"),
        ("text/plain", "notes.txt"),
    ):
        submitted = client.post(
            f"/api/tasks/{task['id']}/submissions",
            files={"file": (name, b"content", mime)},
            headers=auth(token),
        )
        assert submitted.status_code == 201, (mime, submitted.text)
