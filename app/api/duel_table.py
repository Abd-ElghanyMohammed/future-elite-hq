"""The duel's table: who is connected, who is playing whom, and the invites in
the air.

The handlers are plain coroutines over a dict of members and matches, so the
websocket route is a thin loop over them and a test can drive the conversation
with two fake sockets (see tests/test_duel_socket.py). Nothing here sends the
order in the tube: every frame is a `match_view` or a `public_view`.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid

from fastapi import WebSocket
from starlette.websockets import WebSocketState

from ..game import rules
from ..game.match import (
    INVITE_SECONDS,
    begin_round,
    check_hold,
    match_view,
    new_match,
    seat_of_member,
    seats_full,
    take_seat_in_match,
)

log = logging.getLogger(__name__)

# A frame is small: everything that matters is state the server already holds.
MAX_FRAME_BYTES = 2048

DUEL_TABLE_COUNT = 1

ERRORS = {
    "NOT_SEATED": "not_seated",
    "NOT_YOUR_TURN": "not_your_turn",
    "NOT_LEGAL": "not_legal",
    "NO_SUCH_GAME": "no_such_game",
    "NO_SUCH_MEMBER": "no_such_member",
    "ALREADY_IN_GAME": "already_in_game",
    "INVITE_EXPIRED": "invite_expired",
    "INVITE_DECLINED": "invite_declined",
    "RATE_LIMITED": "rate_limited",
    "TABLE_TAKEN": "table_taken",
}


def _now_ms() -> int:
    return int(time.time() * 1000)


class _Table:
    """Who is connected, who is playing whom, and the invites in the air.

    One process, one table: the duel is a live session between two sockets, and
    nothing here is worth a row in the database. A restart drops the matches,
    which is the honest outcome - a match whose two players are gone is over.
    """

    def __init__(self) -> None:
        self.lock = asyncio.Lock()
        self.sockets: dict[str, WebSocket] = {}
        self.names: dict[str, str] = {}
        self.matches: dict[str, dict] = {}
        self.by_member: dict[str, str] = {}
        self.invites: dict[str, dict] = {}
        self.tasks: set[asyncio.Task] = set()

    # -- who is connected -------------------------------------------------
    def live(self, socket) -> bool:
        """A socket is worth a frame only while it says it is open. Starlette
        keeps that state; a fake socket in a test does not, and is taken at its
        word."""
        state = getattr(socket, "client_state", None)
        return state is None or state == WebSocketState.CONNECTED

    def drop(self, member_id: str, socket) -> None:
        """Remove a socket, but only the one that is registered. Walking out of
        the room and back in puts the new socket in place before the old one's
        close runs, and that close must not take the new one's place away."""
        if self.sockets.get(member_id) is socket:
            self.sockets.pop(member_id, None)

    def forget_invites(self, member_id: str) -> list[dict]:
        """The invites that can no longer happen because a member has gone: the
        ones addressed to them and the ones they were holding."""
        gone = [i for i in self.invites.values() if i["to"] == member_id or i["from"] == member_id]
        for invite in gone:
            self.invites.pop(invite["id"], None)
        return gone

    # -- sending ----------------------------------------------------------
    async def send(self, member_id: str, payload: dict) -> bool:
        """True when the frame went out. A socket that has closed, or whose send
        throws, is dropped rather than kept: a registry entry that outlives its
        socket is how an invite disappears with nobody told. This never takes the
        lock, because the invite handlers call it while holding it."""
        socket = self.sockets.get(member_id)
        if socket is None:
            return False
        if not self.live(socket):
            self.drop(member_id, socket)
            return False
        try:
            await socket.send_json(payload)
        except Exception:
            log.debug("duel: could not send to %s", member_id)
            self.drop(member_id, socket)
            return False
        return True

    async def online(self) -> None:
        members = [{"id": mid, "name": self.names.get(mid, "")} for mid in self.sockets]
        for mid in list(self.sockets):
            await self.send(
                mid,
                {
                    "type": "duel.online",
                    "me": mid,
                    "members": members,
                    "tables": self.open_tables(),
                    "slots": self.table_states(),
                },
            )

    def free_table(self) -> int | None:
        """The table, if nobody is at it. None means it is taken.

        The room has one table. Two matches on one table is not a smaller
        version of three: the room draws one plate, so both pairs end up under
        one name and neither can tell who they are playing. A caller that gets
        None tells the member why, in words they can act on."""
        taken = {
            m.get("table")
            for m in self.matches.values()
            if m.get("phase") in ("lobby", "playing", "between")
        }
        for index in range(DUEL_TABLE_COUNT):
            if index not in taken:
                return index
        return None

    def busy_table_words(self) -> str:
        """What to say to a member who cannot have the table.

        A dead end sends them back to the group chat: if the match at the table
        is only waiting for somebody, the way forward is to join it, and if it is
        in play they are told who is playing and to come back."""
        for match in self.matches.values():
            if match.get("phase") not in ("lobby", "playing", "between"):
                continue
            names = [s["name"] for s in match["seats"] if s["memberId"] and s["name"]]
            who = " and ".join(names) if names else "somebody else"
            waiting = [s for s in match["seats"] if not s["memberId"]]
            if match.get("phase") == "lobby" and waiting:
                return (
                    f"The table is taken by {who}, and there is a free seat at it. "
                    "Join that match instead of starting a second one."
                )
            return (
                f"The table is taken by {who}, who are playing. "
                "Come back when their match ends, or ask them when they are done."
            )
        return "The table is taken. Come back when it is free."

    def table_states(self) -> list:
        """Every table in the room and who is at it, for the room to draw: open,
        or taken and by whom. This is what a member walking in looks at."""
        out = []
        for index in range(DUEL_TABLE_COUNT):
            match = next(
                (
                    m
                    for m in self.matches.values()
                    if m.get("table") == index
                    and m.get("phase") in ("lobby", "playing", "between")
                ),
                None,
            )
            if match is None:
                out.append({"table": index, "open": True, "holder": "", "playing": False})
                continue
            names = [s["name"] for s in match["seats"] if s["memberId"] and s["name"]]
            out.append(
                {
                    "table": index,
                    "open": any(not s["memberId"] for s in match["seats"]),
                    "holder": " & ".join(names),
                    "playing": match.get("phase") != "lobby",
                }
            )
        return out

    def open_tables(self) -> list:
        """Every match with a seat still free, so a member walking in can tell
        whether they are joining somebody or starting their own. Each match is
        its own id, its own seats and its own round: two pairs play at once and
        neither sees the other."""
        out = []
        for match in self.matches.values():
            if match.get("phase") != "lobby":
                continue
            free = [s["index"] for s in match["seats"] if not s["memberId"]]
            if not free:
                continue
            host = next((s["name"] for s in match["seats"] if s["memberId"]), "")
            out.append(
                {"id": match["id"], "host": host, "open": len(free), "table": match.get("table")}
            )
        return out

    async def send_state(self, match: dict) -> None:
        for seat in match["seats"]:
            mid = seat["memberId"]
            if mid:
                await self.send(
                    mid, {"type": "duel.state", "match": match_view(match, seat["index"])}
                )

    async def send_events(self, match: dict, events: list[dict]) -> None:
        for event in events:
            for seat in match["seats"]:
                mid = seat["memberId"]
                if mid:
                    await self.send(
                        mid, {"type": "duel.event", "game": match["id"], "event": event}
                    )

    async def send_ended(self, match: dict) -> None:
        for seat in match["seats"]:
            mid = seat["memberId"]
            if mid:
                await self.send(
                    mid,
                    {
                        "type": "duel.ended",
                        "match": match_view(match, seat["index"]),
                        "winner": match["winner"],
                    },
                )

    def cancel_timers(self) -> None:
        """Nothing is worth timing when nobody is connected: an invite cannot be
        taken and a held seat cannot come back."""
        for task in list(self.tasks):
            task.cancel()

    # A match in one of these states is finished: nobody is at that table any
    # more, so its members are released and can sit down again.
    TERMINAL = ("over", "cancelled")

    def keep(self, match: dict) -> dict:
        """Store a match, and release its seats the moment it is finished.

        One place does the forgetting, so every path that ends a match releases
        both members: a leave, a second round won, and a table cancelled because
        both seats went away. The last one used to strand both players on a dead
        match - they could never invite anybody again.
        """
        self.matches[match["id"]] = match
        if match.get("phase") in self.TERMINAL:
            self.forget(match["id"])
        return match

    def release_if_finished(self, member_id: str) -> bool:
        """A member whose stored match is already finished is released the moment
        they arrive, not left bound to a dead table.

        This is what un-strands the players a previous deploy left stuck: without
        it the fix would only help people who get stuck after it ships.
        """
        match_id = self.by_member.get(member_id)
        match = self.matches.get(match_id) if match_id else None
        if not match or match.get("phase") not in self.TERMINAL:
            return False
        self.forget(match_id)
        return True

    def forget(self, match_id: str) -> None:
        match = self.matches.pop(match_id, None)
        if not match:
            return
        for seat in match["seats"]:
            mid = seat["memberId"]
            if mid and self.by_member.get(mid) == match_id:
                self.by_member.pop(mid, None)

    def later(self, seconds: float, factory):
        """Run `factory()` in `seconds`. A factory and not a coroutine, so a
        cancelled timer does not leave a coroutine nobody awaited."""

        async def run() -> None:
            try:
                await asyncio.sleep(seconds)
                await factory()
            except asyncio.CancelledError:  # pragma: no cover - shutdown
                raise
            except Exception:
                log.exception("duel: a scheduled task failed")

        task = asyncio.ensure_future(run())
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        return task


