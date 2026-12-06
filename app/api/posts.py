from __future__ import annotations

import datetime as dt
import uuid

from fastapi import APIRouter, Query, status

from ..schemas import Emoji, PostCreateIn, PostListOut, PostOut
from ..services import posts as posts_service
from .deps import ReadyMember

router = APIRouter(prefix="/api", tags=["posts"])


@router.get("/posts", response_model=PostListOut, summary="Board feed, newest first")
def list_posts(
    member: ReadyMember,
    limit: int = Query(default=30, ge=1, le=100),
    before: dt.datetime | None = Query(
        default=None, description="created_at cursor from a previous page"
    ),
) -> PostListOut:
    if before is not None and before.tzinfo is None:
        before = before.replace(tzinfo=dt.timezone.utc)
    posts, next_cursor = posts_service.list_posts(member, limit, before)
    return PostListOut(
        posts=[PostOut.model_validate(post) for post in posts], next_cursor=next_cursor
    )


@router.post(
    "/posts",
    response_model=PostOut,
    status_code=status.HTTP_201_CREATED,
    summary="Post to the board",
)
def create_post(payload: PostCreateIn, member: ReadyMember) -> PostOut:
    return PostOut.model_validate(posts_service.create_post(member, payload))


@router.delete(
    "/posts/{post_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete your own post (admins can delete any)",
)
def delete_post(post_id: uuid.UUID, member: ReadyMember) -> None:
    posts_service.delete_post(member, post_id)


@router.put(
    "/posts/{post_id}/reactions/{emoji}",
    response_model=PostOut,
    summary="Add a reaction (idempotent)",
)
def add_reaction(post_id: uuid.UUID, emoji: Emoji, member: ReadyMember) -> PostOut:
    return PostOut.model_validate(posts_service.add_reaction(member, post_id, emoji))


@router.delete(
    "/posts/{post_id}/reactions/{emoji}", response_model=PostOut, summary="Remove a reaction"
)
def remove_reaction(post_id: uuid.UUID, emoji: Emoji, member: ReadyMember) -> PostOut:
    return PostOut.model_validate(posts_service.remove_reaction(member, post_id, emoji))
