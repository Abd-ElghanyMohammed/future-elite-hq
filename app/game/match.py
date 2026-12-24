"""The match around a round: best of three, the rules each round is played
under, who holds the gun on each load, and what a seat that goes away costs.

A port of `src/office/duelMatch.js`. `duel.py` is one round and knows nothing
about rounds two and three; this is the layer that counts them.
"""

from __future__ import annotations

import copy
import random

from .duel import (
    ITEMS,
    close_steal,
    give_item,
    mark_seated,
    new_game,
    pause,
    public_view,
    resume,
    start,
    take_seat,
)
from .duel import RULES as DUEL_RULES
from . import stats as statbook

ITEMS_PER_LOAD = [0, 2, 4]
HP_BY_ROUND = [2, 4, 4]

BASE_ITEMS = ["cigarettes", "jammer", "glass", "beer", "saw"]
LATER_ITEMS = ["adrenaline", "phone", "inverter"]
# The pool is the one he published: cigarettes, glass, beer, saw, burner phone,
# inverter, adrenaline, jammer. Handcuffs are out, and the jammer is the item
# that takes the other seat's turn.
#
# It arrives in two parts, which is the original's shape and what the greeter
# says out loud ("من الجولة التالتة بينزل الأدرينالين"): round two deals from the
# four that need no explaining, and the third round - the only round he gives a
# count for, four a load - deals from all eight.
BASE_POOL = ["cigarettes", "glass", "beer", "saw"]
LATER_POOL = ["phone", "inverter", "adrenaline", "jammer"]
MULTIPLAYER_POOL = [*BASE_POOL, *LATER_POOL]
MULTIPLAYER_LATER = list(LATER_POOL)
# Faded charges, by round. They are his, and they are the third round's alone: the
# health a round gives is the round's number plus the faded charges on top, and a
# faded charge never heals back. Once only the faded are left, a cigarette does
# nothing and the next damage ends the round. Rounds one and two have none.
FADED_BY_ROUND = [0, 0, 2]

INVITE_SECONDS = 60
STEAL_SECONDS = 7

MATCH = {
    "bestOf": 3,
    "hpByRound": HP_BY_ROUND,
    "itemsPerLoadByRound": ITEMS_PER_LOAD,
    "advancedFromRound": 3,
    "itemSlots": 4,
    "holdSeconds": 60,
}

PHASES = ["lobby", "playing", "between", "over", "cancelled"]


def new_match(*, id: str | None = None, now: int = 0) -> dict:
    return {
        "id": id,
        "bestOf": MATCH["bestOf"],
        "phase": "lobby",
        "round": 1,
        "roundWins": [0, 0],
        "rounds": [],
        "seats": [
            {"index": 0, "memberId": None, "name": ""},
            {"index": 1, "memberId": None, "name": ""},
        ],
        "coin": None,
        "loadsPlayed": 0,
        "game": None,
        "away": [None, None],
        "invitedAt": None,
        "cancelledBy": None,
        "winner": None,
        "stats": [statbook.empty(), statbook.empty()],
        "updatedAt": now,
    }


def round_rules(match: dict) -> dict:
    """The rules this round is played under."""
    round_no = max(1, min(MATCH["bestOf"], match["round"]))
    hp = MATCH["hpByRound"][min(round_no, len(MATCH["hpByRound"])) - 1]
    faded = FADED_BY_ROUND[min(round_no, len(FADED_BY_ROUND)) - 1]
    per_load = MATCH["itemsPerLoadByRound"][min(round_no, len(MATCH["itemsPerLoadByRound"])) - 1]
    advanced = round_no >= MATCH["advancedFromRound"]
    return {
        # his numbers are the health a round gives; the third round's two faded
        # charges sit on top of them and are the part that never comes back
        "hp": hp + faded,
        "hpMax": hp + faded,
        "faded": faded,
        "itemsPerLoad": per_load,
        "items": [*MULTIPLAYER_POOL] if advanced else list(BASE_POOL),
        "itemSlots": MATCH["itemSlots"],
        "damage": {"live": 1, "sawed": 2},
    }