table = _Table()


# ---- the invite ------------------------------------------------------------


async def _invite(member, payload: dict) -> None:
    to = str(payload.get("to") or "")
    me = str(member.id)
    if to == me:
        await table.send(
            me,
            {
                "type": "duel.error",
                "code": ERRORS["NO_SUCH_MEMBER"],
                "detail": "You cannot invite yourself.",
            },
        )
        return
    async with table.lock:
        if to not in table.sockets:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["NO_SUCH_MEMBER"],
                    "detail": "They are not online.",
                },
            )
            return
        if me in table.by_member or to in table.by_member:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["ALREADY_IN_GAME"],
                    "detail": "One of you is already at a table.",
                },
            )
            return
        if table.free_table() is None:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["TABLE_TAKEN"],
                    "detail": table.busy_table_words(),
                },
            )
            return
        if any(i["to"] == to and i["from"] == me for i in table.invites.values()):
            return
        challenge = uuid.uuid4().hex
        expires = _now_ms() + INVITE_SECONDS * 1000
        table.invites[challenge] = {"id": challenge, "from": me, "to": to, "expires": expires}
    delivered = await table.send(
        to,
        {
            "type": "duel.invited",
            "challenge": {
                "id": challenge,
                "from": me,
                "name": member.display_name or member.username,
                "expires": expires,
            },
        },
    )
    if not delivered:
        # the socket we held for them was gone: drop the invite and say so, so
        # the inviter waits for somebody who is really there
        async with table.lock:
            table.invites.pop(challenge, None)
        await table.send(
            me,
            {
                "type": "duel.error",
                "code": ERRORS["NO_SUCH_MEMBER"],
                "detail": "They are not online.",
            },
        )
        return
    table.later(INVITE_SECONDS + 1, lambda: _expire(challenge))


