"""Domain models.

Plain frozen dataclasses: the rest of the app passes these around, and the
repositories are the only place that knows about database rows. No secrets live
here - a password hash never leaves the repository that reads it.
"""

from __future__ import annotations

import datetime as dt
import uuid
from dataclasses import dataclass, field
from enum import Enum
from typing import Any

Avatar = dict[str, Any]


class TaskStatus(str, Enum):
    ASSIGNED = "assigned"
    SUBMITTED = "submitted"
    MISSED = "missed"
    DONE = "done"


class PostColor(str, Enum):
    IMPORTANT = "IMPORTANT"
    ATTENTION = "ATTENTION"
    NORMAL = "NORMAL"


class MeetingKind(str, Enum):
    ONE_TO_ONE = "one_to_one"
    TEAM = "team"


class MeetingStatus(str, Enum):
    SCHEDULED = "scheduled"
    DONE = "done"
    CANCELLED = "cancelled"


class RoomKind(str, Enum):
    CHAT = "chat"
    UPLOAD = "upload"
    MEETING = "meeting"


class MessageKind(str, Enum):
    TEXT = "text"
    VOICE = "voice"


EMOJIS: tuple[str, ...] = ("🔥", "👏", "😂", "🎯", "👍")


@dataclass(frozen=True)
class MemberSummary:
    id: uuid.UUID
    display_name: str
    username: str
    avatar: Avatar = field(default_factory=dict)


@dataclass(frozen=True)
class Member:
    id: uuid.UUID
    display_name: str
    username: str
    email: str | None
    role: str | None
    department: str
    avatar: Avatar
    desk_slot: int | None
    joined_at: dt.datetime
    is_admin: bool
    must_change_password: bool
    section: str | None = None
    student_code: str | None = None
    phone: str | None = None
    # The avatar editor's config (see app/avatar_config.py). None means the
    # member has never saved one, and the renderer keeps today's look.
    avatar_config: dict[str, Any] | None = None
    profile_completed: bool = False
    last_seen_at: dt.datetime | None = None
    # Bumped whenever the password changes; a token minted under an older version
    # no longer authenticates. Never leaves the server.
    token_version: int = 0

    @property
    def summary(self) -> MemberSummary:
        return MemberSummary(
            id=self.id,
            display_name=self.display_name,
            username=self.username,
            avatar=self.avatar,
        )


@dataclass(frozen=True)
class MemberView:
    """Public shape: what any member may see about another member.

    Student code, phone, email and credential state are absent by construction,
    so a roster response cannot leak them.
    """

    id: uuid.UUID
    display_name: str
    username: str
    role: str | None
    department: str
    avatar: Avatar
    desk_slot: int | None
    joined_at: dt.datetime
    is_admin: bool
    section: str | None = None
    last_seen_at: dt.datetime | None = None
    is_online: bool = False
    avatar_config: dict[str, Any] | None = None


@dataclass(frozen=True)
class MemberAdminView(MemberView):
    """Admin shape: the public fields plus contact details and profile data."""

    email: str | None = None
    must_change_password: bool | None = None
    profile_completed: bool | None = None
    student_code: str | None = None
    phone: str | None = None


@dataclass(frozen=True)
class MeView:
    """The signed-in member's own record."""

    id: uuid.UUID
    display_name: str
    username: str
    email: str | None
    role: str | None
    department: str
    avatar: Avatar
    desk_slot: int | None
    joined_at: dt.datetime
    is_admin: bool
    must_change_password: bool
    section: str | None
    student_code: str | None
    phone: str | None
    profile_completed: bool
    last_seen_at: dt.datetime | None = None
    is_online: bool = False
    avatar_config: dict[str, Any] | None = None


def presence_of(member: Member) -> bool:
    """Online if seen within ONLINE_WINDOW_SECONDS; never seen means offline, not a guess."""
    from .config import get_settings

    if member.last_seen_at is None:
        return False
    age = (dt.datetime.now(dt.timezone.utc) - member.last_seen_at).total_seconds()
    return age <= get_settings().online_window_seconds


def public_view_of(member: Member) -> MemberView:
    return MemberView(
        id=member.id,
        display_name=member.display_name,
        username=member.username,
        role=member.role,
        department=member.department,
        avatar=member.avatar,
        desk_slot=member.desk_slot,
        joined_at=member.joined_at,
        is_admin=member.is_admin,
        section=member.section,
        last_seen_at=member.last_seen_at,
        is_online=presence_of(member),
        avatar_config=member.avatar_config,
    )


def admin_view_of(member: Member) -> MemberAdminView:
    return MemberAdminView(
        id=member.id,
        display_name=member.display_name,
        username=member.username,
        role=member.role,
        department=member.department,
        avatar=member.avatar,
        desk_slot=member.desk_slot,
        joined_at=member.joined_at,
        is_admin=member.is_admin,
        section=member.section,
        email=member.email,
        must_change_password=member.must_change_password,
        profile_completed=member.profile_completed,
        student_code=member.student_code,
        phone=member.phone,
        last_seen_at=member.last_seen_at,
        is_online=presence_of(member),
        avatar_config=member.avatar_config,
    )


