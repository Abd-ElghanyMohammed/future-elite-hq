from __future__ import annotations

import datetime as dt
import uuid
from collections import defaultdict

from psycopg2.extras import RealDictCursor

from ..models import MemberSummary, Post, PostColor, ReactionGroup

POST_SELECT = """
SELECT p.id, p.text, p.color, p.created_at, p.updated_at,
       p.author_id, a.display_name AS author_display_name,
       a.username AS author_username, a.avatar AS author_avatar
FROM posts p
JOIN members a ON a.id = p.author_id AND a.deleted_at IS NULL
WHERE p.deleted_at IS NULL
"""


def _to_post(row: dict, reactions: tuple[ReactionGroup, ...]) -> Post:
    return Post(
        id=row["id"],
        text=row["text"],
        color=PostColor(row["color"]),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        author=MemberSummary(
            id=row["author_id"],
            display_name=row["author_display_name"],
            username=row["author_username"],
            avatar=row["author_avatar"] or {},
        ),
        reactions=reactions,
    )


def reactions_for(
    cur: RealDictCursor, post_ids: list[uuid.UUID], viewer_id: uuid.UUID
) -> dict[uuid.UUID, tuple[ReactionGroup, ...]]:
    if not post_ids:
        return {}
    cur.execute(
        "SELECT post_id, emoji, member_id FROM reactions "
        "WHERE post_id = ANY(%s) ORDER BY created_at, member_id",
        (post_ids,),
    )
    grouped: dict[uuid.UUID, dict[str, list[uuid.UUID]]] = defaultdict(lambda: defaultdict(list))
    for row in cur.fetchall():
        grouped[row["post_id"]][row["emoji"]].append(row["member_id"])

    result: dict[uuid.UUID, tuple[ReactionGroup, ...]] = {}
    for post_id, by_emoji in grouped.items():
        result[post_id] = tuple(
            ReactionGroup(
                emoji=emoji,
                count=len(members),
                member_ids=tuple(members),
                by_me=viewer_id in members,
            )
            for emoji, members in sorted(by_emoji.items())
        )
    return result


def list_posts(
    cur: RealDictCursor,
    viewer_id: uuid.UUID,
    limit: int,
    before: dt.datetime | None = None,
) -> list[Post]:
    cur.execute(
        POST_SELECT
        + " AND (%s::timestamptz IS NULL OR p.created_at < %s::timestamptz)"
        + " ORDER BY p.created_at DESC, p.id DESC LIMIT %s",
        (before, before, limit),
    )
    rows = cur.fetchall()
    reactions = reactions_for(cur, [row["id"] for row in rows], viewer_id)
    return [_to_post(row, reactions.get(row["id"], ())) for row in rows]


def get_post(cur: RealDictCursor, post_id: uuid.UUID, viewer_id: uuid.UUID) -> Post | None:
    cur.execute(POST_SELECT + " AND p.id = %s", (post_id,))
    row = cur.fetchone()
    if row is None:
        return None
    reactions = reactions_for(cur, [row["id"]], viewer_id)
    return _to_post(row, reactions.get(row["id"], ()))


def create(
    cur: RealDictCursor,
    author_id: uuid.UUID,
    text: str,
    color: PostColor = PostColor.NORMAL,
) -> uuid.UUID:
    cur.execute(
        "INSERT INTO posts (author_id, text, color) VALUES (%s, %s, %s) RETURNING id",
        (author_id, text, color.value),
    )
    return cur.fetchone()["id"]


def soft_delete(cur: RealDictCursor, post_id: uuid.UUID) -> bool:
    cur.execute(
        "UPDATE posts SET deleted_at = now(), updated_at = now() "
        "WHERE id = %s AND deleted_at IS NULL",
        (post_id,),
    )
    return cur.rowcount == 1


def add_reaction(cur: RealDictCursor, post_id: uuid.UUID, member_id: uuid.UUID, emoji: str) -> None:
    cur.execute(
        "INSERT INTO reactions (post_id, member_id, emoji) VALUES (%s, %s, %s) "
        "ON CONFLICT DO NOTHING",
        (post_id, member_id, emoji),
    )


def remove_reaction(
    cur: RealDictCursor, post_id: uuid.UUID, member_id: uuid.UUID, emoji: str
) -> bool:
    cur.execute(
        "DELETE FROM reactions WHERE post_id = %s AND member_id = %s AND emoji = %s",
        (post_id, member_id, emoji),
    )
    return cur.rowcount == 1