async def _expire(challenge: str) -> None:
    async with table.lock:
        invite = table.invites.pop(challenge, None)
    if invite:
        await table.send(
            invite["from"],
            {
                "type": "duel.error",
                "code": ERRORS["INVITE_EXPIRED"],
                "detail": "Nobody took the invite.",
            },
        )


async def _cancel(member, payload: dict) -> None:
    """The host takes an invite back.

    Without this the host is stuck: once they are waiting the panel offers no
    Invite control, so a socket that went quiet costs a reload. The invitee is
    told as well, so their panel stops offering a seat that is no longer there.
    """
    to = str(payload.get("to") or "")
    me = str(member.id)
    async with table.lock:
        gone = [i for i in table.invites.values() if i["from"] == me and (not to or i["to"] == to)]
        for invite in gone:
            table.invites.pop(invite["id"], None)
    for invite in gone:
        await table.send(
            invite["to"],
            {"type": "duel.withdrawn", "challenge": invite["id"]},
        )


async def _decline(member, payload: dict) -> None:
    challenge = str(payload.get("challenge") or "")
    async with table.lock:
        invite = table.invites.pop(challenge, None)
    if not invite or invite["to"] != str(member.id):
        return
    await table.send(
        invite["from"],
        {"type": "duel.error", "code": ERRORS["INVITE_DECLINED"], "detail": "They said no."},
    )


