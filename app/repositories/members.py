from __future__ import annotations

import datetime
import uuid
from typing import Any

from psycopg2.extras import Json, RealDictCursor

from ..constants import DEPARTMENT
from ..models import Credentials, Member

COLUMNS = (
    "id, display_name, username, email, role, department, avatar, desk_slot, "
    "joined_at, is_admin, must_change_password, section, student_code, phone, "
    "profile_completed, last_seen_at, token_version, avatar_config"
)
# department is deliberately absent: it is fixed for the whole team and is only
# written on insert, from the constant.
UPDATABLE = (
    "username",
    "is_admin",
    "email",
    "role",
    "desk_slot",
    "display_name",
    "student_code",
    "phone",
    "section",
)


def _to_member(row: dict) -> Member:
    return Member(
        id=row["id"],
        display_name=row["display_name"],
        username=row["username"],
        email=row["email"],
        role=row["role"],
        department=row["department"],
        avatar=row["avatar"] or {},
        desk_slot=row["desk_slot"],
        joined_at=row["joined_at"],
        is_admin=row["is_admin"],
        must_change_password=row["must_change_password"],
        section=row["section"],
        student_code=row["student_code"],
        phone=row["phone"],
        profile_completed=row["profile_completed"],
        last_seen_at=row["last_seen_at"],
        token_version=int(row["token_version"]),
        avatar_config=row.get("avatar_config") or None,
    )


def find_credentials(cur: RealDictCursor, username: str) -> Credentials | None:
    cur.execute(
        f"SELECT {COLUMNS}, password_hash FROM members "
        "WHERE username = %s AND deleted_at IS NULL",
        (username,),
    )
    row = cur.fetchone()
    if row is None:
        return None
    return Credentials(member=_to_member(row), password_hash=row["password_hash"])


def find_by_id(cur: RealDictCursor, member_id: uuid.UUID) -> Member | None:
    cur.execute(
        f"SELECT {COLUMNS} FROM members WHERE id = %s AND deleted_at IS NULL",
        (member_id,),
    )
    row = cur.fetchone()
    return _to_member(row) if row else None


def list_active(cur: RealDictCursor) -> list[Member]:
    cur.execute(
        f"SELECT {COLUMNS} FROM members WHERE deleted_at IS NULL ORDER BY display_name, username"
    )
    return [_to_member(row) for row in cur.fetchall()]


def create(
    cur: RealDictCursor,
    *,
    display_name: str,
    username: str,
    password_hash: str,
    must_change_password: bool,
    email: str | None,
    role: str | None,
    avatar: dict[str, Any],
    desk_slot: int | None,
    is_admin: bool,
    section: str | None = None,
) -> Member:
    cur.execute(
        f"""
        INSERT INTO members
            (display_name, username, password_hash, must_change_password, email, role,
             department, avatar, desk_slot, is_admin, section)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING {COLUMNS}
        """,
        (
            display_name,
            username,
            password_hash,
            must_change_password,
            email,
            role,
            DEPARTMENT,
            Json(avatar or {}),
            desk_slot,
            is_admin,
            section,
        ),
    )
    return _to_member(cur.fetchone())


def update(cur: RealDictCursor, member_id: uuid.UUID, fields: dict[str, Any]) -> Member | None:
    assignments = [f"{name} = %s" for name in UPDATABLE if name in fields]
    if not assignments:
        return find_by_id(cur, member_id)
    values = [fields[name] for name in UPDATABLE if name in fields]
    cur.execute(
        f"UPDATE members SET {', '.join(assignments)} WHERE id = %s AND deleted_at IS NULL "
        f"RETURNING {COLUMNS}",
        (*values, member_id),
    )
    row = cur.fetchone()
    return _to_member(row) if row else None


def set_avatar_config(
    cur: RealDictCursor, member_id: uuid.UUID, config: dict[str, Any] | None
) -> Member | None:
    """Store the avatar editor's config. None clears it back to "never saved"."""
    cur.execute(
        f"UPDATE members SET avatar_config = %s WHERE id = %s AND deleted_at IS NULL "
        f"RETURNING {COLUMNS}",
        (Json(config) if config is not None else None, member_id),
    )
    row = cur.fetchone()
    return _to_member(row) if row else None


def set_avatar(cur: RealDictCursor, member_id: uuid.UUID, avatar: dict[str, Any]) -> Member | None:
    cur.execute(
        f"UPDATE members SET avatar = %s WHERE id = %s AND deleted_at IS NULL RETURNING {COLUMNS}",
        (Json(avatar), member_id),
    )
    row = cur.fetchone()
    return _to_member(row) if row else None


