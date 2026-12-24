"""The duel's socket, driven without a socket.

The handlers are plain coroutines over a table of members and matches, so they
can be called directly with two fake sockets. What is checked here is the
conversation: an invite reaches the member it names and nobody else, an accept
makes one match for two seats, both seats ready starts a round, an action from
the wrong seat is refused, and a leave ends the match for both.
"""

from __future__ import annotations

import asyncio
from types import SimpleNamespace

from starlette.websockets import WebSocketState

from app.game import duel as duel_rules
from app.game import match as match_rules
from app.game.match import away

from app.api import duel_table as duel_ws


class FakeSocket:
    def __init__(self) -> None:
        self.sent: list[dict] = []
        # a fake is open unless a test closes it, the way a real one says so
        self.client_state = WebSocketState.CONNECTED

    async def send_json(self, payload: dict) -> None:
        if self.client_state is not WebSocketState.CONNECTED:
            raise RuntimeError("socket is closed")
        self.sent.append(payload)

    def kinds(self) -> list[str]:
        return [p["type"] for p in self.sent]

    def last(self, kind: str) -> dict | None:
        for payload in reversed(self.sent):
            if payload["type"] == kind:
                return payload
        return None


def member(member_id: str, name: str):
    return SimpleNamespace(id=member_id, display_name=name, username=name.lower())


def two_seats():
    duel_ws.table.__init__()
    a, b = FakeSocket(), FakeSocket()
    duel_ws.table.sockets["a"] = a
    duel_ws.table.sockets["b"] = b
    duel_ws.table.names["a"] = "A"
    duel_ws.table.names["b"] = "B"
    return a, b


def run(scenario):
    return asyncio.run(scenario)


def test_an_invite_reaches_the_member_it_names():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        invited = b.last("duel.invited")
        assert invited is not None
        assert invited["challenge"]["from"] == "a"
        assert invited["challenge"]["name"] == "A"
        assert a.last("duel.invited") is None, "the host is not invited to their own table"
        return invited["challenge"]["id"]

    challenge = run(scenario())
    assert isinstance(challenge, str) and challenge


def test_an_invite_to_somebody_who_is_not_online_is_refused():
    async def scenario():
        a, _b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "ghost"})
        error = a.last("duel.error")
        assert error is not None and error["code"] == duel_ws.ERRORS["NO_SUCH_MEMBER"]

    run(scenario())


def test_an_accept_makes_one_match_for_two_seats():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        for socket in (a, b):
            state = socket.last("duel.state")
            assert state is not None
            assert state["match"]["phase"] == "lobby"
            assert len(state["match"]["seats"]) == 2
        assert a.last("duel.state")["match"]["id"] == b.last("duel.state")["match"]["id"]
        assert len(duel_ws.table.matches) == 1

    run(scenario())


def test_both_seats_ready_starts_a_round_with_a_toss_and_a_load():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        match_id = a.last("duel.state")["match"]["id"]

        await duel_ws._ready(member("a", "A"), {"game": match_id})
        assert a.last("duel.event") is None, "one seat ready is not a round"
        await duel_ws._ready(member("b", "B"), {"game": match_id})

        state = a.last("duel.state")["match"]
        assert state["phase"] == "playing"
        assert state["game"]["tube"]["left"] > 0
        kinds = [p["event"]["kind"] for p in a.sent if p["type"] == "duel.event"]
        assert kinds[:2] == ["toss", "load"]

    run(scenario())


def _between_rounds(a, b, match_id):
    """Finish round one the way the rules do, leaving the match between rounds."""
    match = duel_ws.table.matches[match_id]
    over = duel_rules.end_game(match["game"], 0, "health")
    duel_ws.table.matches[match_id] = match_rules.round_finished({**match, "game": over})
    return duel_ws.table.matches[match_id]


def test_the_second_round_waits_for_both_seats_like_the_first():
    """Every round waits for both presses, not only the opening one.

    The ready list used to be carried from the round that ended, so one press
    satisfied the gate and started the next round for both seats.
    """

    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        match_id = a.last("duel.state")["match"]["id"]
        await duel_ws._ready(member("a", "A"), {"game": match_id})
        await duel_ws._ready(member("b", "B"), {"game": match_id})

        between = _between_rounds(a, b, match_id)
        assert between["phase"] == "between"

        await duel_ws._ready(member("a", "A"), {"game": match_id})
        state = a.last("duel.state")["match"]
        assert state["phase"] == "between", "one press must not start the next round"
        assert state["round"] == 1
        assert a.last("duel.error") is None, "pressing ready is never an error"

        await duel_ws._ready(member("b", "B"), {"game": match_id})
        state = a.last("duel.state")["match"]
        assert state["phase"] == "playing"
        assert state["round"] == 2
        assert state["ready"] == [], "the new round starts with nobody ready"
        assert all(len(seat["items"]) == 2 for seat in state["game"]["seats"])

    run(scenario())


