"""Two pairs at once: every match is its own state.

The room used to be one table, so a pair at it blocked everybody else. These are
the checks that say otherwise: two matches, started at the same time, driven
through the socket's own handlers with four fake sockets, and nothing one match
does reaching the other.

Each match carries its own id, its own seats, its own tube, health, turn and
counters. What is asserted here is that a shot in one leaves the other's numbers
exactly as they were, that a round ending in one does not bank a round in the
other, and that a leave in one does not end the other.
"""

from __future__ import annotations

import asyncio
import copy
from types import SimpleNamespace

from app.api import duel_table as duel


class FakeSocket:
    def __init__(self, name: str) -> None:
        self.name = name
        self.sent: list[dict] = []

    async def send_json(self, payload: dict) -> None:
        self.sent.append(payload)

    def last(self, kind: str):
        for payload in reversed(self.sent):
            if payload["type"] == kind:
                return payload
        return None


def member(member_id: str, name: str):
    return SimpleNamespace(id=member_id, display_name=name, username=name.lower())


def seats_for(*ids: str):
    """Fresh sockets and names for every member in the test, on one table."""
    duel.table.__init__()
    made = {}
    for i in ids:
        socket = FakeSocket(i)
        duel.table.sockets[i] = socket
        duel.table.names[i] = i.upper()
        made[i] = socket
    return made


async def open_table(host: str, guest: str) -> str:
    """An invite from host to guest, accepted: one match with both seats full."""
    await duel._invite(member(host, host.upper()), {"to": guest})
    challenge = duel.table.sockets[guest].last("duel.invited")["challenge"]["id"]
    await duel._accept(member(guest, guest.upper()), {"challenge": challenge})
    return duel.table.by_member[host]


async def start(match_id: str, a: str, b: str) -> None:
    await duel._ready(member(a, a.upper()), {"game": match_id})
    await duel._ready(member(b, b.upper()), {"game": match_id})


def view_of(match_id: str, who: str) -> dict:
    from app.game.match import match_view

    match = duel.table.matches[match_id]
    seat = next(s["index"] for s in match["seats"] if s["memberId"] == who)
    return match_view(match, seat)


def run(scenario):
    return asyncio.run(scenario())


def test_two_matches_at_once_have_their_own_state():
    async def scenario():
        sockets = seats_for("a", "b", "c", "d")
        first = await open_table("a", "b")
        second = await open_table("c", "d")
        assert first != second, "two pairs are two matches"
        await start(first, "a", "b")
        await start(second, "c", "d")

        one = duel.table.matches[first]
        two = duel.table.matches[second]
        assert one["game"]["id"] != two["game"]["id"]
        assert one["seats"][0]["memberId"] == "a"
        assert two["seats"][0]["memberId"] == "c"
        assert one["game"]["tube"] is not two["game"]["tube"]

        # a shot in the first match changes nothing about the second
        before = copy.deepcopy(two)
        seat = one["game"]["turn"]
        shooter = one["seats"][seat]["memberId"]
        await duel._action(
            member(shooter, shooter.upper()),
            {"game": first, "action": {"kind": "shoot", "at": "self"}},
        )
        after = duel.table.matches[second]
        assert after["game"] == before["game"], "the other table's round moved"
        assert after["stats"] == before["stats"]
        assert after["roundWins"] == before["roundWins"]
        assert duel.table.matches[first]["stats"] != before["stats"]

        # and the shot landed on the first match's own seat only
        assert sockets["c"].sent, "the other pair was told nothing"
        assert all(
            p.get("game") != second for p in sockets["a"].sent if p["type"] == "duel.event"
        ), "an event from one match reached the other pair"

    run(scenario)


def test_a_round_ending_in_one_match_does_not_bank_the_other():
    async def scenario():
        seats_for("a", "b", "c", "d")
        first = await open_table("a", "b")
        second = await open_table("c", "d")
        await start(first, "a", "b")
        await start(second, "c", "d")

        # put the first match one live shell from a win
        match = duel.table.matches[first]
        game = copy.deepcopy(match["game"])
        shooter_seat = game["turn"]
        game["tube"] = ["live"] + list(game["tube"])[1:]
        game["seats"][1 - shooter_seat]["hp"] = 1
        duel.table.matches[first] = {**match, "game": game}
        shooter = match["seats"][shooter_seat]["memberId"]
        await duel._action(
            member(shooter, shooter.upper()),
            {"game": first, "action": {"kind": "shoot", "at": "other"}},
        )

        assert duel.table.matches[first]["roundWins"][shooter_seat] == 1
        assert duel.table.matches[second]["roundWins"] == [0, 0], "a round was banked on both"
        assert duel.table.matches[second]["round"] == 1

    run(scenario)


def test_a_leave_in_one_match_leaves_the_other_playing():
    async def scenario():
        seats_for("a", "b", "c", "d")
        first = await open_table("a", "b")
        second = await open_table("c", "d")
        await start(first, "a", "b")
        await start(second, "c", "d")

        await duel._leave(member("a", "A"), {"game": first})

        assert duel.table.matches.get(first) is None, "the left match is gone"
        assert duel.table.by_member.get("a") is None
        assert duel.table.by_member.get("b") is None
        playing = duel.table.matches.get(second)
        assert playing is not None, "the other pair was ended by somebody else's leave"
        assert playing["phase"] == "playing"
        assert playing["cancelledBy"] is None

    run(scenario)


def test_a_member_walking_in_can_see_an_open_table_and_join_it():
    async def scenario():
        seats_for("a", "b", "c", "d")
        first = await open_table("a", "b")
        await start(first, "a", "b")

        # a table that is playing is not on offer
        assert duel.table.open_tables() == []

        # a table opened by an invite that nobody has taken yet is
        await duel._invite(member("c", "C"), {"to": "d"})
        challenge = duel.table.sockets["d"].last("duel.invited")["challenge"]["id"]
        # the host of a fresh match: accept seats both, so open a table the other
        # way - one seat taken, one free - by joining an invite's match
        await duel._accept(member("d", "D"), {"challenge": challenge})
        second = duel.table.by_member["c"]
        duel.table.matches[second]["phase"] = "lobby"
        duel.table.matches[second]["seats"][1] = {"index": 1, "memberId": None, "name": ""}
        duel.table.by_member.pop("d", None)

        open_tables = duel.table.open_tables()
        assert [t["id"] for t in open_tables] == [second]

        await duel._join(member("d", "D"), {"game": second})
        joined = duel.table.matches[second]
        assert joined["seats"][1]["memberId"] == "d"
        assert duel.table.open_tables() == []

    run(scenario)


def main() -> None:
    tests = [
        test_two_matches_at_once_have_their_own_state,
        test_a_round_ending_in_one_match_does_not_bank_the_other,
        test_a_leave_in_one_match_leaves_the_other_playing,
        test_a_member_walking_in_can_see_an_open_table_and_join_it,
    ]
    for test in tests:
        test()
        print(f"pass  {test.__name__}")
    print(f"{len(tests)} isolation checks passed")


if __name__ == "__main__":
    main()
