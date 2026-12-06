"""First-run setup: the leader's account and the default rooms.

Runs at startup and is safe to run repeatedly.
"""

from __future__ import annotations

import logging

from . import db, security
from .config import Settings
from .models import RoomKind
from .repositories import members as members_repo
from .repositories import rooms as rooms_repo

log = logging.getLogger(__name__)

DEFAULT_CHAT_ROOM = "Team Lounge"
DEFAULT_UPLOAD_ROOM = "Shared Files"


def run(settings: Settings) -> None:
    seed_admin(settings)
    ensure_default_rooms()


def seed_admin(settings: Settings) -> None:
    if not settings.admin_username or not settings.admin_password:
        log.warning("ADMIN_USERNAME/ADMIN_PASSWORD are not set: no admin account was seeded")
        return

    with db.session() as cur:
        if members_repo.find_credentials(cur, settings.admin_username) is not None:
            return
        if members_repo.username_taken(cur, settings.admin_username):
            return
        member = members_repo.create(
            cur,
            display_name=settings.admin_display_name,
            username=settings.admin_username,
            password_hash=security.hash_password(settings.admin_password),
            must_change_password=True,
            email=None,
            role="Team Lead",
            department=None,
            avatar={},
            desk_slot=members_repo.next_free_desk_slot(cur),
            is_admin=True,
        )
    log.info("seeded admin account '%s' (must change password on first login)", member.username)


def ensure_default_rooms() -> None:
    with db.session() as cur:
        if rooms_repo.find_by_name(cur, DEFAULT_CHAT_ROOM) is None:
            rooms_repo.create(cur, name=DEFAULT_CHAT_ROOM, kind=RoomKind.CHAT)
            log.info("created room '%s'", DEFAULT_CHAT_ROOM)
        if rooms_repo.find_by_name(cur, DEFAULT_UPLOAD_ROOM) is None:
            rooms_repo.create(cur, name=DEFAULT_UPLOAD_ROOM, kind=RoomKind.UPLOAD)
            log.info("created room '%s'", DEFAULT_UPLOAD_ROOM)
