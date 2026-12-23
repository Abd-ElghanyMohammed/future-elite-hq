from __future__ import annotations

import datetime as dt
import uuid

from .. import db
from ..errors import ForbiddenError, NotFoundError, ValidationError
from ..models import Meeting, MeetingKind, MeetingStatus, Member
from ..repositories import meetings as meetings_repo
from ..repositories import members as members_repo
from ..repositories import tasks as tasks_repo
from ..schemas import MeetingCreateIn
from .sweep import sweep_throttled


def list_meetings(viewer: Member, limit: int = 200) -> list[Meeting]:
    sweep_throttled()
    with db.session() as cur:
        if viewer.is_admin:
            return meetings_repo.list_meetings(cur, limit=limit)
        return meetings_repo.list_meetings(cur, member_id=viewer.id, limit=limit)


def create_meeting(actor: Member, payload: MeetingCreateIn) -> Meeting:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    with db.session() as cur:
        with_member_id = payload.with_member_id
        if payload.kind is MeetingKind.ONE_TO_ONE:
            if with_member_id is None and payload.task_id is not None:
                task = tasks_repo.get_task(cur, payload.task_id)
                if task is None:
                    raise ValidationError("Task not found")
                with_member_id = task.assignee_id
            if with_member_id is None:
                raise ValidationError("A one_to_one meeting needs with_member_id")
        else:
            with_member_id = None

        if with_member_id is not None and members_repo.find_by_id(cur, with_member_id) is None:
            raise ValidationError("Meeting member is not an active member")
        if payload.task_id is not None and tasks_repo.get_task(cur, payload.task_id) is None:
            raise ValidationError("Task not found")

        meeting_id = meetings_repo.create(
            cur,
            kind=payload.kind,
            with_member_id=with_member_id,
            created_by=actor.id,
            task_id=payload.task_id,
            scheduled_at=payload.scheduled_at,
            notes=payload.notes,
        )
        meeting = meetings_repo.get_meeting(cur, meeting_id)
    if meeting is None:  # pragma: no cover - the row was just written
        raise NotFoundError("Meeting not found")
    return meeting


def update_meeting(actor: Member, meeting_id: uuid.UUID, payload) -> Meeting:
    """The leader moves or cancels a meeting. A member cannot change a meeting."""
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    scheduled = payload.scheduled_at
    if scheduled is not None and scheduled.tzinfo is None:
        scheduled = scheduled.replace(tzinfo=dt.timezone.utc)
    status = payload.status
    if scheduled is None and status is None:
        raise ValidationError("Nothing to change")

    with db.session() as cur:
        if meetings_repo.get_meeting(cur, meeting_id) is None:
            raise NotFoundError("Meeting not found")
        meetings_repo.update(cur, meeting_id, scheduled_at=scheduled, status=status)
        meeting = meetings_repo.get_meeting(cur, meeting_id)
    if meeting is None:  # pragma: no cover
        raise NotFoundError("Meeting not found")
    return meeting
