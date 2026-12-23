from __future__ import annotations

from fastapi import APIRouter

from ..schemas import AwayNoticeOut, BoardSeenIn, BoardSeenOut, BoardSummaryOut
from ..services import board as board_service
from .deps import ReadyMember

router = APIRouter(prefix="/api/board", tags=["board"])


@router.get(
    "/summary",
    response_model=BoardSummaryOut,
    summary="Dashboard: unread posts, last seen, and a welcome-back notice when relevant",
)
def summary(member: ReadyMember) -> BoardSummaryOut:
    board_summary, notice = board_service.summary(member)
    return BoardSummaryOut(
        unseen_posts=board_summary.unseen_posts,
        total_posts=board_summary.total_posts,
        last_seen_at=board_summary.last_seen_at,
        latest_post_at=board_summary.latest_post_at,
        away_notice=AwayNoticeOut.model_validate(notice) if notice else None,
    )


@router.post("/seen", response_model=BoardSeenOut, summary="Mark the board (or one post) as seen")
def mark_seen(member: ReadyMember, payload: BoardSeenIn | None = None) -> BoardSeenOut:
    post_id = payload.post_id if payload else None
    marked, board_summary = board_service.mark_seen(member, post_id)
    return BoardSeenOut(
        marked=marked,
        unseen_posts=board_summary.unseen_posts,
        last_seen_at=board_summary.last_seen_at,
    )