def self_view_of(member: Member) -> MeView:
    return MeView(
        id=member.id,
        display_name=member.display_name,
        username=member.username,
        email=member.email,
        role=member.role,
        department=member.department,
        avatar=member.avatar,
        desk_slot=member.desk_slot,
        joined_at=member.joined_at,
        is_admin=member.is_admin,
        must_change_password=member.must_change_password,
        section=member.section,
        student_code=member.student_code,
        phone=member.phone,
        profile_completed=member.profile_completed,
        last_seen_at=member.last_seen_at,
        is_online=presence_of(member),
        avatar_config=member.avatar_config,
    )


@dataclass(frozen=True)
class Credentials:
    member: Member
    password_hash: str


@dataclass(frozen=True)
class ReactionGroup:
    emoji: str
    count: int
    member_ids: tuple[uuid.UUID, ...]
    by_me: bool


@dataclass(frozen=True)
class Post:
    id: uuid.UUID
    text: str
    color: PostColor
    created_at: dt.datetime
    updated_at: dt.datetime
    author: MemberSummary
    reactions: tuple[ReactionGroup, ...] = ()

    @property
    def reaction_total(self) -> int:
        return sum(group.count for group in self.reactions)


@dataclass(frozen=True)
class BoardSummary:
    unseen_posts: int
    total_posts: int
    last_seen_at: dt.datetime | None
    latest_post_at: dt.datetime | None


@dataclass(frozen=True)
class Task:
    id: uuid.UUID
    title: str
    description: str | None
    assignee: MemberSummary
    assignee_id: uuid.UUID
    creator: MemberSummary
    created_by: uuid.UUID
    due_at: dt.datetime | None
    status: TaskStatus
    created_at: dt.datetime
    updated_at: dt.datetime
    submission_count: int = 0
    deleted_at: dt.datetime | None = None

    @property
    def is_overdue(self) -> bool:
        return (
            self.due_at is not None
            and self.status is TaskStatus.ASSIGNED
            and self.due_at < dt.datetime.now(dt.timezone.utc)
        )


@dataclass(frozen=True)
class Submission:
    id: uuid.UUID
    task_id: uuid.UUID
    member_id: uuid.UUID
    text: str | None
    file_path: str | None
    file_name: str | None
    file_size: int | None
    mime_type: str | None
    created_at: dt.datetime

    @property
    def file_url(self) -> str | None:
        return f"/api/files/{self.file_path}" if self.file_path else None


@dataclass(frozen=True)
class Meeting:
    id: uuid.UUID
    kind: MeetingKind
    with_member: MemberSummary | None
    created_by: uuid.UUID
    task_id: uuid.UUID | None
    task_title: str | None
    scheduled_at: dt.datetime
    status: MeetingStatus
    notes: str | None
    created_at: dt.datetime


@dataclass(frozen=True)
class Room:
    id: uuid.UUID
    name: str
    kind: RoomKind
    last_message_at: dt.datetime | None
    last_message_preview: str | None
    last_message_kind: MessageKind | None
    last_read_seq: int
    unread_count: int


@dataclass(frozen=True)
class Message:
    id: uuid.UUID
    room_id: uuid.UUID
    seq: int
    author: MemberSummary
    body: str | None
    kind: MessageKind
    file_path: str | None
    file_size: int | None
    mime_type: str | None
    duration_ms: int | None
    created_at: dt.datetime
    edited_at: dt.datetime | None = None
    deleted_at: dt.datetime | None = None

    @property
    def file_url(self) -> str | None:
        return f"/api/files/{self.file_path}" if self.file_path else None


@dataclass(frozen=True)
class RoomPosition:
    """Where a member is standing in a room, as of their last report."""

    room_id: uuid.UUID
    member: MemberSummary
    x: float
    z: float
    heading: float
    updated_at: dt.datetime


@dataclass(frozen=True)
class ActivityEntry:
    member: MemberSummary
    role: str | None
    department: str
    last_seen_at: dt.datetime | None
    is_online: bool
    days_inactive: float | None


@dataclass(frozen=True)
class ActivityOverview:
    members: list[ActivityEntry]
    online_count: int
    inactive_count: int
    inactive_days: int


@dataclass(frozen=True)
class Standup:
    """One member's three lines for one day.

    The member is carried as a summary so a leader's inbox can show a name
    without a second lookup, and member_id stays separate so it can be compared
    against the caller without going through the summary.
    """

    id: uuid.UUID
    member: MemberSummary
    member_id: uuid.UUID
    day: dt.date
    working: str
    blocking: str
    finished: str
    created_at: dt.datetime
    updated_at: dt.datetime


@dataclass(frozen=True)
class LoginResult:
    token: str
    member: Member
    away_notice: AwayNotice | None


@dataclass(frozen=True)
class AwayNotice:
    """Returned when a member opens the app after a long absence."""

    days_away: float
    threshold_days: int
