from __future__ import annotations

import uuid

from psycopg2.extras import RealDictCursor

from ..models import BoardSummary


def summary(cur: RealDictCursor, member_id: uuid.UUID) -> BoardSummary:
    cur.execute(
        """
        SELECT
            (SELECT count(*) FROM posts WHERE deleted_at IS NULL) AS total_posts,
            (SELECT max(created_at) FROM posts WHERE deleted_at IS NULL) AS latest_post_at,
            (SELECT max(seen_at) FROM board_seen WHERE member_id = %(member_id)s) AS last_seen_at,
            (
                SELECT count(*) FROM posts p
                WHERE p.deleted_at IS NULL
                  AND p.author_id <> %(member_id)s
                  AND NOT EXISTS (
                      SELECT 1 FROM board_seen bs
                      WHERE bs.member_id = %(member_id)s AND bs.post_id = p.id
                  )
            ) AS unseen_posts
        """,
        {"member_id": member_id},
    )
    row = cur.fetchone()
    return BoardSummary(
        unseen_posts=int(row["unseen_posts"]),
        total_posts=int(row["total_posts"]),
        last_seen_at=row["last_seen_at"],
        latest_post_at=row["latest_post_at"],
    )


def mark_all_seen(cur: RealDictCursor, member_id: uuid.UUID) -> int:
    cur.execute(
        """
        INSERT INTO board_seen (member_id, post_id, seen_at)
        SELECT %s, p.id, now() FROM posts p WHERE p.deleted_at IS NULL
        ON CONFLICT (member_id, post_id) DO UPDATE SET seen_at = now()
        """,
        (member_id,),
    )
    return cur.rowcount


def mark_seen(cur: RealDictCursor, member_id: uuid.UUID, post_id: uuid.UUID) -> bool:
    cur.execute("SELECT 1 FROM posts WHERE id = %s AND deleted_at IS NULL", (post_id,))
    if cur.fetchone() is None:
        return False
    cur.execute(
        """
        INSERT INTO board_seen (member_id, post_id, seen_at) VALUES (%s, %s, now())
        ON CONFLICT (member_id, post_id) DO UPDATE SET seen_at = now()
        """,
        (member_id, post_id),
    )
    return True


def last_seen_at(cur: RealDictCursor, member_id: uuid.UUID):
    cur.execute("SELECT max(seen_at) AS seen_at FROM board_seen WHERE member_id = %s", (member_id,))
    row = cur.fetchone()
    return row["seen_at"] if row else None
