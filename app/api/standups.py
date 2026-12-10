"""Standups: post your three lines, read your own, and the leader's inbox.

Isolation is enforced here and in the service, never in the client:
- POST and /mine always use the token's member id
- /mine ignores nothing: a member_id or all=true on the query string is refused,
  so no parameter can widen the list
- the inbox routes carry AdminMember, so a member gets 403 before any query runs
"""

from __future__ import annotations

import datetime as dt

from fastapi import APIRouter, Query, status

from ..errors import ValidationError
from ..schemas import (
    StandupCreateIn,
    StandupInboxOut,
    StandupListOut,
    StandupOut,
    StandupSeenOut,
)
from ..services import standups as standups_service
from .deps import AdminMember, ReadyMember

router = APIRouter(prefix="/api/standups", tags=["standups"])

WIDENING_PARAMETERS = ("member_id", "member", "all", "everyone", "team")


def _refuse_widening(params: dict[str, str]) -> None:
    for name in WIDENING_PARAMETERS:
        if name in params:
            raise ValidationError(
                "This list is always your own standups; no parameter can widen it"
            )


@router.post(
    "",
    response_model=StandupOut,
    status_code=status.HTTP_201_CREATED,
    summary="Post today's three lines (always your own row)",
)
def post_standup(payload: StandupCreateIn, member: ReadyMember) -> StandupOut:
    return StandupOut.of(standups_service.post(member, payload))


@router.get(
    "/mine",
    response_model=StandupListOut,
    summary="Your own standups, newest first",
)
def my_standups(
    member: ReadyMember,
    limit: int = Query(default=standups_service.DEFAULT_MINE_LIMIT, ge=1, le=standups_service.MAX_MINE_LIMIT),
    member_id: str | None = Query(default=None, include_in_schema=False),
    all: str | None = Query(default=None, include_in_schema=False),
) -> StandupListOut:
    _refuse_widening({k: v for k, v in (("member_id", member_id), ("all", all)) if v is not None})
    entries = standups_service.mine(member, limit=limit)
    return StandupListOut(entries=[StandupOut.of(entry) for entry in entries])


@router.get(
    "",
    response_model=StandupInboxOut,
    summary="Every member's standups for the last days (leader only)",
)
def standup_inbox(
    leader: AdminMember,
    days: int = Query(default=standups_service.DEFAULT_WINDOW_DAYS, ge=1, le=standups_service.MAX_WINDOW_DAYS),
    limit: int = Query(default=200, ge=1, le=standups_service.MAX_INBOX_ENTRIES),
) -> StandupInboxOut:
    entries, new_count, last_seen = standups_service.inbox(leader, days=days, limit=limit)
    return StandupInboxOut(
        entries=[StandupOut.of(entry) for entry in entries],
        new_count=new_count,
        seen_at=last_seen,
    )


@router.post(
    "/seen",
    response_model=StandupSeenOut,
    summary="Mark the standup inbox read (leader only)",
)
def mark_standups_seen(leader: AdminMember) -> StandupSeenOut:
    return StandupSeenOut(seen_at=standups_service.mark_seen(leader))
