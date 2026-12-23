from __future__ import annotations

import uuid

from psycopg2.extras import RealDictCursor

from ..models import Submission

COLUMNS = "id, task_id, member_id, text, file_path, file_name, file_size, mime_type, created_at"


def _to_submission(row: dict) -> Submission:
    return Submission(
        id=row["id"],
        task_id=row["task_id"],
        member_id=row["member_id"],
        text=row["text"],
        file_path=row["file_path"],
        file_name=row["file_name"],
        file_size=row["file_size"],
        mime_type=row["mime_type"],
        created_at=row["created_at"],
    )


def create(
    cur: RealDictCursor,
    *,
    task_id: uuid.UUID,
    member_id: uuid.UUID,
    text: str | None,
    file_path: str | None,
    file_name: str | None,
    file_size: int | None,
    mime_type: str | None,
) -> Submission:
    cur.execute(
        f"""
        INSERT INTO submissions
            (task_id, member_id, text, file_path, file_name, file_size, mime_type)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        RETURNING {COLUMNS}
        """,
        (task_id, member_id, text, file_path, file_name, file_size, mime_type),
    )
    return _to_submission(cur.fetchone())


def list_for_task(cur: RealDictCursor, task_id: uuid.UUID) -> list[Submission]:
    cur.execute(
        f"SELECT {COLUMNS} FROM submissions WHERE task_id = %s ORDER BY created_at DESC",
        (task_id,),
    )
    return [_to_submission(row) for row in cur.fetchall()]


def exists_for_task(cur: RealDictCursor, task_id: uuid.UUID) -> bool:
    cur.execute("SELECT 1 FROM submissions WHERE task_id = %s LIMIT 1", (task_id,))
    return cur.fetchone() is not None


def find_by_file_path(cur: RealDictCursor, file_path: str) -> Submission | None:
    cur.execute(f"SELECT {COLUMNS} FROM submissions WHERE file_path = %s", (file_path,))
    row = cur.fetchone()
    return _to_submission(row) if row else None
