"""Deleting a task hides it; nothing is thrown away, and restore brings it back."""

from __future__ import annotations

import datetime as dt

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _create_task(client, admin_headers, assignee_id, **overrides):
    payload = {
        "title": "Collect the sprint notes",
        "description": "One paragraph per person.",
        "assignee_id": assignee_id,
    }
    payload.update(overrides)
    response = client.post("/api/admin/tasks", json=payload, headers=admin_headers)
    assert response.status_code == 201, response.text
    return response.json()


def _submitted_task(client, admin, assignee, assignee_token):
    task = _create_task(client, admin, assignee["id"])
    submitted = client.post(
        f"/api/tasks/{task['id']}/submissions",
        data={"text": "Notes attached."},
        files={"file": ("notes.txt", b"the actual work", "text/plain")},
        headers=auth(assignee_token),
    )
    assert submitted.status_code == 201, submitted.text
    return task, submitted.json()


def test_deleting_a_task_hides_it_from_the_admin_and_the_assignee(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task, _ = _submitted_task(client, admin, assignee, assignee_token)

    deleted = client.delete(f"/api/admin/tasks/{task['id']}", headers=admin)
    assert deleted.status_code == 204

    assert client.get("/api/tasks", headers=admin).json()["tasks"] == []
    assert client.get("/api/tasks", headers=auth(assignee_token)).json()["tasks"] == []
    assert (
        client.get(f"/api/tasks/{task['id']}/submissions", headers=admin).status_code == 404
    )


def test_deleting_keeps_the_row_the_submission_and_the_file(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task, submission = _submitted_task(client, admin, assignee, assignee_token)

    assert client.delete(f"/api/admin/tasks/{task['id']}", headers=admin).status_code == 204

    restored = client.post(f"/api/admin/tasks/{task['id']}/restore", headers=admin)
    assert restored.status_code == 200, restored.text
    assert restored.json()["id"] == task["id"]

    listing = client.get(
        f"/api/tasks/{task['id']}/submissions", headers=auth(assignee_token)
    ).json()
    assert len(listing["submissions"]) == 1
    assert listing["submissions"][0]["id"] == submission["id"]
    assert listing["submissions"][0]["text"] == "Notes attached."

    download = client.get(submission["file_url"], headers=admin)
    assert download.status_code == 200
    assert download.content == b"the actual work"


def test_restoring_a_task_makes_it_visible_again(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task, _ = _submitted_task(client, admin, assignee, assignee_token)

    assert client.delete(f"/api/admin/tasks/{task['id']}", headers=admin).status_code == 204
    assert client.post(f"/api/admin/tasks/{task['id']}/restore", headers=admin).status_code == 200

    assert [item["id"] for item in client.get("/api/tasks", headers=admin).json()["tasks"]] == [
        task["id"]
    ]
    assert [
        item["id"] for item in client.get("/api/tasks", headers=auth(assignee_token)).json()["tasks"]
    ] == [task["id"]]


def test_only_an_admin_can_delete_or_restore(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task, _ = _submitted_task(client, admin, assignee, assignee_token)
    headers = auth(assignee_token)

    assert client.delete(f"/api/admin/tasks/{task['id']}", headers=headers).status_code == 403
    assert (
        client.post(f"/api/admin/tasks/{task['id']}/restore", headers=headers).status_code == 403
    )
    assert client.get("/api/tasks", headers=headers).json()["tasks"] != []


def test_deleting_or_restoring_an_unknown_task_is_404(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    missing = "00000000-0000-4000-8000-000000000000"

    assert client.delete(f"/api/admin/tasks/{missing}", headers=admin).status_code == 404
    assert client.post(f"/api/admin/tasks/{missing}/restore", headers=admin).status_code == 404


def test_admin_can_list_deleted_tasks_with_include_deleted(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task, _ = _submitted_task(client, admin, assignee, assignee_token)

    assert client.delete(f"/api/admin/tasks/{task['id']}", headers=admin).status_code == 204

    live = client.get("/api/admin/tasks", headers=admin).json()["tasks"]
    assert live == []

    everything = client.get("/api/admin/tasks?include_deleted=1", headers=admin).json()["tasks"]
    assert [item["id"] for item in everything] == [task["id"]]
    assert everything[0]["deleted_at"] is not None

    assert (
        client.get("/api/admin/tasks?include_deleted=1", headers=auth(assignee_token)).status_code
        == 403
    )


def test_a_deleted_overdue_task_is_not_swept_into_a_meeting(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, _ = new_active_member(client, admin)
    overdue = _create_task(
        client,
        admin,
        assignee["id"],
        due_at=(dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=2)).isoformat(),
    )

    assert client.delete(f"/api/admin/tasks/{overdue['id']}", headers=admin).status_code == 204

    # Reading the task list is what runs the missed-deadline sweep.
    assert client.get("/api/tasks", headers=admin).json()["tasks"] == []
    assert client.get("/api/meetings", headers=admin).json()["meetings"] == []

    restored = client.post(f"/api/admin/tasks/{overdue['id']}/restore", headers=admin)
    assert restored.status_code == 200
    assert restored.json()["status"] == "assigned"


def test_include_deleted_only_widens_the_list_and_never_drops_a_filter(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    first, first_token = new_active_member(client, admin)
    second, _ = new_active_member(client, admin)

    live = _create_task(client, admin, first["id"], title="Live, first assignee")
    deleted = _create_task(client, admin, first["id"], title="Deleted, first assignee")
    finished = _create_task(client, admin, second["id"], title="Deleted and done")
    assert (
        client.patch(
            f"/api/admin/tasks/{finished['id']}", json={"status": "done"}, headers=admin
        ).status_code
        == 200
    )
    for task in (deleted, finished):
        assert client.delete(f"/api/admin/tasks/{task['id']}", headers=admin).status_code == 204

    def listed(query: str) -> set[str]:
        response = client.get(f"/api/admin/tasks{query}", headers=admin)
        assert response.status_code == 200, response.text
        return {item["id"] for item in response.json()["tasks"]}

    # The flag alone widens the list to deleted rows.
    assert listed("?include_deleted=1") == {live["id"], deleted["id"], finished["id"]}
    assert listed("") == {live["id"]}

    # With an assignee, only that member's rows, deleted or not.
    assert listed(f"?include_deleted=1&assignee_id={first['id']}") == {live["id"], deleted["id"]}

    # With a status, only rows in that status, deleted or not.
    assert listed("?include_deleted=1&status=done") == {finished["id"]}
    assert listed("?include_deleted=1&status=assigned") == {live["id"], deleted["id"]}

    # Both together: the filters combine, the flag does not bypass either.
    assert listed(f"?include_deleted=1&assignee_id={second['id']}&status=assigned") == set()
    assert listed(f"?include_deleted=1&assignee_id={first['id']}&status=done") == set()
    assert listed(f"?include_deleted=1&assignee_id={second['id']}&status=done") == {finished["id"]}
