from __future__ import annotations

import uuid
from typing import Any

from fastapi import APIRouter, status

from .. import avatar_config, ratelimit
from ..config import get_settings
from ..errors import ForbiddenError
from ..models import admin_view_of, self_view_of
from ..schemas import (
    AdminMemberListOut,
    AvatarConfigOut,
    MemberAdminOut,
    MemberCreatedOut,
    MemberCreateIn,
    MemberListOut,
    MemberPublicOut,
    MemberUpdateIn,
    MeOut,
    MeUpdateIn,
    PasswordChangeIn,
    PasswordResetOut,
    ProfileUpdateIn,
)
from ..services import members as members_service
from .deps import AdminMember, CurrentMember, ReadyMember

router = APIRouter(prefix="/api", tags=["members"])
admin_router = APIRouter(prefix="/api/admin/members", tags=["admin"])


@router.get(
    "/members",
    response_model=MemberListOut | AdminMemberListOut,
    summary="Team roster (admins receive the admin shape)",
)
def list_members(member: ReadyMember) -> MemberListOut | AdminMemberListOut:
    views = members_service.list_members(member)
    if member.is_admin:
        return AdminMemberListOut(members=[MemberAdminOut.model_validate(view) for view in views])
    return MemberListOut(members=[MemberPublicOut.model_validate(view) for view in views])


@router.get("/me", response_model=MeOut, summary="Your own record, including profile fields")
def get_me(member: CurrentMember) -> MeOut:
    return MeOut.model_validate(members_service.get_me(member))


@router.patch("/me", response_model=MeOut, summary="Change your username or avatar")
def update_me(payload: MeUpdateIn, member: CurrentMember) -> MeOut:
    updated = members_service.update_me(member, payload)
    return MeOut.model_validate(self_view_of(updated))


@router.get(
    "/me/avatar-config",
    response_model=AvatarConfigOut,
    summary="Your avatar config (null until you save one) and the documented default",
)
def get_my_avatar_config(member: CurrentMember) -> AvatarConfigOut:
    return AvatarConfigOut(
        config=members_service.get_avatar_config(member),
        default=avatar_config.default_config(),
    )


@router.put(
    "/me/avatar-config",
    response_model=AvatarConfigOut,
    summary="Save your avatar config; every field is validated server-side",
)
def put_my_avatar_config(payload: dict[str, Any], member: ReadyMember) -> AvatarConfigOut:
    ratelimit.allow("avatar-config", member.id, limit=300, window=3600)
    saved = members_service.set_avatar_config(member, payload)
    return AvatarConfigOut(config=saved, default=avatar_config.default_config())


@router.get(
    "/avatar-config/{member_id}",
    response_model=AvatarConfigOut,
    summary="One member's avatar config (leader only)",
)
def get_member_avatar_config(member_id: uuid.UUID, member: ReadyMember) -> AvatarConfigOut:
    return AvatarConfigOut(
        config=members_service.get_member_avatar_config(member, member_id),
        default=avatar_config.default_config(),
    )


@router.patch(
    "/me/password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Change your password (current password required)",
)
def change_password(payload: PasswordChangeIn, member: CurrentMember) -> None:
    """Change your password.

    Repeated wrong current passwords are counted: the sixth failure inside
    15 minutes answers 429 too_many_requests, so a borrowed session cannot be
    used to guess the password it does not have.
    """
    try:
        members_service.change_password(member, payload)
    except ForbiddenError:
        ratelimit.allow(
            "password-change",
            member.id,
            limit=get_settings().password_change_failures,
            window=900,
        )
        raise
    ratelimit.forget("password-change", member.id)


@router.patch(
    "/me/profile",
    response_model=MeOut,
    summary="Complete or edit your profile; completing it unlocks the rest of the app",
)
def update_profile(payload: ProfileUpdateIn, member: CurrentMember) -> MeOut:
    return MeOut.model_validate(members_service.update_profile(member, payload))


@admin_router.get("", response_model=AdminMemberListOut, summary="All members, admin shape")
def admin_list_members(actor: AdminMember) -> AdminMemberListOut:
    return AdminMemberListOut(
        members=[
            MemberAdminOut.model_validate(view) for view in members_service.list_members(actor)
        ]
    )


@admin_router.get("/{member_id}", response_model=MemberAdminOut, summary="One member, admin shape")
def admin_get_member(member_id: uuid.UUID, actor: AdminMember) -> MemberAdminOut:
    return MemberAdminOut.model_validate(members_service.get_member_for_admin(member_id))


@admin_router.post(
    "",
    response_model=MemberCreatedOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a member; the generated password is returned once",
)
def create_member(payload: MemberCreateIn, actor: AdminMember) -> MemberCreatedOut:
    ratelimit.allow("admin-create-member", actor.id, limit=60, window=3600)
    member, password = members_service.create_member(actor, payload)
    return MemberCreatedOut(
        member=MemberAdminOut.model_validate(admin_view_of(member)), password=password
    )


@admin_router.patch("/{member_id}", response_model=MemberAdminOut, summary="Edit a member")
def update_member(
    member_id: uuid.UUID, payload: MemberUpdateIn, actor: AdminMember
) -> MemberAdminOut:
    updated = members_service.update_member(actor, member_id, payload)
    return MemberAdminOut.model_validate(admin_view_of(updated))


@admin_router.delete(
    "/{member_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Remove a member (soft delete)"
)
def delete_member(member_id: uuid.UUID, actor: AdminMember) -> None:
    members_service.delete_member(actor, member_id)


@admin_router.post(
    "/{member_id}/reset-password",
    response_model=PasswordResetOut,
    summary="Reset a member's password; the new password is returned once",
)
def reset_password(member_id: uuid.UUID, actor: AdminMember) -> PasswordResetOut:
    ratelimit.allow("admin-reset-password", actor.id, limit=60, window=3600)
    member, password = members_service.reset_password(actor, member_id)
    # A reset is how a locked-out member gets back in today: forget the failures.
    ratelimit.login_guard().forget(member.username)
    return PasswordResetOut(
        member=MemberAdminOut.model_validate(admin_view_of(member)), password=password
    )
