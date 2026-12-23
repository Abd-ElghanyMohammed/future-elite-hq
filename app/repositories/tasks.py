from __future__ import annotations

import uuid
from typing import Any

from psycopg2.extras import RealDictCursor

from ..models import MemberSummary, Task, TaskStatus

TASK_SELECT = """
SELECT t.id, t.title, t.description, t.assignee_id, t.created_by, t.due_at, t.status,
       t.created_at, t.updated_at, t.deleted_at,
       c.display_name AS creator_display_name,
       c.username AS creator_username,
       c.avatar AS creator_avatar,
       m.display_name AS assignee_display_name,
       m.username AS assignee_username,
       m.avatar AS assignee_avatar,
       (SELECT count(*) FROM submissions s WHERE s.task_id = t.id) AS submission_count
FROM tasks t
JOIN members m ON m.id = t.assignee_id
JOIN members c ON c.id = t.created_by
"""

UPDATABLE = ("title", "description", "assignee_id", "due_at", "status")


def _to_task(row: dict) -> Task:
    return Task(
        id=row["id"],
        title=row["title"],
        description=row["description"],
        assignee=MemberSummary(
            id=row["assignee_id"],
            display_name=row["assignee_display_name"],
            username=row["assignee_username"],
            avatar=row["assignee_avatar"] or {},
        ),
        assignee_id=row["assignee_id"],
        creator=MemberSummary(
            id=row["created_by"],
            display_name=row["creator_display_name"],
            username=row["creator_username"],
            avatar=row["creator_avatar"] or {},
        ),
        created_by=row["created_by"],
        due_at=row["due_at"],
        status=TaskStatus(row["status"]),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        submission_count=int(row["submission_count"] or 0),
        deleted_at=row["deleted_at"],
    )


def list_tasks(
    cur: RealDictCursor,
    *,
    assignee_id: uuid.UUID | None = None,
    status: TaskStatus | None = None,
    limit: int = 200,
    include_deleted: bool = False,
) -> list[Task]:
    # include_deleted only widens which rows are visible. The caller's filters are
    # always applied: build one WHERE list so the flag can never drop them.
    clauses = [
        "(%s::uuid IS NULL OR t.assignee_id = %s::uuid)",
        "(%s::text IS NULL OR t.status = %s::text)",
    ]
    if not include_deleted:
        clauses.insert(0, "t.deleted_at IS NULL")
    cur.execute(
        TASK_SELECT
        + " WHERE "
        + " AND ".join(clauses)
        + " ORDER BY t.due_at ASC NULLS LAST, t.created_at DESC LIMIT %s",
        (
            assignee_id,
            assignee_id,
            status.value if status else None,
            status.value if status else None,
            limit,
        ),
    )
    return [_to_task(row) for row in cur.fetchall()]


def get_task(
    cur: RealDictCursor, task_id: uuid.UUID, *, include_deleted: bool = False
) -> Task | None:
    """One task. A deleted one is invisible unless the caller asks for it."""
    hidden = "" if include_deleted else " AND t.deleted_at IS NULL"
    cur.execute(TASK_SELECT + " WHERE t.id = %s" + hidden, (task_id,))
    row = cur.fetchone()
    return _to_task(row) if row else None


def create(
    cur: RealDictCursor,
    *,
    title: str,
    description: str | None,
    assignee_id: uuid.UUID,
    created_by: uuid.UUID,
    due_at,
) -> uuid.UUID:
    cur.execute(
        """
        INSERT INTO tasks (title, description, assignee_id, created_by, due_at)
        VALUES (%s, %s, %s, %s, %s) RETURNING id
        """,
        (title, description, assignee_id, created_by, due_at),
    )
    return cur.fetchone()["id"]


def update(cur: RealDictCursor, task_id: uuid.UUID, fields: dict[str, Any]) -> None:
    assignments = [f"{name} = %s" for name in UPDATABLE if name in fields]
    if not assignments:
        return
    values = [fields[name] for name in UPDATABLE if name in fields]
    cur.execute(
        f"UPDATE tasks SET {', '.join(assignments)}, updated_at = now() WHERE id = %s",
        (*values, task_id),
    )


def soft_delete(cur: RealDictCursor, task_id: uuid.UUID) -> None:
    """Mark a task deleted. The row and its submissions stay as they are."""
    cur.execute(
        "UPDATE tasks SET deleted_at = now(), updated_at = now() WHERE id = %s",
        (task_id,),
    )


def restore(cur: RealDictCursor, task_id: uuid.UUID) -> None:
    """Clear the deleted mark so the task is listed again."""
    cur.execute(
        "UPDATE tasks SET deleted_at = NULL, updated_at = now() WHERE id = %s",
        (task_id,),
    )


def due_for_sweep(cur: RealDictCursor) -> list[dict]:
    cur.execute("""
        SELECT t.id, t.title, t.assignee_id, t.created_by, t.due_at
        FROM tasks t
        WHERE t.status = 'assigned'
          AND t.deleted_at IS NULL
          AND t.due_at IS NOT NULL
          AND t.due_at < now()
          AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.task_id = t.id)
        FOR UPDATE OF t SKIP LOCKED
        """)
    return [dict(row) for row in cur.fetchall()]


def mark_missed(cur: RealDictCursor, task_id: uuid.UUID) -> None:
    cur.execute("UPDATE tasks SET status = 'missed', updated_at = now() WHERE id = %s", (task_id,))
