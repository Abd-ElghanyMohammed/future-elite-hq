"""Table tennis: the winners board, for everyone.

Read-only and additive. The rows are written where a match already ends (the
socket handler), and every member reads the same list here, so the board by the
court no longer depends on which device is looking at it.
"""

from __future__ import annotations

from fastapi import APIRouter, Query

from .. import db
from ..repositories import tt_results as tt_results_repo
from .deps import ReadyMember

router = APIRouter(prefix="/api/tt", tags=["table tennis"])

DEFAULT_LIMIT = 5
MAX_LIMIT = 20


@router.get(
    "/recent",
    summary="The last few finished table tennis matches",
)
def recent(
    member: ReadyMember,
    limit: int = Query(default=DEFAULT_LIMIT, ge=1, le=MAX_LIMIT),
) -> dict:
    with db.session() as cur:
        rows = tt_results_repo.recent(cur, limit=limit)
    return {"results": rows}
