from __future__ import annotations

import uuid

from fastapi import APIRouter, File, Form, Query, Response, UploadFile, status

from .. import ratelimit
from ..config import get_settings
from ..models import TaskStatus
from ..schemas import (
    SubmissionListOut,
    SubmissionOut,
    TaskCreateIn,
    TaskListOut,
    TaskOut,
    TaskUpdateIn,
)
from ..services import tasks as tasks_service
from .deps import AdminMember, ReadyMember

router = APIRouter(prefix="/api", tags=["tasks"])
admin_router = APIRouter(prefix="/api/admin/tasks", tags=["admin"])


@router.get(
    "/tasks",
    response_model=TaskListOut,
    summary="Members see only their own tasks; admins see all and can filter",
)
def list_tasks(
    member: ReadyMember,
    task_status: TaskStatus | None = Query(default=None, alias="status"),
    assignee_id: uuid.UUID | None = Query(default=None, description="Admins only"),
    limit: int = Query(default=100, ge=1, le=500),
) -> TaskListOut:
    tasks = tasks_service.list_tasks(
        member, status=task_status, assignee_id=assignee_id, limit=limit
    )
    return TaskListOut(tasks=[TaskOut.model_validate(task) for task in tasks])


@admin_router.get(
    "",
    response_model=TaskListOut,
    summary="Every task; include_deleted=1 also returns the deleted ones, for restore",
)
def list_tasks_admin(
    actor: AdminMember,
    task_status: TaskStatus | None = Query(default=None, alias="status"),
    assignee_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    include_deleted: bool = Query(
        default=False, description="Also return deleted tasks, marked with deleted_at"
    ),
) -> TaskListOut:
    tasks = tasks_service.list_tasks_for_admin(
        actor,
        status=task_status,
        assignee_id=assignee_id,
        limit=limit,
        include_deleted=include_deleted,
    )
    return TaskListOut(tasks=[TaskOut.model_validate(task) for task in tasks])


@admin_router.post(
    "", response_model=TaskOut, status_code=status.HTTP_201_CREATED, summary="Assign a task"
)
def create_task(payload: TaskCreateIn, actor: AdminMember) -> TaskOut:
    return TaskOut.model_validate(tasks_service.create_task(actor, payload))


@admin_router.patch("/{task_id}", response_model=TaskOut, summary="Edit a task")
def update_task(task_id: uuid.UUID, payload: TaskUpdateIn, actor: AdminMember) -> TaskOut:
    return TaskOut.model_validate(tasks_service.update_task(actor, task_id, payload))


@admin_router.delete(
    "/{task_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a task (soft): it leaves every list, the row and its files stay",
)
def delete_task(task_id: uuid.UUID, actor: AdminMember) -> Response:
    tasks_service.delete_task(actor, task_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@admin_router.post(
    "/{task_id}/restore",
    response_model=TaskOut,
    summary="Restore a deleted task",
)
def restore_task(task_id: uuid.UUID, actor: AdminMember) -> TaskOut:
    return TaskOut.model_validate(tasks_service.restore_task(actor, task_id))


@router.post(
    "/tasks/{task_id}/submissions",
    response_model=SubmissionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Submit your work (assignee only); multipart with optional note and file",
)
def create_submission(
    task_id: uuid.UUID,
    member: ReadyMember,
    text: str | None = Form(default=None),
    file: UploadFile | None = File(default=None),
) -> SubmissionOut:
    ratelimit.allow("upload", member.id, limit=get_settings().uploads_per_hour, window=3600)
    submission = tasks_service.create_submission(member, task_id, text=text, upload=file)
    return SubmissionOut.model_validate(submission)


@router.get(
    "/tasks/{task_id}/submissions",
    response_model=SubmissionListOut,
    summary="Submissions for a task (assignee or admin)",
)
def list_submissions(task_id: uuid.UUID, member: ReadyMember) -> SubmissionListOut:
    task, submissions = tasks_service.list_submissions(member, task_id)
    return SubmissionListOut(
        task=TaskOut.model_validate(task),
        submissions=[SubmissionOut.model_validate(s) for s in submissions],
    )
