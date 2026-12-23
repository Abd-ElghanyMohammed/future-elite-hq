from __future__ import annotations

from fastapi import APIRouter, Query

from ..schemas import ActivityEntryOut, ActivityListOut
from ..services import activity as activity_service
from .deps import AdminMember

router = APIRouter(prefix="/api/admin/activity", tags=["admin"])


@router.get(
    "",
    response_model=ActivityListOut,
    summary="Who is online now and who has gone quiet (admin)",
)
def list_activity(
    actor: AdminMember,
    inactive_days: int | None = Query(default=None, ge=1, le=365),
    limit: int = Query(default=200, ge=1, le=500),
) -> ActivityListOut:
    overview = activity_service.overview(inactive_days, limit=limit)
    return ActivityListOut(
        members=[ActivityEntryOut.model_validate(entry) for entry in overview.members],
        online_count=overview.online_count,
        inactive_count=overview.inactive_count,
        inactive_days=overview.inactive_days,
    )
