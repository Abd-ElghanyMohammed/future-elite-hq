from __future__ import annotations

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _create_task(client, admin_headers, assignee_id, **overrides):
    payload = {
        "title": "Prepare the sprint board",
        "description": "Add every open item.",
        "assignee_id": assignee_id,
    }
    payload.update(overrides)
    response = client.post("/api/admin/tasks", json=payload, headers=admin_headers)
    assert response.status_code == 201, response.text
    return response.json()


def test_a_task_is_visible_only_to_its_assignee_and_the_admin(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    other, other_token = new_active_member(client, admin)

    task = _create_task(client, admin, assignee["id"])

    mine = client.get("/api/tasks", headers=auth(assignee_token)).json()["tasks"]
    assert [item["id"] for item in mine] == [task["id"]]

    theirs = client.get("/api/tasks", headers=auth(other_token)).json()["tasks"]
    assert theirs == []

    everyone = client.get("/api/tasks", headers=admin).json()["tasks"]
    assert [item["id"] for item in everyone] == [task["id"]]

    forced = client.get(
        f"/api/tasks?assignee_id={assignee['id']}", headers=auth(other_token)
    ).json()["tasks"]
    assert forced == []


def test_other_members_cannot_read_or_submit_someone_elses_task(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, _ = new_active_member(client, admin)
    other, other_token = new_active_member(client, admin)
    task = _create_task(client, admin, assignee["id"])

    headers = auth(other_token)
    assert client.get(f"/api/tasks/{task['id']}/submissions", headers=headers).status_code == 404
    assert (
        client.post(
            f"/api/tasks/{task['id']}/submissions", data={"text": "sneaky"}, headers=headers
        ).status_code
        == 404
    )


def test_assignee_submits_and_status_becomes_submitted(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task = _create_task(client, admin, assignee["id"])

    submitted = client.post(
        f"/api/tasks/{task['id']}/submissions",
        data={"text": "Done, link in the doc."},
        files={"file": ("notes.txt", b"the actual work", "text/plain")},
        headers=auth(assignee_token),
    )
    assert submitted.status_code == 201, submitted.text
    body = submitted.json()
    assert body["text"] == "Done, link in the doc."
    assert body["file_name"] == "notes.txt"
    assert body["file_url"].startswith("/api/files/submissions/")

    task_after = client.get("/api/tasks", headers=auth(assignee_token)).json()["tasks"][0]
    assert task_after["status"] == "submitted"
    assert task_after["submission_count"] == 1

    listing = client.get(
        f"/api/tasks/{task['id']}/submissions", headers=auth(assignee_token)
    ).json()
    assert len(listing["submissions"]) == 1

    admin_view = client.get(f"/api/tasks/{task['id']}/submissions", headers=admin)
    assert admin_view.status_code == 200
    download = client.get(body["file_url"], headers=admin)
    assert download.status_code == 200
    assert download.content == b"the actual work"


def test_submission_requires_a_note_or_a_file(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task = _create_task(client, admin, assignee["id"])

    response = client.post(
        f"/api/tasks/{task['id']}/submissions", data={}, headers=auth(assignee_token)
    )
    assert response.status_code == 422


def test_admin_can_filter_tasks_by_status_and_assignee(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    first, first_token = new_active_member(client, admin)
    second, _ = new_active_member(client, admin)

    task_one = _create_task(client, admin, first["id"], title="One")
    _create_task(client, admin, second["id"], title="Two")

    by_assignee = client.get(f"/api/tasks?assignee_id={first['id']}", headers=admin).json()["tasks"]
    assert [item["id"] for item in by_assignee] == [task_one["id"]]

    submitted = client.post(
        f"/api/tasks/{task_one['id']}/submissions",
        data={"text": "done"},
        headers=auth(first_token),
    )
    assert submitted.status_code == 201

    by_status = client.get("/api/tasks?status=submitted", headers=admin).json()["tasks"]
    assert [item["id"] for item in by_status] == [task_one["id"]]
