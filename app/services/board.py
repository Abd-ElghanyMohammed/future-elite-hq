from __future__ import annotations

import uuid

from .. import db
from ..errors import NotFoundError
from ..models import AwayNotice, BoardSummary, Member
from ..repositories import board as board_repo
from . import activity as activity_service


def summary(viewer: Member) -> tuple[BoardSummary, AwayNotice | None]:
    """Dashboard payload plus the welcome-back notice, if the member was away."""
    with db.session() as cur:
        board_summary = board_repo.summary(cur, viewer.id)
    return board_summary, activity_service.away_notice(viewer)


def mark_seen(viewer: Member, post_id: uuid.UUID | None) -> tuple[int, BoardSummary]:
    with db.session() as cur:
        if post_id is None:
            marked = board_repo.mark_all_seen(cur, viewer.id)
        else:
            if not board_repo.mark_seen(cur, viewer.id, post_id):
                raise NotFoundError("Post not found")
            marked = 1
        return marked, board_repo.summary(cur, viewer.id)
