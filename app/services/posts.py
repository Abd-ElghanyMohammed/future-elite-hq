from __future__ import annotations

import datetime as dt
import uuid

from .. import db
from ..errors import ForbiddenError, NotFoundError, ValidationError
from ..models import PostColor, EMOJIS, Member, Post
from ..repositories import posts as posts_repo
from ..schemas import PostCreateIn


def _next_cursor(posts: list[Post], limit: int) -> str | None:
    if len(posts) < limit:
        return None
    oldest = posts[-1].created_at.astimezone(dt.timezone.utc)
    return oldest.isoformat().replace("+00:00", "Z")


def list_posts(
    viewer: Member, limit: int, before: dt.datetime | None
) -> tuple[list[Post], str | None]:
    with db.session() as cur:
        posts = posts_repo.list_posts(cur, viewer.id, limit=limit, before=before)
    return posts, _next_cursor(posts, limit)


def create_post(viewer: Member, payload: PostCreateIn) -> Post:
    """Write a note to the board.

    The colour is the message: green is an ordinary note anyone may write, and
    yellow or red tells the whole team that something matters, so only the team
    leader writes those. The rule is enforced here and not only in the browser,
    because a member with the API in front of them can send any colour they
    like - the client is not the place to keep a rule.
    """
    if payload.color is not PostColor.NORMAL and not viewer.is_admin:
        raise ForbiddenError("Only the team leader can post an important or urgent note")
    with db.session() as cur:
        post_id = posts_repo.create(cur, viewer.id, payload.text, payload.color)
        post = posts_repo.get_post(cur, post_id, viewer.id)
    if post is None:  # pragma: no cover - the row was just written
        raise NotFoundError("Post not found")
    return post


def delete_post(viewer: Member, post_id: uuid.UUID) -> None:
    with db.session() as cur:
        post = posts_repo.get_post(cur, post_id, viewer.id)
        if post is None:
            raise NotFoundError("Post not found")
        if post.author.id != viewer.id and not viewer.is_admin:
            raise ForbiddenError("You can only delete your own posts")
        posts_repo.soft_delete(cur, post_id)


def add_reaction(viewer: Member, post_id: uuid.UUID, emoji: str) -> Post:
    if emoji not in EMOJIS:
        raise ValidationError(f"Unsupported reaction; use one of {', '.join(EMOJIS)}")
    with db.session() as cur:
        if posts_repo.get_post(cur, post_id, viewer.id) is None:
            raise NotFoundError("Post not found")
        posts_repo.add_reaction(cur, post_id, viewer.id, emoji)
        post = posts_repo.get_post(cur, post_id, viewer.id)
    if post is None:  # pragma: no cover
        raise NotFoundError("Post not found")
    return post


def remove_reaction(viewer: Member, post_id: uuid.UUID, emoji: str) -> Post:
    if emoji not in EMOJIS:
        raise ValidationError(f"Unsupported reaction; use one of {', '.join(EMOJIS)}")
    with db.session() as cur:
        if posts_repo.get_post(cur, post_id, viewer.id) is None:
            raise NotFoundError("Post not found")
        posts_repo.remove_reaction(cur, post_id, viewer.id, emoji)
        post = posts_repo.get_post(cur, post_id, viewer.id)
    if post is None:  # pragma: no cover
        raise NotFoundError("Post not found")
    return post
