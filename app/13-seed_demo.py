"""Demo data: a handful of members, posts, tasks, a meeting and chat messages.

    python -m app.seed_demo

Safe to run repeatedly: members are matched by username and skipped if present.
Every demo member's password is printed once, here, so you can log in as them.
"""

from __future__ import annotations

import datetime as dt
import sys

from . import db, security
from .config import get_settings
from .models import MeetingKind, MessageKind, RoomKind
from .repositories import board as board_repo
from .repositories import meetings as meetings_repo
from .repositories import members as members_repo
from .repositories import messages as messages_repo
from .repositories import posts as posts_repo
from .repositories import rooms as rooms_repo
from .repositories import tasks as tasks_repo
from .services.sweep import sweep_missed_tasks

DEMO_MEMBERS = [
    ("Nour Hassan", "nour.hassan", "Design", "UI designer, likes dark mode", "A"),
    ("Youssef Adel", "youssef.adel", "Computer Science", "Backend, keeps the API honest", "B"),
    ("Mariam Fouad", "mariam.fouad", "Information Systems", "Coordinates the team calendar", "A"),
    ("Omar Khaled", "omar.khaled", "Software Engineering", "Ships the 3D office", "C"),
    ("Salma Tarek", "salma.tarek", "Data Science", "Analytics and the board metrics", "B"),
]

DEMO_POSTS = [
    ("Nour Hassan", "First post on the new board. No more lost messages in the group chat."),
    ("Youssef Adel", "API is up on staging, docs at /docs. Tell me what is missing."),
    ("Mariam Fouad", "Reminder: sprint review Thursday 6pm, in the office room."),
    ("Omar Khaled", "The 3D office now has desks for everyone. Come look."),
    ("Salma Tarek", "Board is at 42 posts this month, up from 12. Keep posting."),
]

DEMO_CHAT = [
    ("Youssef Adel", "Morning all, deploy is green."),
    ("Nour Hassan", "Nice. I will review the new avatars today."),
    ("Omar Khaled", "Anyone free to test the meeting room at 3?"),
]


def _get_or_create_member(cur, display_name, username, department, role, section):
    credentials = members_repo.find_credentials(cur, username)
    if credentials is not None:
        return credentials.member, None
    password = security.generate_password()
    member = members_repo.create(
        cur,
        display_name=display_name,
        username=username,
        password_hash=security.hash_password(password),
        must_change_password=False,
        email=f"{username}@futureelite.example",
        role=role,
        department=department,
        avatar={"skin": 2, "hair": 3, "outfit": 1, "gender": "unspecified"},
        desk_slot=members_repo.next_free_desk_slot(cur),
        is_admin=False,
        section=section,
    )
    members_repo.set_profile(
        cur,
        member.id,
        display_name=None,
        student_code=f"FE-{username.split('.')[0].upper()}",
        phone="+2010" + str(abs(hash(username)) % 10**7).zfill(7),
        department=department,
        section=section,
    )
    return member, password


def main() -> int:
    db.init_pool(get_settings().database_url)
    now = dt.datetime.now(dt.timezone.utc)

    with db.session() as cur:
        members = {}
        printed = []
        for display_name, username, department, role, section in DEMO_MEMBERS:
            member, password = _get_or_create_member(
                cur, display_name, username, department, role, section
            )
            members[display_name] = member
            if password:
                printed.append((username, password))

        admins = [m for m in members_repo.list_active(cur) if m.is_admin]
        admin_id = admins[0].id if admins else None

        if not posts_repo.list_posts(cur, next(iter(members.values())).id, limit=1):
            for author, text in DEMO_POSTS:
                post_id = posts_repo.create(cur, members[author].id, text)
                for reactor in list(members.values())[:3]:
                    posts_repo.add_reaction(cur, post_id, reactor.id, "🔥")
            board_repo.mark_all_seen(cur, members["Nour Hassan"].id)

        room_id = rooms_repo.find_by_name(cur, "Team Lounge")
        if room_id is None:
            room_id = rooms_repo.create(cur, name="Team Lounge", kind=RoomKind.CHAT)
        if not messages_repo.list_messages(cur, room_id, limit=1):
            for author, body in DEMO_CHAT:
                messages_repo.create(
                    cur,
                    room_id=room_id,
                    author_id=members[author].id,
                    body=body,
                    kind=MessageKind.TEXT,
                )
        rooms_repo.find_by_name(cur, "Shared Files") or rooms_repo.create(
            cur, name="Shared Files", kind=RoomKind.UPLOAD
        )

        if admin_id and not tasks_repo.list_tasks(cur, limit=1):
            open_task = tasks_repo.create(
                cur,
                title="Draft the recruitment poster",
                description="One page, brand colours, due before the fair.",
                assignee_id=members["Nour Hassan"].id,
                created_by=admin_id,
                due_at=now + dt.timedelta(days=3),
            )
            overdue = tasks_repo.create(
                cur,
                title="Upload the sponsor deck",
                description="Final numbers from finance.",
                assignee_id=members["Youssef Adel"].id,
                created_by=admin_id,
                due_at=now - dt.timedelta(days=2),
            )
            tasks_repo.mark_missed(cur, overdue)
            if not meetings_repo.exists_for_task(cur, overdue):
                meetings_repo.create(
                    cur,
                    kind=MeetingKind.ONE_TO_ONE,
                    with_member_id=members["Youssef Adel"].id,
                    created_by=admin_id,
                    task_id=overdue,
                    scheduled_at=now + dt.timedelta(days=1),
                    notes="Missed deadline: the sponsor deck was not uploaded.",
                )
            meetings_repo.create(
                cur,
                kind=MeetingKind.TEAM,
                with_member_id=None,
                created_by=admin_id,
                task_id=None,
                scheduled_at=now + dt.timedelta(days=4),
                notes="Sprint review, everyone attends.",
            )
            _ = open_task

    sweep_missed_tasks()
    db.close_pool()

    print("demo data ready")
    if printed:
        print("demo logins (password shown once):")
        for username, password in printed:
            print(f"  {username:16} {password}")
    else:
        print("demo members already existed; no new passwords generated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
