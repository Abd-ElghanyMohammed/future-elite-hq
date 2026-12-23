"""Request and response models for the HTTP API.

One module so the front end can be generated from (or read against) a single
source of truth: every route declares one of these as its body and response model.
Request models reject unknown fields so a contract mismatch fails loudly.

Timestamps are ISO 8601. A timestamp without an offset is read as UTC.
"""

from __future__ import annotations

import datetime as dt
import math
import re
import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .constants import (
    MAX_MESSAGE_LENGTH,
    MAX_POSITION_COORDINATE,
    MAX_POST_LENGTH,
    MAX_STANDUP_LINE,
)
from .models import (
    MeetingKind,
    MeetingStatus,
    MessageKind,
    PostColor,
    RoomKind,
    Standup,
    TaskStatus,
)

Emoji = Literal["🔥", "👏", "😂", "🎯", "👍"]

USERNAME_PATTERN = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
STUDENT_CODE_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9/-]{2,29}$")
_PHONE_SEPARATORS = re.compile(r"[\s().-]+")


def normalise_phone(value: str) -> str:
    cleaned = _PHONE_SEPARATORS.sub("", value.strip())
    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]
    digits = cleaned[1:] if cleaned.startswith("+") else cleaned
    if not digits.isdigit() or not 8 <= len(digits) <= 15:
        raise ValueError("phone must be 8-15 digits, optionally starting with +")
    return f"+{digits}" if cleaned.startswith("+") else digits


Avatar = dict[str, str | int | float | bool | None]


def _as_utc(value: dt.datetime | None) -> dt.datetime | None:
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=dt.timezone.utc)
    return value


class InModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class OutModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --------------------------------------------------------------------------- auth


class LoginIn(InModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=200)

    @field_validator("username")
    @classmethod
    def _normalise_username(cls, value: str) -> str:
        return value.strip().lower()


class MemberSummaryOut(OutModel):
    id: uuid.UUID
    display_name: str
    username: str
    avatar: Avatar = Field(default_factory=dict)


class MemberPublicOut(OutModel):
    """Roster shape. Cannot carry student_code, phone, email or credential state."""

    id: uuid.UUID
    display_name: str
    username: str
    role: str | None = None
    department: str
    avatar: Avatar = Field(default_factory=dict)
    desk_slot: int | None = None
    joined_at: dt.datetime
    is_admin: bool
    section: str | None = None
    last_seen_at: dt.datetime | None = None
    is_online: bool = False
    avatar_config: dict[str, object] | None = None


class MemberAdminOut(MemberPublicOut):
    """Admin shape: adds contact details, profile data and activity."""

    email: str | None = None
    must_change_password: bool | None = None
    profile_completed: bool | None = None
    student_code: str | None = None
    phone: str | None = None


class AvatarConfigOut(OutModel):
    """The member's stored config (None when they have never saved one) plus the
    documented default, so an editor can render a starting point without a copy
    of the contract of its own."""

    config: dict[str, object] | None = None
    default: dict[str, object]


class MeOut(MemberAdminOut):
    """The signed-in member's own record."""

    must_change_password: bool
    profile_completed: bool


class MemberListOut(OutModel):
    members: list[MemberPublicOut]


class AdminMemberListOut(OutModel):
    members: list[MemberAdminOut]


class LoginOut(OutModel):
    token: str
    member: MeOut
    must_change_password: bool
    profile_completed: bool
    away_notice: AwayNoticeOut | None = None