def holder_for_load(match: dict) -> int:
    """Who holds the gun: the coin for the first load, then strictly alternating."""
    coin = 0 if match["coin"] is None else match["coin"]
    return (coin + match["loadsPlayed"]) % 2


def load_started(match: dict, now: int | None = None) -> dict:
    stamp = match["updatedAt"] if now is None else now
    return {**match, "loadsPlayed": match["loadsPlayed"] + 1, "updatedAt": stamp}


def coin_for(rng) -> int:
    """The toss: only the server calls this, once, and the result is `match.coin`."""
    return 0 if rng() < 0.5 else 1


def take_seat_in_match(
    match: dict, seat: int, *, member_id: str, name: str = "", now: int | None = None
) -> dict:
    if seat not in (0, 1) or match["phase"] != "lobby" or not member_id:
        return match
    if any(s["memberId"] == member_id and s["index"] != seat for s in match["seats"]):
        return match
    next_match = copy.deepcopy(match)
    next_match["seats"][seat] = {"index": seat, "memberId": member_id, "name": name}
    stamp = match["updatedAt"] if now is None else now
    if next_match["invitedAt"] is None and any(s["memberId"] for s in next_match["seats"]):
        next_match["invitedAt"] = stamp
    return next_match


def seats_full(match: dict) -> bool:
    return all(s["memberId"] for s in match["seats"])


def seat_of_member(match: dict, member_id: str) -> int | None:
    for seat in match["seats"]:
        if seat["memberId"] == member_id:
            return seat["index"]
    return None


def deal_hand(match: dict, seat: int, rng=None) -> list[str]:
    """The items one seat is dealt when a round begins.

    Nothing in round one, two from the base four in round two, four from all
    eight in round three - the round's own rules say which pool and how many, and
    nothing is dealt past what a seat can hold. The hand is dealt once per round:
    a reload inside the round leaves it alone.
    """
    rng = rng or random.random
    if not match or seat not in (0, 1):
        return []
    rules = round_rules(match)
    pool = rules["items"]
    if not pool or not rules["itemsPerLoad"]:
        return []
    game = match.get("game")
    held = len(game["seats"][seat]["items"]) if game and game.get("seats") else 0
    count = min(rules["itemsPerLoad"], max(0, rules["itemSlots"] - held))
    return [pool[min(len(pool) - 1, max(0, int(rng() * len(pool))))] for _ in range(count)]


def begin_round(
    match: dict, *, tube: list, now: int | None = None, rng=None
) -> tuple[dict, str | None]:
    """Put a load in and begin the round. The caller supplies the tube and the toss."""
    rng = rng or random.random
    if match["phase"] not in ("lobby", "between"):
        return match, "not between rounds"
    if not seats_full(match):
        return match, "both seats are not taken"
    round_no = match["round"] + 1 if match["phase"] == "between" else 1
    coin = coin_for(rng) if match["coin"] is None else match["coin"]
    stamp = match["updatedAt"] if now is None else now
    # the ready list belongs to the round that is starting, not to the one that
    # just ended: carried over, the seats' old presses would satisfy the gate and
    # the first press would start the round for both of them
    base = {
        **match,
        "round": round_no,
        "coin": coin,
        "phase": "playing",
        "winner": None,
        "ready": [],
    }

    game = new_game(id=f"{match['id'] or 'match'}:r{round_no}", rules=round_rules(base), now=stamp)
    for seat in (0, 1):
        who = match["seats"][seat]
        game = take_seat(game, seat, member_id=who["memberId"], name=who["name"], now=stamp)
        game = mark_seated(game, seat, stamp)
    state, problem = start(game, tube=tube, first=holder_for_load(base), now=stamp)
    if problem:
        return match, problem
    # the round's hands: nobody called this, so no item ever entered play
    for seat in (0, 1):
        for item in deal_hand({**base, "game": state}, seat, rng):
            state = give_item(state, seat, item)
    loaded = load_started({**base, "game": state}, stamp)
    return statbook.bump(loaded, holder_for_load(base), "loaded", len(tube)), None


