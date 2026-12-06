"""Member activity: who is online, who has gone quiet, and the welcome-back notice.

last_seen_at is written on authenticated requests, throttled per member so a
busy member costs at most one row update per ACTIVITY_WRITE_INTERVAL_SECONDS.
The notice is computed from the value read before this request's touch, so it
describes the gap that just ended.
"""

from __future__ import annotations

import datetime as dt
import logging
import threading
import time
import uuid

from .. import db
from ..config import get_settings
from ..models import ActivityOverview, AwayNotice, Member
from ..repositories import activity as activity_repo
from ..repositories import members as members_repo

log = logging.getLogger(__name__)

_lock = threading.Lock()
_last_write: dict[uuid.UUID, float] = {}


def touch(member: Member, *, force: bool = False) -> None:
    """Record that the member just used the app. Never breaks the request."""
    settings = get_settings()
    now = time.monotonic()
    with _lock:
        previous = _last_write.get(member.id)
        if (
            not force
            and previous is not None
            and now - previous < settings.activity_write_interval_seconds
        ):
            return
        _last_write[member.id] = now
    try:
        with db.session() as cur:
            members_repo.touch_last_seen(cur, member.id)
    except Exception:
        log.warning("could not update last_seen_at for %s", member.username, exc_info=True)


def days_since_last_seen(member: Member) -> float | None:
    if member.last_seen_at is None:
        return None
    gap = dt.datetime.now(dt.timezone.utc) - member.last_seen_at
    return max(gap.total_seconds(), 0.0) / 86400.0


def away_notice(member: Member) -> AwayNotice | None:
    """The in-app 'you have been away' notice, when the gap is long enough."""
    settings = get_settings()
    days = days_since_last_seen(member)
    if days is None or days < settings.inactivity_notice_days:
        return None
    return AwayNotice(days_away=round(days, 1), threshold_days=settings.inactivity_notice_days)


def overview(inactive_days: int | None, limit: int = 200) -> ActivityOverview:
    settings = get_settings()
    threshold = inactive_days if inactive_days is not None else settings.inactivity_notice_days
    with db.session() as cur:
        entries = activity_repo.list_activity(
            cur,
            inactive_days=inactive_days,
            online_window_seconds=settings.online_window_seconds,
            limit=limit,
        )
    return ActivityOverview(
        members=entries,
        online_count=sum(1 for entry in entries if entry.is_online),
        inactive_count=sum(
            1
            for entry in entries
            if entry.last_seen_at is None or (entry.days_inactive or 0.0) >= threshold
        ),
        inactive_days=threshold,
    )
