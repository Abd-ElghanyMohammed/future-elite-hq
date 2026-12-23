from __future__ import annotations

import uuid

from .. import avatar_config, db, security
from ..errors import ConflictError, ForbiddenError, NotFoundError, ValidationError
from ..models import (
    Member,
    MemberAdminView,
    MemberView,
    MeView,
    admin_view_of,
    public_view_of,
    self_view_of,
)
from ..repositories import members as members_repo
from ..schemas import MemberCreateIn, MemberUpdateIn, MeUpdateIn, PasswordChangeIn, ProfileUpdateIn

MIN_PASSWORD_LENGTH = 10


def list_members(viewer: Member) -> list[MemberView] | list[MemberAdminView]:
    """Roster. Admins get the admin shape; everyone else the public shape."""
    with db.session() as cur:
        members = members_repo.list_active(cur)
    if viewer.is_admin:
        return [admin_view_of(member) for member in members]
    return [public_view_of(member) for member in members]


def get_member_for_admin(member_id: uuid.UUID) -> MemberAdminView:
    with db.session() as cur:
        member = members_repo.find_by_id(cur, member_id)
    if member is None:
        raise NotFoundError("Member not found")
    return admin_view_of(member)


def get_me(member: Member) -> MeView:
    return self_view_of(member)


def get_avatar_config(member: Member) -> dict[str, object] | None:
    """The signed-in member's own config, or None when they never saved one."""
    return member.avatar_config


def set_avatar_config(member: Member, payload: object) -> dict[str, object]:
    """Validate and store the signed-in member's config.

    Validation happens here, before the write, so a bad id is refused with a
    field name and never reaches the column.
    """
    config = avatar_config.normalise(payload)
    with db.session() as cur:
        updated = members_repo.set_avatar_config(cur, member.id, config)
    if updated is None:
        raise NotFoundError("Member not found")
    return updated.avatar_config or config


def get_member_avatar_config(actor: Member, member_id: uuid.UUID) -> dict[str, object] | None:
    """One member's config, for a leader. Everyone else may only read their own."""
    if not actor.is_admin:
        raise ForbiddenError("Only a leader can read another member's avatar")
    with db.session() as cur:
        target = members_repo.find_by_id(cur, member_id)
    if target is None:
        raise NotFoundError("Member not found")
    return target.avatar_config


def update_profile(member: Member, payload: ProfileUpdateIn) -> MeView:
    with db.session() as cur:
        if members_repo.student_code_taken(cur, payload.student_code, exclude_id=member.id):
            raise ConflictError("That student code is already registered")
        if (
            payload.username
            and payload.username != member.username
            and members_repo.username_taken(cur, payload.username, exclude_id=member.id)
        ):
            raise ConflictError(f"Username '{payload.username}' is already taken")
        updated = members_repo.set_profile(
            cur,
            member.id,
            display_name=payload.display_name,
            student_code=payload.student_code,
            phone=payload.phone,
            section=payload.section,
            username=payload.username,
        )
    if updated is None:
        raise NotFoundError("Member not found")
    return self_view_of(updated)


def create_member(actor: Member, payload: MemberCreateIn) -> tuple[Member, str]:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    password = security.generate_password()
    with db.session() as cur:
        if members_repo.username_taken(cur, payload.username):
            raise ConflictError(f"Username '{payload.username}' is already taken")
        desk_slot = payload.desk_slot
        if desk_slot is None:
            desk_slot = members_repo.next_free_desk_slot(cur)
        elif members_repo.desk_slot_taken(cur, desk_slot):
            raise ConflictError(f"Desk {desk_slot} is already taken")

        member = members_repo.create(
            cur,
            display_name=payload.display_name,
            username=payload.username,
            password_hash=security.hash_password(password),
            must_change_password=True,
            email=payload.email,
            role=payload.role,
            avatar=payload.avatar or {},
            desk_slot=desk_slot,
            is_admin=payload.is_admin,
            section=payload.section,
        )
    return member, password


