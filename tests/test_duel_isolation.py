"""One table, and everybody else waits: the room's own promise.

The room is one table. That was settled for the product and it is written in
`src/office/duelPlan.js` as well as here: one table, and two pairs playing at
once is a game-server idea, not this room. These checks are what that promise
actually means, driven through the socket's own handlers with fake sockets:

- the two members who take the table are the only ones in a match, each with
  their own seat, their own tube, their own counters;
- a third member is refused when they try to start a second match, is told why
  in words they can act on, and is not seated anywhere by the refusal;
- that same third member can take a free seat at a table that is still in its
  lobby, which is the way in the refusal points them at;
- a round won at the table banks one round, once;
- a leave ends that one match and clears both seats.

The earlier version of this file asserted two matches at once. It was written
against the multi-table idea the room had before the one-table decision, and it
failed on the second invite for that reason alone - the server was right and the
test was describing a product that does not exist. If a second table is ever
wanted, this file is the first thing that has to change, and it should change
with `DUEL_TABLE_COUNT` and `DUEL_TABLES`, not before them.
"""

from __future__ import annotations

import asyncio
import copy
from types import SimpleNamespace

from app.api import duel_table as duel

TABLE_TAKEN_WHILE_PLAYING = (
    "The table is taken by A and B, who are playing. "
    "Come back when their match ends, or ask them when they are done."
)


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

    def kinds(self) -> list[str]:
        return [p["type"] for p in self.sent]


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


def run(scenario):
    return asyncio.run(scenario())


def test_two_members_at_the_table_are_the_only_ones_in_a_match():
    async def scenario():
        seats_for("a", "b", "c", "d")
        only = await open_table("a", "b")
        await start(only, "a", "b")

        assert list(duel.table.matches) == [only], "the room opened more than one match"
        match = duel.table.matches[only]
        assert match["phase"] == "playing"
        assert [s["memberId"] for s in match["seats"]] == ["a", "b"]
        assert match["game"]["tube"] and match["stats"]
        assert duel.table.by_member == {"a": only, "b": only}

        # c and d are online and in no match at all
        assert "c" not in duel.table.by_member
        assert "d" not in duel.table.by_member

    run(scenario)


def test_a_third_member_is_refused_and_left_unseated():
    async def scenario():
        sockets = seats_for("a", "b", "c", "d")
        only = await open_table("a", "b")
        await start(only, "a", "b")

        await duel._invite(member("c", "C"), {"to": "d"})

        refusal = sockets["c"].last("duel.error")
        assert refusal is not None, "the third member was told nothing"
        assert refusal["code"] == "table_taken"
        assert refusal["detail"] == TABLE_TAKEN_WHILE_PLAYING
        assert sockets["d"].last("duel.invited") is None, "d was offered a table that is taken"
        assert "c" not in duel.table.by_member
        assert "d" not in duel.table.by_member
        assert list(duel.table.matches) == [only], "a second match was created anyway"

        # and the table they were refused is still the two of them, untouched
        assert duel.table.matches[only]["phase"] == "playing"
        assert [s["memberId"] for s in duel.table.matches[only]["seats"]] == ["a", "b"]

    run(scenario)


def test_a_third_member_can_take_a_free_seat_at_a_lobby_table():
    async def scenario():
        seats_for("a", "b", "c", "d")
        only = await open_table("a", "b")

        # a table that is still in its lobby, with the far seat empty, is on offer
        duel.table.matches[only]["phase"] = "lobby"
        duel.table.matches[only]["seats"][1] = {"index": 1, "memberId": None, "name": ""}
        duel.table.by_member.pop("b", None)

        open_tables = duel.table.open_tables()
        assert [t["id"] for t in open_tables] == [only]
        assert open_tables[0]["open"] == 1
        assert duel.table.table_states()[0]["open"] is True

        await duel._join(member("d", "D"), {"game": only})

        joined = duel.table.matches[only]
        assert joined["seats"][1]["memberId"] == "d"
        assert duel.table.by_member["d"] == only
        assert duel.table.open_tables() == []

    run(scenario)


def test_a_round_won_at_the_table_banks_one_round_once():
    async def scenario():
        seats_for("a", "b")
        only = await open_table("a", "b")
        await start(only, "a", "b")

        # one live shell from a win, with the other seat on its last health
        match = duel.table.matches[only]
        game = copy.deepcopy(match["game"])
        shooter_seat = game["turn"]
        game["tube"] = ["live"] + list(game["tube"])[1:]
        game["seats"][1 - shooter_seat]["hp"] = 1
        duel.table.matches[only] = {**match, "game": game}
        shooter = match["seats"][shooter_seat]["memberId"]
        await duel._action(
            member(shooter, shooter.upper()),
            {"game": only, "action": {"kind": "shoot", "at": "other"}},
        )

        after = duel.table.matches[only]
        assert after["roundWins"][shooter_seat] == 1, "the round was not banked"
        assert after["roundWins"][1 - shooter_seat] == 0, "the other seat was credited too"
        assert after["round"] == 1, "the round counter moved on a single win"
        assert list(duel.table.matches) == [only]

    run(scenario)


def test_a_leave_ends_the_match_and_clears_both_seats():
    async def scenario():
        seats_for("a", "b")
        only = await open_table("a", "b")
        await start(only, "a", "b")

        await duel._leave(member("a", "A"), {"game": only})

        assert duel.table.matches.get(only) is None, "the left match is gone"
        assert duel.table.by_member.get("a") is None
        assert duel.table.by_member.get("b") is None
        # and the table is free again for the next pair
        assert duel.table.free_table() == 0

    run(scenario)


def main() -> None:
    tests = [
        test_two_members_at_the_table_are_the_only_ones_in_a_match,
        test_a_third_member_is_refused_and_left_unseated,
        test_a_third_member_can_take_a_free_seat_at_a_lobby_table,
        test_a_round_won_at_the_table_banks_one_round_once,
        test_a_leave_ends_the_match_and_clears_both_seats,
    ]
    for test in tests:
        test()
        print(f"pass  {test.__name__}")
    print(f"{len(tests)} isolation checks passed")


if __name__ == "__main__":
    main()
