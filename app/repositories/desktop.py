"""Rows for the desk computer: one member's files, and their computer settings."""

from __future__ import annotations

import uuid

from psycopg2.extras import RealDictCursor

COLUMNS = "id, member_id, file_name, mime_type, byte_size, storage_key, created_at"


def list_for_member(cur: RealDictCursor, member_id: uuid.UUID) -> list[dict]:
    cur.execute(
        f"SELECT {COLUMNS} FROM desktop_files WHERE member_id = %s ORDER BY created_at DESC",
        (member_id,),
    )
    return cur.fetchall()


def get(cur: RealDictCursor, file_id: uuid.UUID) -> dict | None:
    cur.execute(f"SELECT {COLUMNS} FROM desktop_files WHERE id = %s", (file_id,))
    return cur.fetchone()


def create(cur: RealDictCursor, *, member_id, file_name, mime_type, byte_size, storage_key) -> dict:
    cur.execute(
        f"""
        INSERT INTO desktop_files (member_id, file_name, mime_type, byte_size, storage_key)
        VALUES (%s, %s, %s, %s, %s)
        RETURNING {COLUMNS}
        """,
        (member_id, file_name, mime_type, byte_size, storage_key),
    )
    return cur.fetchone()


def delete(cur: RealDictCursor, file_id: uuid.UUID) -> None:
    cur.execute("DELETE FROM desktop_files WHERE id = %s", (file_id,))


def total_bytes(cur: RealDictCursor, member_id: uuid.UUID) -> int:
    cur.execute(
        "SELECT coalesce(sum(byte_size), 0) AS used FROM desktop_files WHERE member_id = %s",
        (member_id,),
    )
    return int(cur.fetchone()["used"])


def computer(cur: RealDictCursor, member_id: uuid.UUID) -> dict:
    cur.execute(
        "SELECT computer_name, computer_password_hash FROM members WHERE id = %s", (member_id,)
    )
    return cur.fetchone() or {}


def set_computer(cur: RealDictCursor, member_id: uuid.UUID, *, name=None, password_hash=None) -> None:
    if name is not None:
        cur.execute("UPDATE members SET computer_name = %s WHERE id = %s", (name, member_id))
    if password_hash is not None:
        cur.execute(
            "UPDATE members SET computer_password_hash = %s WHERE id = %s",
            (password_hash, member_id),
        )