def _refuse_losing_last_admin(actor: Member, target: Member, make_admin: bool | None, cur) -> None:
    """Refuse a change that would leave the team with no admin.

    A demotion is only safe when another active admin remains afterwards, so the
    actor cannot strip their own access (or the last admin's) and lock the team out.
    """
    if make_admin is not False or not target.is_admin:
        return
    remaining = members_repo.count_active_admins(cur) - 1
    if remaining >= 1:
        return
    if actor.id == target.id:
        raise ConflictError("You cannot remove your own admin access while you are the only admin")
    raise ConflictError("The team needs at least one admin")


def update_member(actor: Member, member_id: uuid.UUID, payload: MemberUpdateIn) -> Member:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    fields = payload.model_dump(exclude_unset=True)
    if not fields:
        raise ValidationError("No fields to update")

    with db.session() as cur:
        target = members_repo.find_by_id(cur, member_id)
        if target is None:
            raise NotFoundError("Member not found")

        if "is_admin" in fields:
            members_repo.lock_admin_guard(cur)
            _refuse_losing_last_admin(actor, target, fields["is_admin"], cur)

        new_username = fields.get("username")
        if (
            new_username
            and new_username != target.username
            and members_repo.username_taken(cur, new_username, exclude_id=member_id)
        ):
            raise ConflictError(f"Username '{new_username}' is already taken")

        new_desk = fields.get("desk_slot")
        if new_desk is not None and members_repo.desk_slot_taken(
            cur, new_desk, exclude_id=member_id
        ):
            raise ConflictError(f"Desk {new_desk} is already taken")

        new_code = fields.get("student_code")
        if new_code is not None and members_repo.student_code_taken(
            cur, new_code, exclude_id=member_id
        ):
            raise ConflictError("That student code is already registered")

        updated = members_repo.update(cur, member_id, fields)
    if updated is None:
        raise NotFoundError("Member not found")
    return updated


def delete_member(actor: Member, member_id: uuid.UUID) -> None:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")
    if actor.id == member_id:
        raise ForbiddenError("You cannot remove your own account")

    with db.session() as cur:
        members_repo.lock_admin_guard(cur)
        target = members_repo.find_by_id(cur, member_id)
        if target is None:
            raise NotFoundError("Member not found")
        if target.is_admin and members_repo.count_active_admins(cur) <= 1:
            raise ConflictError("The team needs at least one admin")
        members_repo.soft_delete(cur, member_id)


def reset_password(actor: Member, member_id: uuid.UUID) -> tuple[Member, str]:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")

    password = security.generate_password()
    with db.session() as cur:
        member = members_repo.set_password(
            cur, member_id, security.hash_password(password), must_change_password=True
        )
    if member is None:
        raise NotFoundError("Member not found")
    return member, password


def update_me(member: Member, payload: MeUpdateIn) -> Member:
    fields = payload.model_dump(exclude_unset=True)
    if not fields:
        raise ValidationError("No fields to update")

    with db.session() as cur:
        new_username = fields.get("username")
        if (
            new_username
            and new_username != member.username
            and members_repo.username_taken(cur, new_username, exclude_id=member.id)
        ):
            raise ConflictError(f"Username '{new_username}' is already taken")

        updated = members_repo.update(
            cur, member.id, {key: value for key, value in fields.items() if key == "username"}
        )
        if fields.get("avatar") is not None:
            updated = members_repo.set_avatar(cur, member.id, fields["avatar"])
    if updated is None:
        raise NotFoundError("Member not found")
    return updated


def change_password(member: Member, payload: PasswordChangeIn) -> None:
    if len(payload.new_password) < MIN_PASSWORD_LENGTH:
        raise ValidationError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")
    if payload.new_password == payload.current_password:
        raise ValidationError("New password must be different from the current one")

    with db.session() as cur:
        stored = members_repo.password_hash_of(cur, member.id)
        if stored is None:
            raise NotFoundError("Member not found")
        if not security.verify_password(stored, payload.current_password):
            raise ForbiddenError("Current password is incorrect")
        members_repo.set_password(
            cur,
            member.id,
            security.hash_password(payload.new_password),
            must_change_password=False,
        )
