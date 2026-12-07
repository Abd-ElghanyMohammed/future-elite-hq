"""Live voice meetings: Agora token minting and the shared monthly cap."""

from __future__ import annotations

import datetime as dt
import uuid

from .. import agora, db
from ..config import get_settings
from ..errors import AppError, ForbiddenError, NotFoundError
from ..models import Member
from ..repositories import meeting_sessions as repo


class AgoraNotConfiguredError(AppError):
    status_code = 503
    code = "agora_not_configured"


class MeetingCapReachedError(AppError):
    status_code = 409
    code = "meeting_cap_reached"


class MeetingEndedError(AppError):
    status_code = 409
    code = "meeting_ended"


def _usage(cur) -> dict:
    settings = get_settings()
    month = repo.current_month_key(cur, settings.meeting_timezone)
    used = repo.count_month(cur, month)
    cap = settings.meeting_monthly_cap
    return {"month": month, "used": used, "cap": cap, "remaining": max(cap - used, 0)}


def usage() -> dict:
    with db.session() as cur:
        return _usage(cur)


def member_uid(member_id: uuid.UUID) -> int:
    """Stable Agora uid for a member: first 8 hex chars of the uuid, masked to 31 bits.

    Masking (not clamping) keeps distinct members distinct; 0 becomes 1.
    """
    return (int(member_id.hex[:8], 16) & 0x7FFFFFFF) or 1


def _mint(session: dict, member: Member) -> dict:
    settings = get_settings()
    uid = member_uid(member.id)
    lifetime = settings.meeting_token_seconds
    token = agora.build_rtc_token(
        settings.agora_app_id, settings.agora_app_certificate, session["channel"], uid, lifetime
    )
    expires_at = dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=lifetime)
    return {
        "meeting_id": session["id"],
        "app_id": settings.agora_app_id,
        "channel": session["channel"],
        "uid": uid,
        "token": token,
        "expires_at": expires_at,
        "started_at": session["started_at"],
    }


def _require_configured() -> None:
    settings = get_settings()
    if not settings.agora_app_id or not settings.agora_app_certificate:
        raise AgoraNotConfiguredError("Voice meetings are not configured on this server")


def start(member: Member, join_meeting_id: uuid.UUID | None) -> dict:
    """Start a meeting (uses one of the month's slots) or join an open one (free)."""
    _require_configured()
    settings = get_settings()
    with db.session() as cur:
        if join_meeting_id is not None:
            session = repo.get(cur, join_meeting_id)
            if session is None:
                raise NotFoundError("Meeting not found")
            if session["ended_at"] is not None:
                raise MeetingEndedError("This meeting has ended")
            out = _mint(session, member)
            out["joined"] = True
            out["usage"] = _usage(cur)
            return out

        month = repo.current_month_key(cur, settings.meeting_timezone)
        repo.lock_month(cur, month)
        used = repo.count_month(cur, month)
        if used >= settings.meeting_monthly_cap:
            raise MeetingCapReachedError(
                f"The team has used all {settings.meeting_monthly_cap} meetings for {month}"
            )
        session = repo.create(
            cur,
            channel=f"hq-{uuid.uuid4().hex[:20]}",
            started_by=member.id,
            month_key=month,
        )
        out = _mint(session, member)
        out["joined"] = False
        out["usage"] = _usage(cur)
        return out


def end(member: Member, meeting_id: uuid.UUID) -> dict:
    with db.session() as cur:
        session = repo.get(cur, meeting_id, for_update=True)
        if session is None:
            raise NotFoundError("Meeting not found")
        if session["started_by"] != member.id and not member.is_admin:
            raise ForbiddenError("Only the member who started the meeting or an admin can end it")
        if session["ended_at"] is None:
            session = repo.mark_ended(cur, meeting_id, member.id)
        return {
            "meeting_id": session["id"],
            "channel": session["channel"],
            "started_at": session["started_at"],
            "ended_at": session["ended_at"],
            "usage": _usage(cur),
        }