def round_finished(match: dict, now: int | None = None) -> dict:
    """The round has ended: bank it, and say whether that was the match."""
    game = match["game"]
    if not game or game["phase"] != "over":
        return match
    winner = game["winner"]
    if winner not in (0, 1):
        return match
    round_wins = list(match["roundWins"])
    round_wins[winner] += 1
    rounds = [*match["rounds"], {"round": match["round"], "winner": winner}]
    done = round_wins[winner] >= (match["bestOf"] + 1) // 2
    return {
        **match,
        "roundWins": round_wins,
        "rounds": rounds,
        "phase": "over" if done else "between",
        "winner": winner if done else None,
        "updatedAt": match["updatedAt"] if now is None else now,
    }


def match_winner(match: dict) -> int | None:
    return match["winner"]


def invite_expired(match: dict, now: int) -> dict:
    if match["phase"] != "lobby" or match["invitedAt"] is None:
        return match
    if now < match["invitedAt"] + INVITE_SECONDS * 1000:
        return match
    return {**match, "phase": "cancelled", "updatedAt": now}


def cancel_invite(match: dict, seat: int, now: int | None = None) -> dict:
    if match["phase"] != "lobby" or seat not in (0, 1):
        return match
    if not match["seats"][seat]["memberId"] or match["seats"][1 - seat]["memberId"]:
        return match
    stamp = match["updatedAt"] if now is None else now
    return {**match, "phase": "cancelled", "cancelledBy": seat, "updatedAt": stamp}


def away(match: dict, seat: int, now: int) -> dict:
    """Hold the seat for sixty seconds and pause the round where it is."""
    if seat not in (0, 1) or match["phase"] in ("over", "cancelled") or match["away"][seat]:
        return match
    held = list(match["away"])
    held[seat] = {"since": now, "deadline": now + MATCH["holdSeconds"] * 1000}
    both = bool(held[0] and held[1])
    game = match["game"]
    if game and game["steal"]:
        game = close_steal(game, now)
    if game and game["phase"] == "turn":
        game = pause(game, seat, "away", now)
    return {
        **match,
        "away": held,
        "game": game,
        "phase": "cancelled" if both else match["phase"],
        "winner": None if both else match["winner"],
        "updatedAt": now,
    }


def back(match: dict, seat: int, now: int | None = None) -> dict:
    if seat not in (0, 1) or not match["away"][seat]:
        return match
    held = list(match["away"])
    held[seat] = None
    game = match["game"]
    if (
        game
        and game["phase"] == "paused"
        and (not game.get("paused") or game["paused"]["seat"] == seat)
    ):
        game = resume(game, now)
    return {
        **match,
        "away": held,
        "game": game,
        "updatedAt": match["updatedAt"] if now is None else now,
    }


def check_hold(match: dict, now: int) -> dict:
    """Called on a timer: a held seat whose sixty seconds are up forfeits."""
    if match["phase"] in ("over", "cancelled"):
        return match
    late = next((i for i, a in enumerate(match["away"]) if a and now >= a["deadline"]), None)
    if late is None:
        return match
    return {**match, "phase": "over", "winner": 1 - late, "updatedAt": now}


def match_view(match: dict, seat: int | None = None) -> dict:
    """The whole match as one screen sees it, the round redacted for this seat."""
    you = seat if seat in (0, 1) else None
    rules = round_rules(match)
    return {
        "id": match["id"],
        "phase": match["phase"],
        "bestOf": match["bestOf"],
        "round": match["round"],
        "roundWins": list(match["roundWins"]),
        "rounds": [dict(r) for r in match["rounds"]],
        "winner": match["winner"],
        "you": you,
        "seats": [dict(s) for s in match["seats"]],
        "holdSeconds": MATCH["holdSeconds"],
        "inviteSeconds": INVITE_SECONDS,
        "stealSeconds": STEAL_SECONDS,
        "cancelledBy": match["cancelledBy"],
        "away": [
            {"seat": i, "until": a["deadline"]} if a else None for i, a in enumerate(match["away"])
        ],
        "rules": rules,
        "items": [i for i in rules["items"] if i in ITEMS],
        "game": public_view(match["game"], you) if match["game"] else None,
        "stats": statbook.rows(match),
        "ready": sorted(match.get("ready") or []),
        "rematch": sorted(match.get("rematch") or []),
        "table": match.get("table", 0),
        "updatedAt": match["updatedAt"],
    }