def test_a_press_while_the_round_is_running_changes_nothing_and_is_no_error():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        match_id = a.last("duel.state")["match"]["id"]
        await duel_ws._ready(member("a", "A"), {"game": match_id})
        await duel_ws._ready(member("b", "B"), {"game": match_id})

        await duel_ws._ready(member("b", "B"), {"game": match_id})
        assert b.last("duel.error") is None, "a late press is not a not_legal error"
        state = b.last("duel.state")["match"]
        assert state["phase"] == "playing"
        assert state["ready"] == [], "a press during the round is not banked"

    run(scenario())


def test_beginning_a_round_clears_the_ready_list():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        match_id = a.last("duel.state")["match"]["id"]
        await duel_ws._ready(member("a", "A"), {"game": match_id})
        await duel_ws._ready(member("b", "B"), {"game": match_id})

        between = _between_rounds(a, b, match_id)
        assert between["ready"] == [], "a running round banks no presses"
        # even a match that arrives with both names already on the list - the
        # shape the carry-over used to leave - starts the new round empty
        started, problem = match_rules.begin_round({**between, "ready": [0, 1]}, tube=["live", "blank"])
        assert problem is None
        assert started["round"] == 2
        assert started["ready"] == [], "the round that starts owns the ready list"

    run(scenario())


def test_a_shot_from_the_seat_whose_turn_it_is_comes_back_as_state():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        match_id = a.last("duel.state")["match"]["id"]
        await duel_ws._ready(member("a", "A"), {"game": match_id})
        await duel_ws._ready(member("b", "B"), {"game": match_id})

        match = duel_ws.table.matches[match_id]
        first = match["game"]["turn"]
        shooter = member("a", "A") if first == 0 else member("b", "B")
        before = len(a.sent)
        await duel_ws._action(
            shooter, {"game": match_id, "action": {"kind": "shoot", "at": "self"}}
        )
        assert a.last("duel.error") is None
        assert any(p["type"] == "duel.state" for p in a.sent[before:])
        events = [p["event"]["kind"] for p in a.sent[before:] if p["type"] == "duel.event"]
        assert "shot" in events

    run(scenario())


def test_an_action_from_the_wrong_seat_is_refused_and_changes_nothing():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        match_id = a.last("duel.state")["match"]["id"]
        await duel_ws._ready(member("a", "A"), {"game": match_id})
        await duel_ws._ready(member("b", "B"), {"game": match_id})

        match = duel_ws.table.matches[match_id]
        waiting = member("b", "B") if match["game"]["turn"] == 0 else member("a", "A")
        socket = b if match["game"]["turn"] == 0 else a
        before = len(socket.sent)
        await duel_ws._action(
            waiting, {"game": match_id, "action": {"kind": "shoot", "at": "other"}}
        )
        error = socket.last("duel.error")
        assert error is not None and error["code"] == duel_ws.ERRORS["NOT_YOUR_TURN"]
        assert not any(p["type"] == "duel.state" for p in socket.sent[before:])

    run(scenario())


def test_leaving_ends_the_match_for_both_and_names_the_other_seat():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._accept(member("b", "B"), {"challenge": challenge})
        match_id = a.last("duel.state")["match"]["id"]
        await duel_ws._leave(member("a", "A"), {"game": match_id})

        ended = b.last("duel.ended")
        assert ended is not None and ended["winner"] == 1, (
            "seat one takes a match seat zero walked out of"
        )
        assert match_id not in duel_ws.table.matches, "and the table is free again"

    run(scenario())


def test_a_declined_invite_tells_the_host():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        challenge = b.last("duel.invited")["challenge"]["id"]
        await duel_ws._decline(member("b", "B"), {"challenge": challenge})
        error = a.last("duel.error")
        assert error is not None and error["code"] == duel_ws.ERRORS["INVITE_DECLINED"]
        assert not duel_ws.table.matches, "a decline makes no match"

    run(scenario())

def test_an_invite_follows_the_member_to_a_new_socket():
    """Walking out of the room and back in replaces the socket. The invite has to
    reach the one that is open now, and the one that is gone must not take it."""

    async def scenario():
        a, old = two_seats()
        new = FakeSocket()
        duel_ws.table.sockets["b"] = new  # the reconnect, registered before the close
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        assert new.last("duel.invited") is not None
        assert old.last("duel.invited") is None
        # and the old socket closing afterwards must not take the new one's place
        duel_ws.table.drop("b", old)
        assert duel_ws.table.sockets.get("b") is new

    run(scenario())


