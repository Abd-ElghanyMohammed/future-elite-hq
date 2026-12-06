"""Missed-deadline sweep.

A task past its due date with no submission is marked `missed` and gets a
one_to_one meeting with the leader that carries the task and its deadline.

It runs on read (cheap, uses the partial index on open tasks) and from a
background loop every SWEEP_INTERVAL_SECONDS, so state is correct even if the
loop was down. Both paths take row locks, so concurrent runs cannot double-create
the meeting.
"""

from __future__ import annotations

import datetime as dt
import logging

from .. import db
from ..models import MeetingKind, MeetingStatus
from ..repositories import meetings as meetings_repo
from ..repositories import tasks as tasks_repo

log = logging.getLogger(__name__)


def sweep_missed_tasks() -> int:
    """Idempotent. Returns the number of tasks newly marked missed."""
    marked = 0
    with db.session() as cur:
        for task in tasks_repo.due_for_sweep(cur):
            tasks_repo.mark_missed(cur, task["id"])
            if not meetings_repo.exists_for_task(cur, task["id"]):
                due = task["due_at"].astimezone(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
                notes = (
                    f'Missed deadline: "{task["title"]}" was due {due} and no submission '
                    "was received."
                )
                meetings_repo.create(
                    cur,
                    kind=MeetingKind.ONE_TO_ONE,
                    with_member_id=task["assignee_id"],
                    created_by=task["created_by"],
                    task_id=task["id"],
                    scheduled_at=dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=1),
                    notes=notes,
                    status=MeetingStatus.SCHEDULED,
                )
            marked += 1
    if marked:
        log.info("marked %s task(s) missed", marked)
    return marked


def sweep_quietly() -> int:
    """Never let the sweep break a read request."""
    try:
        return sweep_missed_tasks()
    except Exception:
        log.exception("missed-deadline sweep failed")
        return 0
