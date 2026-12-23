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
import threading
import time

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


def reset_throttle() -> None:
    """Let the next read sweep, whatever the throttle last did.

    A task that arrives already past its deadline should be marked missed on the
    next look at the list, not on whichever read happens to fall outside the
    throttle window.
    """
    global _last_sweep
    _last_sweep = 0.0


def sweep_quietly() -> int:
    """Never let the sweep break a read request."""
    try:
        return sweep_missed_tasks()
    except Exception:
        log.exception("missed-deadline sweep failed")
        return 0


_last_sweep = 0.0
_sweep_lock = threading.Lock()


def sweep_throttled(min_interval_seconds: float = 60.0) -> int:
    """The read-path sweep, at most once per interval.

    It used to run on every task and meeting read, which cost two database
    round trips per request for a query that only matters once a minute. The
    background loop still runs it on its own schedule; this keeps the read path
    correct without paying for it on every call.
    """
    global _last_sweep
    now = time.monotonic()
    with _sweep_lock:
        if _last_sweep and now - _last_sweep < min_interval_seconds:
            return 0
        _last_sweep = now
    return sweep_quietly()
