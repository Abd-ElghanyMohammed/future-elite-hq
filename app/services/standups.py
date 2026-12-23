"""Standups: three lines per member per day, read by the leader only.

The rules live here, not in the client:
- a row is written for the caller's own member id, which comes from the token
- /mine reads the caller's rows and nothing else; no parameter widens it
- the leader's inbox is refused for everyone else before a query runs
- a new standup is pushed to the leader's own connections only, never to a room
"""

from __future__ import annotations

import datetime as dt
import uuid
from zoneinfo import ZoneInfo

from .. import db
from ..config import get_settings
from ..errors import ForbiddenError
from ..models import Member, Standup
from ..realtime import hub, member_channel
from ..repositories import standups as standups_repo
from ..schemas import StandupCreateIn, StandupOut

DEFAULT_MINE_LIMIT = 20
MAX_MINE_LIMIT = 50
DEFAULT_WINDOW_DAYS = 14
MAX_WINDOW_DAYS = 90
MAX_INBOX_ENTRIES = 500


def _today() -> dt.date:
    """The team's day, not the server's: a standup posted at 00:30 Cairo is today."""
    return dt.datetime.now(ZoneInfo(get_settings().meeting_timezone)).date()


def standup_event(standup: Standup) -> dict:
    return {"type": "standup", "entry": StandupOut.of(standup).model_dump(mode="json")}


def post(member: Member, payload: StandupCreateIn) -> Standup:
    with db.session() as cur:
        standup_id = standups_repo.upsert(
            cur,
            member_id=member.id,
            day=_today(),
            working=payload.working,
            blocking=payload.blocking,
            finished=payload.finished,
        )
        standup = standups_repo.get(cur, standup_id)
        leaders = standups_repo.leader_ids(cur)
    if standup is None:  # pragma: no cover - the row was just written
        raise RuntimeError("standup vanished after upsert")

    event = standup_event(standup)
    for leader_id in leaders:
        hub.publish(member_channel(leader_id), event)
    return standup


def mine(member: Member, *, limit: int) -> list[Standup]:
    with db.session() as cur:
        return standups_repo.list_for_member(cur, member.id, limit=limit)


def inbox(leader: Member, *, days: int, limit: int) -> tuple[list[Standup], int, dt.datetime | None]:
    if not leader.is_admin:
        # Belt and braces: the route already refuses non-leaders through its
        # dependency, and the rule is restated here so no future caller can skip it.
        raise ForbiddenError("Only the team leader reads every standup")

    since_day = _today() - dt.timedelta(days=days - 1)
    with db.session() as cur:
        entries = standups_repo.list_since_day(cur, since_day=since_day, limit=limit)
        last_seen = standups_repo.seen_at(cur, leader.id)
        new_count = standups_repo.count_new(cur, since=last_seen)
    return entries, new_count, last_seen


def mark_seen(leader: Member) -> dt.datetime:
    if not leader.is_admin:
        raise ForbiddenError("Only the team leader has a standup inbox to mark read")
    with db.session() as cur:
        return standups_repo.mark_seen(cur, leader.id)