def set_password(
    cur: RealDictCursor,
    member_id: uuid.UUID,
    password_hash: str,
    must_change_password: bool,
) -> Member | None:
    """Set a password and revoke every token issued before it.

    Bumping token_version here covers both paths that change a password: the
    member's own change and an admin reset. Whatever token was in the browser is
    dead the moment this commits, which is the point of the column.
    """
    cur.execute(
        f"""
        UPDATE members
        SET password_hash = %s,
            must_change_password = %s,
            token_version = token_version + 1
        WHERE id = %s AND deleted_at IS NULL
        RETURNING {COLUMNS}
        """,
        (password_hash, must_change_password, member_id),
    )
    row = cur.fetchone()
    return _to_member(row) if row else None


def bump_token_version(cur: RealDictCursor, member_id: uuid.UUID) -> bool:
    """Revoke every token issued for this member so far.

    Signing out is a real revocation: the token in the browser carries the
    version it was minted with, so incrementing the column makes every copy of
    that token (including one already copied elsewhere) fail the version check
    in the dependency. Returns False when the member no longer exists.
    """
    cur.execute(
        "UPDATE members SET token_version = token_version + 1 "
        "WHERE id = %s AND deleted_at IS NULL RETURNING id",
        (member_id,),
    )
    return cur.fetchone() is not None


def touch_last_seen(
    cur: RealDictCursor, member_id: uuid.UUID, when: datetime | None = None
) -> None:
    cur.execute(
        "UPDATE members SET last_seen_at = COALESCE(%s, now()) WHERE id = %s", (when, member_id)
    )


def set_profile(
    cur: RealDictCursor,
    member_id: uuid.UUID,
    *,
    display_name: str | None,
    student_code: str,
    phone: str,
    section: str,
    username: str | None = None,
) -> Member | None:
    cur.execute(
        f"""
        UPDATE members
        SET student_code = %s,
            phone = %s,
            section = %s,
            display_name = COALESCE(%s, display_name),
            username = COALESCE(%s, username),
            profile_completed = true
        WHERE id = %s AND deleted_at IS NULL
        RETURNING {COLUMNS}
        """,
        (student_code, phone, section, display_name, username, member_id),
    )
    row = cur.fetchone()
    return _to_member(row) if row else None


def student_code_taken(
    cur: RealDictCursor, student_code: str, exclude_id: uuid.UUID | None = None
) -> bool:
    cur.execute(
        "SELECT 1 FROM members WHERE student_code = %s AND deleted_at IS NULL "
        "AND (%s::uuid IS NULL OR id <> %s::uuid) LIMIT 1",
        (student_code, exclude_id, exclude_id),
    )
    return cur.fetchone() is not None


def password_hash_of(cur: RealDictCursor, member_id: uuid.UUID) -> str | None:
    cur.execute(
        "SELECT password_hash FROM members WHERE id = %s AND deleted_at IS NULL", (member_id,)
    )
    row = cur.fetchone()
    return row["password_hash"] if row else None


def soft_delete(cur: RealDictCursor, member_id: uuid.UUID) -> bool:
    cur.execute(
        "UPDATE members SET deleted_at = now() WHERE id = %s AND deleted_at IS NULL", (member_id,)
    )
    return cur.rowcount == 1


def username_taken(cur: RealDictCursor, username: str, exclude_id: uuid.UUID | None = None) -> bool:
    cur.execute(
        "SELECT 1 FROM members WHERE username = %s AND deleted_at IS NULL "
        "AND (%s::uuid IS NULL OR id <> %s::uuid) LIMIT 1",
        (username, exclude_id, exclude_id),
    )
    return cur.fetchone() is not None


def desk_slot_taken(
    cur: RealDictCursor, desk_slot: int, exclude_id: uuid.UUID | None = None
) -> bool:
    cur.execute(
        "SELECT 1 FROM members WHERE desk_slot = %s AND deleted_at IS NULL "
        "AND (%s::uuid IS NULL OR id <> %s::uuid) LIMIT 1",
        (desk_slot, exclude_id, exclude_id),
    )
    return cur.fetchone() is not None


def next_free_desk_slot(cur: RealDictCursor) -> int:
    cur.execute("""
        SELECT g.slot
        FROM generate_series(1, 500) AS g(slot)
        WHERE NOT EXISTS (
            SELECT 1 FROM members m
            WHERE m.desk_slot = g.slot AND m.deleted_at IS NULL
        )
        ORDER BY g.slot
        LIMIT 1
        """)
    row = cur.fetchone()
    return int(row["slot"]) if row else 500


def lock_admin_guard(cur: RealDictCursor) -> None:
    """Serialise admin-count decisions so two removals cannot both see two admins."""
    cur.execute("SELECT pg_advisory_xact_lock(hashtext('members:admin_guard'))")


def count_active_admins(cur: RealDictCursor) -> int:
    cur.execute("SELECT count(*) AS n FROM members WHERE is_admin AND deleted_at IS NULL")
    return int(cur.fetchone()["n"])