async def _accept(member, payload: dict) -> None:
    challenge = str(payload.get("challenge") or "")
    me = str(member.id)
    async with table.lock:
        invite = table.invites.get(challenge)
        if invite and invite["to"] != me:
            # the invite exists and is addressed to another member: this socket
            # is not the account it thinks it is
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["INVITE_EXPIRED"],
                    "detail": (
                        "That invite is for another member. This tab may be signed in as a "
                        "different account than the one you think."
                    ),
                },
            )
            return
        invite = table.invites.pop(challenge, None)
        if not invite:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["INVITE_EXPIRED"],
                    "detail": "That invite is gone.",
                },
            )
            return
        if invite["expires"] < _now_ms():
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["INVITE_EXPIRED"],
                    "detail": "That invite has expired.",
                },
            )
            return
        host = invite["from"]
        if host in table.by_member or me in table.by_member:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["ALREADY_IN_GAME"],
                    "detail": "One of you is already at a table.",
                },
            )
            return
        slot = table.free_table()
        if slot is None:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["TABLE_TAKEN"],
                    "detail": table.busy_table_words(),
                },
            )
            return
        match_id = uuid.uuid4().hex
        match = new_match(id=match_id, now=_now_ms())
        match = take_seat_in_match(
            match, 0, member_id=host, name=table.names.get(host, ""), now=_now_ms()
        )
        match["table"] = slot
        match = take_seat_in_match(
            match, 1, member_id=me, name=member.display_name or member.username, now=_now_ms()
        )
        table.keep(match)
        table.by_member[host] = match_id
        table.by_member[me] = match_id
    await table.send_state(table.matches[match_id])


async def _join(member, payload: dict) -> None:
    """Take the free seat at a table somebody has already opened.

    An invite is one way into a match; this is the other, and it is what makes
    pairs possible: a member walks in, sees a table with a seat free, and sits
    in it. The match it joins is the one it named, so a second pair's match is
    untouched by anything that happens here.
    """
    game_id = str(payload.get("game") or "")
    me = str(member.id)
    async with table.lock:
        if me in table.by_member:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["ALREADY_IN_GAME"],
                    "detail": "You are already at a table.",
                },
            )
            return
        match = table.matches.get(game_id)
        if not match or match.get("phase") != "lobby":
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["NO_SUCH_GAME"],
                    "detail": "That table is not open.",
                },
            )
            return
        seat = next((s["index"] for s in match["seats"] if not s["memberId"]), None)
        if seat is None:
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["NOT_LEGAL"],
                    "detail": "That table is full.",
                },
            )
            return
        joined = take_seat_in_match(
            match, seat, member_id=me, name=table.names.get(me, ""), now=_now_ms()
        )
        table.keep(joined)
        table.by_member[me] = joined["id"]
    await table.send_state(joined)
    await table.online()


async def _ready(member, payload: dict) -> None:
    match = _match_of(member)
    if match is None:
        await table.send(
            str(member.id),
            {
                "type": "duel.error",
                "code": ERRORS["NO_SUCH_GAME"],
                "detail": "You are not at a table.",
            },
        )
        return
    seat = seat_of_member(match, str(member.id))
    async with table.lock:
        match = table.matches.get(match["id"], match)
        if match.get("phase") not in ("lobby", "between"):
            # a press for a round already under way is not a ready: it changes
            # nothing, and it is not an error either - the seat is simply late
            await table.send_state(match)
            return
        ready = set(match.get("ready") or [])
        ready.add(seat)
        match["ready"] = sorted(ready)
        table.keep(match)
        if not seats_full(match) or len(ready) < 2:
            await table.send_state(match)
            return
        tube = rules.load_tube(count=rules.DEFAULT_LOAD)
        started, problem = begin_round(match, tube=tube, now=_now_ms())
        if problem:
            await table.send(
                str(member.id),
                {"type": "duel.error", "code": ERRORS["NOT_LEGAL"], "detail": problem},
            )
            return
        table.keep(started)
    await table.send_state(started)
    await table.send_events(
        started,
        [
            {"kind": "toss", "seat": started["coin"]},
            {"kind": "load", "seat": started["game"]["turn"], "count": len(tube)},
        ],
    )


def _match_of(member) -> dict | None:
    match_id = table.by_member.get(str(member.id))
    return table.matches.get(match_id) if match_id else None


# ---- the game --------------------------------------------------------------


