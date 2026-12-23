from __future__ import annotations

import datetime as dt

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _past(hours: int = 2) -> str:
    return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=hours)).isoformat()


def _create_task(client, admin_headers, assignee_id, due_at, title="Overdue deliverable"):
    response = client.post(
        "/api/admin/tasks",
        json={"title": title, "assignee_id": assignee_id, "due_at": due_at},
        headers=admin_headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_overdue_task_is_missed_and_creates_one_meeting(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task = _create_task(client, admin, assignee["id"], _past())

    tasks = client.get("/api/tasks", headers=admin).json()["tasks"]
    assert tasks[0]["status"] == "missed"

    meetings = client.get("/api/meetings", headers=admin).json()["meetings"]
    assert len(meetings) == 1
    meeting = meetings[0]
    assert meeting["kind"] == "one_to_one"
    assert meeting["task_id"] == task["id"]
    assert meeting["with_member"]["id"] == assignee["id"]
    assert task["title"] in meeting["notes"]
    assert "due" in meeting["notes"]

    member_meetings = client.get("/api/meetings", headers=auth(assignee_token)).json()["meetings"]
    assert [item["id"] for item in member_meetings] == [meeting["id"]]


def test_repeated_checks_do_not_duplicate_the_meeting(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, _ = new_active_member(client, admin)
    _create_task(client, admin, assignee["id"], _past())

    for _ in range(3):
        client.get("/api/tasks", headers=admin)
        client.get("/api/meetings", headers=admin)

    meetings = client.get("/api/meetings", headers=admin).json()["meetings"]
    assert len(meetings) == 1


def test_submitted_task_is_not_marked_missed(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, assignee_token = new_active_member(client, admin)
    task = _create_task(client, admin, assignee["id"], _past())

    submitted = client.post(
        f"/api/tasks/{task['id']}/submissions",
        data={"text": "handed in before the sweep"},
        headers=auth(assignee_token),
    )
    assert submitted.status_code == 201

    tasks = client.get("/api/tasks", headers=admin).json()["tasks"]
    assert tasks[0]["status"] == "submitted"
    assert client.get("/api/meetings", headers=admin).json()["meetings"] == []


def test_future_task_stays_assigned(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    assignee, _ = new_active_member(client, admin)
    future = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=2)).isoformat()
    _create_task(client, admin, assignee["id"], future)

    tasks = client.get("/api/tasks", headers=admin).json()["tasks"]
    assert tasks[0]["status"] == "assigned"
    assert client.get("/api/meetings", headers=admin).json()["meetings"] == []


def test_admin_can_schedule_a_meeting(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, _ = new_active_member(client, admin)
    when = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=1)).isoformat()

    response = client.post(
        "/api/admin/meetings",
        json={"kind": "one_to_one", "with_member_id": member["id"], "scheduled_at": when},
        headers=admin,
    )
    assert response.status_code == 201, response.text
    assert response.json()["with_member"]["id"] == member["id"]

    team = client.post(
        "/api/admin/meetings",
        json={"kind": "team", "scheduled_at": when, "notes": "Weekly sync"},
        headers=admin,
    )
    assert team.status_code == 201
    assert team.json()["with_member"] is None
