from __future__ import annotations

import uuid

from fastapi import UploadFile

from .. import db, storage
from ..config import get_settings
from ..errors import ForbiddenError, NotFoundError, UploadError, ValidationError
from ..models import Member, Submission, Task, TaskStatus
from ..repositories import members as members_repo
from ..repositories import submissions as submissions_repo
from ..repositories import tasks as tasks_repo
from ..schemas import TaskCreateIn, TaskUpdateIn
from .sweep import reset_throttle, sweep_throttled


def list_tasks(
    viewer: Member,
    *,
    status: TaskStatus | None,
    assignee_id: uuid.UUID | None,
    limit: int,
) -> list[Task]:
    sweep_throttled()
    with db.session() as cur:
        if viewer.is_admin:
            return tasks_repo.list_tasks(cur, assignee_id=assignee_id, status=status, limit=limit)
        # Members only ever see their own tasks, whatever they ask for.
        return tasks_repo.list_tasks(cur, assignee_id=viewer.id, status=status, limit=limit)


def list_tasks_for_admin(
    actor: Member,
    *,
    status: TaskStatus | None,
    assignee_id: uuid.UUID | None,
    limit: int,
    include_deleted: bool,
) -> list[Task]:
    """The admin list. include_deleted adds the deleted rows, marked with deleted_at,
    so an admin can see what was removed and restore it."""
    if not actor.is_admin:
        raise ForbiddenError("Admin only")
    with db.session() as cur:
        return tasks_repo.list_tasks(
            cur,
            assignee_id=assignee_id,
            status=status,
            limit=limit,
            include_deleted=include_deleted,
        )


def get_visible_task(viewer: Member, task_id: uuid.UUID) -> Task:
    with db.session() as cur:
        task = tasks_repo.get_task(cur, task_id)
    if task is None or (not viewer.is_admin and task.assignee_id != viewer.id):
        # Same answer whether the task is missing or someone else's.
        raise NotFoundError("Task not found")
    return task


def create_task(actor: Member, payload: TaskCreateIn) -> Task:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    with db.session() as cur:
        if members_repo.find_by_id(cur, payload.assignee_id) is None:
            raise ValidationError("Assignee is not an active member")
        task_id = tasks_repo.create(
            cur,
            title=payload.title,
            description=payload.description,
            assignee_id=payload.assignee_id,
            created_by=actor.id,
            due_at=payload.due_at,
        )
        task = tasks_repo.get_task(cur, task_id)
    if task is None:  # pragma: no cover - the row was just written
        raise NotFoundError("Task not found")
    # A task can be created already past its deadline; sweep it on the next read.
    reset_throttle()
    return task


def update_task(actor: Member, task_id: uuid.UUID, payload: TaskUpdateIn) -> Task:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    fields = payload.model_dump(exclude_unset=True)
    if not fields:
        raise ValidationError("No fields to update")
    if "status" in fields and fields["status"] is not None:
        fields["status"] = TaskStatus(fields["status"]).value

    with db.session() as cur:
        task = tasks_repo.get_task(cur, task_id)
        if task is None:
            raise NotFoundError("Task not found")
        new_assignee = fields.get("assignee_id")
        if new_assignee is not None and members_repo.find_by_id(cur, new_assignee) is None:
            raise ValidationError("Assignee is not an active member")
        tasks_repo.update(cur, task_id, fields)
        updated = tasks_repo.get_task(cur, task_id)
    if updated is None:  # pragma: no cover
        raise NotFoundError("Task not found")
    return updated


def delete_task(actor: Member, task_id: uuid.UUID) -> None:
    """Hide a task. Admins only, like creating and editing one.

    Nothing is removed: the row, its submissions and their stored files all stay,
    so the task can be restored later.
    """
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    with db.session() as cur:
        if tasks_repo.get_task(cur, task_id) is None:
            raise NotFoundError("Task not found")
        tasks_repo.soft_delete(cur, task_id)


def restore_task(actor: Member, task_id: uuid.UUID) -> Task:
    """Bring a deleted task back into every list. Admins only."""
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    with db.session() as cur:
        if tasks_repo.get_task(cur, task_id, include_deleted=True) is None:
            raise NotFoundError("Task not found")
        tasks_repo.restore(cur, task_id)
        reset_throttle()
        restored = tasks_repo.get_task(cur, task_id)
    if restored is None:  # pragma: no cover - the row is only unmarked
        raise NotFoundError("Task not found")
    return restored


def create_submission(
    viewer: Member,
    task_id: uuid.UUID,
    *,
    text: str | None,
    upload: UploadFile | None,
) -> Submission:
    settings = get_settings()
    note = text.strip() if text and text.strip() else None

    with db.session() as cur:
        task = tasks_repo.get_task(cur, task_id)
        if task is None or (not viewer.is_admin and task.assignee_id != viewer.id):
            raise NotFoundError("Task not found")
        if task.assignee_id != viewer.id:
            raise ForbiddenError("Only the assignee can submit this task")
        if note is None and upload is None:
            raise ValidationError("Attach a file or add a note")

        stored = None
        if upload is not None:
            try:
                stored = storage.get_storage().save(
                    upload,
                    subdir="submissions",
                    allowed_types=storage.SUBMISSION_TYPES,
                    max_bytes=settings.max_submission_bytes,
                )
            except storage.StorageError as exc:
                raise UploadError(str(exc)) from exc

        try:
            submission = submissions_repo.create(
                cur,
                task_id=task_id,
                member_id=viewer.id,
                text=note,
                file_path=stored.key if stored else None,
                file_name=stored.file_name if stored else None,
                file_size=stored.file_size if stored else None,
                mime_type=stored.mime_type if stored else None,
            )
            tasks_repo.update(cur, task_id, {"status": TaskStatus.SUBMITTED.value})
        except Exception:
            if stored is not None:
                storage.get_storage().delete(stored.key)
            raise
    return submission


def list_submissions(viewer: Member, task_id: uuid.UUID) -> tuple[Task, list[Submission]]:
    task = get_visible_task(viewer, task_id)
    with db.session() as cur:
        return task, submissions_repo.list_for_task(cur, task_id)