async def _action(member, payload: dict) -> None:
    me = str(member.id)
    match = _match_of(member)
    if match is None or not match.get("game"):
        await table.send(
            me,
            {
                "type": "duel.error",
                "code": ERRORS["NO_SUCH_GAME"],
                "detail": "There is no round to play.",
            },
        )
        return
    seat = seat_of_member(match, me)
    action = payload.get("action")
    if seat is None or not isinstance(action, dict):
        return
    game = match["game"]
    if game["turn"] != seat or game["phase"] != "turn":
        await table.send(
            me,
            {
                "type": "duel.error",
                "code": ERRORS["NOT_YOUR_TURN"],
                "detail": "It is not your turn.",
            },
        )
        return

    if action.get("kind") == "shoot":
        at = action.get("at")
        if at not in ("self", "other"):
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["NOT_LEGAL"],
                    "detail": "A shot is at self or other.",
                },
            )
            return
        next_match, next_game, events, problem = rules.resolve_shot(
            match=match, game=game, by=seat, at=at
        )
    elif action.get("kind") == "item":
        item = str(action.get("item") or "")
        next_match, next_game, events, problem = rules.use_item(
            match=match, game=game, by=seat, item=item
        )
    else:
        await table.send(
            me,
            {"type": "duel.error", "code": ERRORS["NOT_LEGAL"], "detail": "That is not an action."},
        )
        return

    if problem:
        await table.send(me, {"type": "duel.error", "code": ERRORS["NOT_LEGAL"], "detail": problem})
        return

    async with table.lock:
        # the rules already banked the round: resolve_shot hands back the match
        # as round_finished left it, so banking again here counted the win twice
        # and ended a best-of-three after one round
        next_match = {**next_match, "game": next_game}
        table.keep(next_match)
    await table.send_state(next_match)
    await table.send_events(next_match, events)
    if next_match["phase"] == "over":
        await table.send_ended(next_match)


async def _rematch(member, payload: dict) -> None:
    """Yes to another game against the seat across the table.

    A match that has ended still holds both seats, so a rematch cannot be an
    invite: the two of them are already at the table and the server refuses an
    invite while either is in a match. So the press is recorded on the match
    that ended, and when both seats have pressed, a fresh match is dealt to the
    same two at the same table. One press each, no re-invite, no walking out.
    """
    me = str(member.id)
    match = _match_of(member)
    if match is None:
        await table.send(
            me,
            {
                "type": "duel.error",
                "code": ERRORS["NO_SUCH_GAME"],
                "detail": "You are not at a table.",
            },
        )
        return
    seat = seat_of_member(match, me)
    async with table.lock:
        match = table.matches.get(match["id"], match)
        if match.get("phase") != "over":
            # nothing to rematch yet: say the state back and change nothing
            await table.send_state(match)
            return
        if not seats_full(match):
            await table.send(
                me,
                {
                    "type": "duel.error",
                    "code": ERRORS["NO_SUCH_GAME"],
                    "detail": "There is nobody across the table to play again.",
                },
            )
            return
        asked = set(match.get("rematch") or [])
        asked.add(seat)
        match["rematch"] = sorted(asked)
        table.keep(match)
        if len(asked) < 2:
            await table.send_state(match)
            return
        fresh = new_match(id=uuid.uuid4().hex, now=_now_ms())
        for i, who in enumerate(match["seats"]):
            fresh = take_seat_in_match(
                fresh, i, member_id=who["memberId"], name=who["name"], now=_now_ms()
            )
        fresh["table"] = match.get("table", 0)
        table.keep(fresh)
        for who in fresh["seats"]:
            table.by_member[who["memberId"]] = fresh["id"]
        table.forget(match["id"])
    await table.send_state(fresh)


async def _leave(member, payload: dict) -> None:
    match = _match_of(member)
    if match is None:
        return
    seat = seat_of_member(match, str(member.id))
    other = 1 - seat if seat is not None else None
    async with table.lock:
        ended = {
            **match,
            "phase": "over",
            "winner": other,
            "cancelledBy": seat,
            "updatedAt": _now_ms(),
        }
        table.keep(ended)
    await table.send_ended(ended)


async def hold(match_id: str, seat: int | None) -> None:
    """The sixty seconds are up: the seat that went away forfeits."""
    match = table.matches.get(match_id)
    if match is None or seat is None:
        return
    checked = check_hold(match, _now_ms())
    if checked is match:
        return
    async with table.lock:
        table.keep(checked)
    await table.send_state(checked)
    await table.send_ended(checked)
    async with table.lock:
        table.forget(match_id)