class MemberCreateIn(InModel):
    display_name: str = Field(min_length=1, max_length=80)
    username: str = Field(min_length=3, max_length=32)
    email: str | None = Field(default=None, max_length=254)
    role: str | None = Field(default=None, max_length=80)
    desk_slot: int | None = Field(default=None, ge=1, le=999)
    section: str | None = Field(default=None, min_length=1, max_length=20)
    avatar: Avatar | None = None
    is_admin: bool = False

    @field_validator("username")
    @classmethod
    def _valid_username(cls, value: str) -> str:
        value = value.strip().lower()
        if not USERNAME_PATTERN.match(value):
            raise ValueError(
                "username must be 3-32 characters of lowercase letters, digits, '.', '_' or '-'"
            )
        return value

    @field_validator("display_name")
    @classmethod
    def _strip_display_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("display_name cannot be blank")
        return value

    @field_validator("email")
    @classmethod
    def _valid_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().lower()
        if value == "":
            return None
        if not EMAIL_PATTERN.match(value):
            raise ValueError("email is not a valid address")
        return value

    @field_validator("section")
    @classmethod
    def _valid_section(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("section cannot be blank")
        return value


class MemberCreatedOut(OutModel):
    member: MemberAdminOut
    password: str = Field(description="Generated password. Shown once, never retrievable again.")


class MemberUpdateIn(InModel):
    username: str | None = Field(default=None, min_length=3, max_length=32)
    is_admin: bool | None = None
    email: str | None = Field(default=None, max_length=254)
    role: str | None = Field(default=None, max_length=80)
    desk_slot: int | None = Field(default=None, ge=1, le=999)
    student_code: str | None = Field(default=None, min_length=3, max_length=30)
    phone: str | None = Field(default=None, min_length=6, max_length=30)
    section: str | None = Field(default=None, min_length=1, max_length=20)

    @field_validator("student_code")
    @classmethod
    def _valid_student_code(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not STUDENT_CODE_PATTERN.match(value):
            raise ValueError("student_code must be 3-30 letters, digits, '/' or '-'")
        return value

    @field_validator("phone")
    @classmethod
    def _valid_phone(cls, value: str | None) -> str | None:
        return normalise_phone(value) if value is not None else None

    @field_validator("section")
    @classmethod
    def _valid_section(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("section cannot be blank")
        return value

    @field_validator("username")
    @classmethod
    def _valid_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().lower()
        if not USERNAME_PATTERN.match(value):
            raise ValueError(
                "username must be 3-32 characters of lowercase letters, digits, '.', '_' or '-'"
            )
        return value

    @field_validator("email")
    @classmethod
    def _valid_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().lower()
        if value == "":
            return None
        if not EMAIL_PATTERN.match(value):
            raise ValueError("email is not a valid address")
        return value


class PasswordResetOut(OutModel):
    member: MemberAdminOut
    password: str = Field(description="New password. Shown once, never retrievable again.")


class ProfileUpdateIn(InModel):
    """The first-login profile form. Completing it flips profile_completed."""

    student_code: str = Field(min_length=3, max_length=30)
    phone: str = Field(min_length=6, max_length=30)
    section: str = Field(min_length=1, max_length=20)
    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    username: str | None = Field(default=None, min_length=3, max_length=32)

    @field_validator("username")
    @classmethod
    def _valid_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().lower()
        if not USERNAME_PATTERN.match(value):
            raise ValueError(
                "username must be 3-32 characters of lowercase letters, digits, '.', '_' or '-'"
            )
        return value

    @field_validator("student_code")
    @classmethod
    def _valid_student_code(cls, value: str) -> str:
        value = value.strip()
        if not STUDENT_CODE_PATTERN.match(value):
            raise ValueError("student_code must be 3-30 letters, digits, '/' or '-'")
        return value

    @field_validator("phone")
    @classmethod
    def _valid_phone(cls, value: str) -> str:
        return normalise_phone(value)

    @field_validator("section")
    @classmethod
    def _valid_section(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("section is required")
        return value

    @field_validator("display_name")
    @classmethod
    def _strip_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("display_name cannot be blank")
        return value


class MeUpdateIn(InModel):
    username: str | None = Field(default=None, min_length=3, max_length=32)
    avatar: Avatar | None = None

    @field_validator("username")
    @classmethod
    def _valid_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().lower()
        if not USERNAME_PATTERN.match(value):
            raise ValueError(
                "username must be 3-32 characters of lowercase letters, digits, '.', '_' or '-'"
            )
        return value


class PasswordChangeIn(InModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=10, max_length=200)


# --------------------------------------------------------------------------- posts


# The three board colours, plus the everyday words for them, accepted on input so a
# client that names colours by appearance still works. Only the canonical name is stored.
_COLOR_ALIASES = {
    "IMPORTANT": PostColor.IMPORTANT,
    "RED": PostColor.IMPORTANT,
    "ATTENTION": PostColor.ATTENTION,
    "YELLOW": PostColor.ATTENTION,
    "NORMAL": PostColor.NORMAL,
    "GREEN": PostColor.NORMAL,
}


class PostCreateIn(InModel):
    text: str = Field(min_length=1, max_length=MAX_POST_LENGTH)
    # Board colour. Omitted means NORMAL, so an old client keeps working.
    color: PostColor = PostColor.NORMAL

    @field_validator("color", mode="before")
    @classmethod
    def _canonical_colour(cls, value: object) -> object:
        """Accept red/yellow/green (any case) as aliases; store the canonical name."""
        if isinstance(value, str):
            return _COLOR_ALIASES.get(value.strip().upper(), value)
        return value

    @field_validator("text")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("text cannot be blank")
        return value


class ReactionOut(OutModel):
    emoji: str
    count: int
    member_ids: list[uuid.UUID]
    by_me: bool


class PostOut(OutModel):
    id: uuid.UUID
    text: str
    color: PostColor
    created_at: dt.datetime
    updated_at: dt.datetime
    author: MemberSummaryOut
    reactions: list[ReactionOut]
    reaction_total: int


class PostListOut(OutModel):
    posts: list[PostOut]
    next_cursor: str | None = Field(
        default=None, description="created_at of the oldest post in this page; pass as ?before="
    )


class AwayNoticeOut(OutModel):
    days_away: float = Field(description="Days since the member last used the app")
    threshold_days: int = Field(description="INACTIVITY_NOTICE_DAYS at the time of the response")


class BoardSummaryOut(OutModel):
    unseen_posts: int
    total_posts: int
    last_seen_at: dt.datetime | None
    latest_post_at: dt.datetime | None
    away_notice: AwayNoticeOut | None = None


class BoardSeenIn(InModel):
    post_id: uuid.UUID | None = Field(
        default=None, description="Mark one post seen. Omit to mark every current post seen."
    )


class BoardSeenOut(OutModel):
    marked: int
    unseen_posts: int
    last_seen_at: dt.datetime | None


# --------------------------------------------------------------------------- tasks


class TaskCreateIn(InModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    assignee_id: uuid.UUID
    due_at: dt.datetime | None = None

    @field_validator("title")
    @classmethod
    def _strip_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("title cannot be blank")
        return value

    @field_validator("due_at")
    @classmethod
    def _tz(cls, value: dt.datetime | None) -> dt.datetime | None:
        return _as_utc(value)


class TaskUpdateIn(InModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    assignee_id: uuid.UUID | None = None
    due_at: dt.datetime | None = None
    status: TaskStatus | None = None

    @field_validator("due_at")
    @classmethod
    def _tz(cls, value: dt.datetime | None) -> dt.datetime | None:
        return _as_utc(value)


class TaskOut(OutModel):
    id: uuid.UUID
    title: str
    description: str | None
    assignee: MemberSummaryOut
    assignee_id: uuid.UUID
    creator: MemberSummaryOut
    created_by: uuid.UUID
    due_at: dt.datetime | None
    status: TaskStatus
    created_at: dt.datetime
    updated_at: dt.datetime
    submission_count: int
    is_overdue: bool
    deleted_at: dt.datetime | None = None


class TaskListOut(OutModel):
    tasks: list[TaskOut]


class SubmissionOut(OutModel):
    id: uuid.UUID
    task_id: uuid.UUID
    member_id: uuid.UUID
    text: str | None
    file_path: str | None
    file_url: str | None
    file_name: str | None
    file_size: int | None
    mime_type: str | None
    created_at: dt.datetime


class SubmissionListOut(OutModel):
    task: TaskOut
    submissions: list[SubmissionOut]


# ------------------------------------------------------------------------ meetings


class MeetingCreateIn(InModel):
    kind: MeetingKind
    with_member_id: uuid.UUID | None = None
    scheduled_at: dt.datetime
    task_id: uuid.UUID | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("scheduled_at")
    @classmethod
    def _tz(cls, value: dt.datetime) -> dt.datetime:
        return value if value.tzinfo else value.replace(tzinfo=dt.timezone.utc)


class MeetingOut(OutModel):
    id: uuid.UUID
    kind: MeetingKind
    with_member: MemberSummaryOut | None
    created_by: uuid.UUID
    task_id: uuid.UUID | None
    task_title: str | None
    scheduled_at: dt.datetime
    status: MeetingStatus
    notes: str | None
    created_at: dt.datetime


class MeetingUpdateIn(InModel):
    """The leader moves a meeting to a time he picks, or cancels it."""

    scheduled_at: dt.datetime | None = None
    status: MeetingStatus | None = None

    @field_validator("scheduled_at")
    @classmethod
    def _tz(cls, value: dt.datetime | None) -> dt.datetime | None:
        return _as_utc(value)


class MeetingListOut(OutModel):
    meetings: list[MeetingOut]


# --------------------------------------------------------------------------- rooms


class RoomOut(OutModel):
    id: uuid.UUID
    name: str
    kind: RoomKind
    last_message_at: dt.datetime | None
    last_message_preview: str | None
    last_message_kind: MessageKind | None
    last_read_seq: int
    unread_count: int


class RoomListOut(OutModel):
    rooms: list[RoomOut]


class RoomCreateIn(InModel):
    name: str = Field(min_length=1, max_length=80)
    kind: RoomKind = RoomKind.CHAT

    @field_validator("name")
    @classmethod
    def _strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("name cannot be blank")
        return value


class MessageCreateIn(InModel):
    body: str = Field(min_length=1, max_length=MAX_MESSAGE_LENGTH)
    client_message_id: uuid.UUID | None = Field(
        default=None,
        description="Optional client id; resending the same id returns the original message.",
    )

    @field_validator("body")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("body cannot be blank")
        return value


class MessageOut(OutModel):
    id: uuid.UUID
    room_id: uuid.UUID
    seq: int = Field(
        description="Monotonic sequence. Order and de-duplicate by seq, never by timestamp."
    )
    author: MemberSummaryOut
    body: str | None
    kind: MessageKind
    file_path: str | None
    file_url: str | None
    file_size: int | None
    mime_type: str | None
    duration_ms: int | None
    created_at: dt.datetime
    edited_at: dt.datetime | None
    deleted_at: dt.datetime | None


class MessageListOut(OutModel):
    messages: list[MessageOut]
    next_cursor: int | None = Field(
        default=None, description="seq of the oldest message in this page; pass as ?before="
    )


class ReadIn(InModel):
    seq: int = Field(ge=0)


class ReadOut(OutModel):
    room_id: uuid.UUID
    last_read_seq: int


class PositionIn(InModel):
    """Where the caller is standing. The server stamps the time, never the client."""

    x: float = Field(description="Metres along the room's x axis.")
    z: float = Field(description="Metres along the room's z axis.")
    heading: float = Field(default=0.0, description="Facing in degrees, clockwise from north.")

    @field_validator("x", "z", "heading")
    @classmethod
    def _finite(cls, value: float) -> float:
        if not math.isfinite(value) or abs(value) > MAX_POSITION_COORDINATE:
            raise ValueError("must be a finite number within +/-100000")
        return value


class MemberPositionOut(OutModel):
    member: MemberSummaryOut
    x: float
    z: float
    heading: float
    updated_at: dt.datetime = Field(
        description="Server time of the last report, not the client's clock."
    )


class PositionOut(MemberPositionOut):
    room_id: uuid.UUID


class RoomPositionsOut(OutModel):
    room_id: uuid.UUID
    stale_after_seconds: int = Field(
        description="Members silent for longer than this are left out of the list."
    )
    positions: list[MemberPositionOut]


# ---------------------------------------------------------------------------- misc


class HealthOut(OutModel):
    status: str
    database: str
    version: str


class ActivityEntryOut(OutModel):
    member: MemberSummaryOut
    role: str | None = None
    department: str
    last_seen_at: dt.datetime | None = None
    is_online: bool
    days_inactive: float | None = None


class ActivityListOut(OutModel):
    members: list[ActivityEntryOut]
    online_count: int
    inactive_count: int
    inactive_days: int


class MetaOut(OutModel):
    emojis: list[str]
    department: str
    max_post_length: int
    max_submission_mb: int
    max_voice_mb: int
    submission_types: list[str]
    voice_types: list[str]
    task_statuses: list[str]
    meeting_kinds: list[str]
    room_kinds: list[str]
    message_kinds: list[str]


class ErrorOut(OutModel):
    detail: str
    code: str


# --------------------------------------------------------------------------- live meetings


class MeetingUsageOut(OutModel):
    month: str
    used: int
    cap: int
    remaining: int


class MeetingStartIn(InModel):
    # Omit to start a new meeting (uses one slot). Pass an open meeting's id to join it.
    meeting_id: uuid.UUID | None = None
    # Ignored: the uid is derived from the member id. Accepted so older clients do not get 422.
    uid: int | None = Field(default=None, ge=1, lt=2**31)


class MeetingStartOut(OutModel):
    meeting_id: uuid.UUID
    joined: bool
    app_id: str
    channel: str
    uid: int
    token: str
    expires_at: dt.datetime
    started_at: dt.datetime
    usage: MeetingUsageOut


class MeetingEndIn(InModel):
    meeting_id: uuid.UUID


class MeetingEndOut(OutModel):
    meeting_id: uuid.UUID
    channel: str
    started_at: dt.datetime
    ended_at: dt.datetime
    usage: MeetingUsageOut

# ----------------------------------------------------------------------- standups


class StandupCreateIn(InModel):
    """The three lines. There is no member field: the caller's token decides who."""

    working: str = Field(min_length=1, max_length=MAX_STANDUP_LINE)
    blocking: str = Field(default="", max_length=MAX_STANDUP_LINE)
    finished: str = Field(default="", max_length=MAX_STANDUP_LINE)

    @field_validator("working", "blocking", "finished")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()

    @field_validator("working")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value:
            raise ValueError("working must say what you are working on")
        return value


class StandupOut(OutModel):
    """One standup entry, with the name of the member it belongs to."""

    id: uuid.UUID
    member_id: uuid.UUID
    display_name: str
    day: dt.date
    working: str
    blocking: str
    finished: str
    created_at: dt.datetime
    updated_at: dt.datetime

    @classmethod
    def of(cls, standup: Standup) -> "StandupOut":
        return cls(
            id=standup.id,
            member_id=standup.member_id,
            display_name=standup.member.display_name,
            day=standup.day,
            working=standup.working,
            blocking=standup.blocking,
            finished=standup.finished,
            created_at=_as_utc(standup.created_at),
            updated_at=_as_utc(standup.updated_at),
        )


class StandupListOut(OutModel):
    entries: list[StandupOut]


class StandupInboxOut(OutModel):
    """The leader's inbox: the rows, plus how many arrived since they last looked."""

    entries: list[StandupOut]
    new_count: int
    seen_at: dt.datetime | None = None


class StandupSeenOut(OutModel):
    seen_at: dt.datetime