def test_a_socket_that_has_closed_is_not_trusted_with_an_invite():
    """A registry entry that outlives its socket is how an invite disappears with
    nobody told: the inviter sits on "waiting" while the invitee never hears."""

    async def scenario():
        a, b = two_seats()
        b.client_state = WebSocketState.DISCONNECTED
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        assert b.last("duel.invited") is None
        assert "b" not in duel_ws.table.sockets, "a closed socket is still registered"
        assert duel_ws.table.invites == {}, "an invite nobody can take is still in the air"
        error = a.last("duel.error")
        assert error is not None and error["code"] == duel_ws.ERRORS["NO_SUCH_MEMBER"]

    run(scenario())


def test_an_invite_dies_with_the_member_it_was_for():
    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        assert len(duel_ws.table.invites) == 1
        duel_ws.table.drop("b", b)
        lost = duel_ws.table.forget_invites("b")
        assert [i["to"] for i in lost] == ["b"]
        assert duel_ws.table.invites == {}

    run(scenario())


def test_the_host_can_take_an_invite_back():
    """A host waiting on an answer has no other way out: the panel offers no
    Invite control while it waits, so a quiet socket would cost a reload."""

    async def scenario():
        a, b = two_seats()
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        assert len(duel_ws.table.invites) == 1
        await duel_ws._cancel(member("a", "A"), {"to": "b"})
        assert duel_ws.table.invites == {}
        assert b.last("duel.withdrawn") is not None

    run(scenario())


def test_a_member_cannot_take_back_an_invite_that_is_not_theirs():
    async def scenario():
        a, b = two_seats()
        c = FakeSocket()
        duel_ws.table.sockets["c"] = c
        duel_ws.table.names["c"] = "C"
        await duel_ws._invite(member("a", "A"), {"to": "b"})
        await duel_ws._cancel(member("c", "C"), {"to": "b"})
        assert len(duel_ws.table.invites) == 1, "somebody else took the invite back"
        assert b.last("duel.withdrawn") is None

    run(scenario())

async def _match_in_progress(a, b):
    """Two seats at one table, the way accept leaves them."""
    await duel_ws._invite(member("a", "A"), {"to": "b"})
    challenge = b.last("duel.invited")["challenge"]["id"]
    await duel_ws._accept(member("b", "B"), {"challenge": challenge})
    match_id = duel_ws.table.by_member["a"]
    assert duel_ws.table.by_member.get("b") == match_id
    return match_id


def test_both_seats_leaving_releases_them_for_the_next_match():
    """What the live host did: both players drop, the match is cancelled, and
    neither can invite anybody again. Both seats have to be released."""

    async def scenario():
        a, b = two_seats()
        match_id = await _match_in_progress(a, b)

        for seat, who in ((0, "a"), (1, "b")):
            match = away(duel_ws.table.matches[match_id], seat, duel_ws._now_ms())
            duel_ws.table.keep(match)

        assert duel_ws.table.matches == {}, "a cancelled match is still a table"
        assert "a" not in duel_ws.table.by_member
        assert "b" not in duel_ws.table.by_member

        fresh = await _match_in_progress(a, b)
        assert fresh
        assert duel_ws.table.by_member.get("a") == fresh

    run(scenario())


def test_a_forfeit_when_the_hold_runs_out_releases_both_seats():
    async def scenario():
        a, b = two_seats()
        match_id = await _match_in_progress(a, b)

        gone = away(duel_ws.table.matches[match_id], 0, duel_ws._now_ms() - 120000)
        duel_ws.table.keep(gone)
        await duel_ws.hold(match_id, 0)

        assert duel_ws.table.matches == {}, "a forfeited match is still a table"
        assert "a" not in duel_ws.table.by_member
        assert "b" not in duel_ws.table.by_member

    run(scenario())


def test_a_member_who_arrives_bound_to_a_dead_match_is_released():
    """The players a previous deploy stranded: their stored match is cancelled,
    so every invite they send is refused with "already at a table"."""

    async def scenario():
        a, b = two_seats()
        match_id = await _match_in_progress(a, b)
        duel_ws.table.matches[match_id] = {**duel_ws.table.matches[match_id], "phase": "cancelled"}

        assert duel_ws.table.release_if_finished("a") is True
        assert "a" not in duel_ws.table.by_member

        await duel_ws._invite(member("a", "A"), {"to": "b"})
        assert b.last("duel.invited") is not None
        assert a.last("duel.error") is None

    run(scenario())


def test_no_path_stores_a_match_behind_keep():
    """One place ends a match, and that place releases its seats. A raw store is
    how the cancelled table stranded both players in the first place."""
    import pathlib
    import re

    root = pathlib.Path(__file__).resolve().parents[1]
    for name in ("app/api/duel_table.py", "app/api/duel_ws.py"):
        text = (root / name).read_text()
        assert not re.search(r"table\.matches\[[^\]]+\]\s*=", text), f"{name} stores a match without keep()"


def main() -> None:
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for test in tests:
        test()
        print(f"pass  {test.__name__}")
    print(f"{len(tests)} socket checks passed")


if __name__ == "__main__":
    main()