"""The rules piece: the load, the deal, the trigger pull, and the items.

A port of `src/office/duelRules.js`, and the authority the browser follows.
Every function is pure: it takes the match and the round, returns new ones, and
reads no clock and no DOM. `rng` is a callable returning 0 <= n < 1, so a test
hands it a fixed sequence and the socket hands it `random.random`.

The events a function returns are what the client plays and animates. They are
the only vocabulary the screen has:

  {"kind": "toss",   seat}
  {"kind": "load",   seat, count, live, blank}
  {"kind": "shot",   by, at, shell}
  {"kind": "damage", seat, amount, hp}
  {"kind": "heal",   seat, amount, hp}
  {"kind": "eject",  shell}
  {"kind": "reveal", seat, shell}          # a glass, or a phone with "at"
  {"kind": "cuff",   seat}
  {"kind": "saw"}
  {"kind": "steal",  seat, item}
  {"kind": "flip",   seat}
  {"kind": "turn",   seat}
  {"kind": "reload", count}
  {"kind": "round",  winner}
  {"kind": "match",  winner}
"""

from __future__ import annotations

import random

from .duel import (
    LIMITS,
    advance_turn,
    can_carry,
    chambered,
    damage,
    empty_tube,
    fire,
    give_item,
    heal,
    item_blocked,
    reload,
    spend_item,
    use_jammer,
)
from . import stats as statbook
from .match import holder_for_load, load_started, round_finished, round_rules

# The size of a load is not in the rules document. Four is our judgement for
# now, and the caller passes the number it wants.
DEFAULT_LOAD = 4


def _clamp_int(value: object, lo: int, hi: int, fallback: int) -> int:
    try:
        number = round(float(value))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return fallback
    return max(lo, min(hi, number))


def load_tube(*, count: int = DEFAULT_LOAD, rng=random.random) -> list[str]:
    """A load the model will accept: 2 to 8 shells, half of them live rounded
    down with at least one live and one blank, shuffled because the order is the
    game."""
    size = _clamp_int(count, LIMITS["tube"]["min"], LIMITS["tube"]["max"], DEFAULT_LOAD)
    live = max(1, size // 2)
    shells = ["live"] * live + ["blank"] * (size - live)
    for i in range(len(shells) - 1, 0, -1):
        j = min(i, max(0, int(rng() * (i + 1))))
        shells[i], shells[j] = shells[j], shells[i]
    return shells


def deal_items(*, match: dict, seat: int = 0, rng=random.random) -> list[str]:
    """The items a load deals, per the round's rules.

    None in round one, two from round two, four from round three, drawn from the
    round's pool. Duplicates are allowed - the pool is a bag, not a hand of
    cards - and nothing is dealt past the four a seat can hold.
    """
    if not match:
        return []
    rules = round_rules(match)
    pool = rules["items"]
    if not pool:
        return []
    game = match.get("game")
    held = len(game["seats"][seat]["items"]) if game and game.get("seats") else 0
    room = max(0, rules["itemSlots"] - held)
    count = min(rules["itemsPerLoad"], room)
    return [pool[min(len(pool) - 1, max(0, int(rng() * len(pool))))] for _ in range(count)]


def _reload_round(
    match: dict, game: dict, *, count: int = DEFAULT_LOAD, rng=random.random
) -> tuple[dict, dict, list]:
    """A fresh load inside the same round: the tube goes in, the holder comes
    from the match's alternation, and health is left alone."""
    first = holder_for_load(match)
    next_match = statbook.bump(load_started(match), first, "loaded", count)
    tube = load_tube(count=count, rng=rng)
    state, _problem = reload(game, tube=tube, first=first)
    live = sum(1 for s in tube if s == "live")
    return (
        next_match,
        state,
        [
            {"kind": "reload", "count": len(tube)},
            {
                "kind": "load",
                "seat": first,
                "count": len(tube),
                "live": live,
                "blank": len(tube) - live,
            },
        ],
    )


def _shift_call(state: dict) -> dict:
    """The phone's call is a position counted from the chambered shell, so every
    shell that leaves the tube moves it one closer. When it arrives at the
    chamber it stops being a call and becomes what that seat can see."""
    called = state["called"]
    if not called:
        return state
    index = called["index"] - 1
    if index <= 0:
        return {**state, "called": None, "revealedTo": called["seat"]}
    return {**state, "called": {**called, "index": index}}


def resolve_shot(
    *,
    match: dict,
    game: dict,
    by: int,
    at: str,
    rng=random.random,
    count: int = DEFAULT_LOAD,
) -> tuple[dict, dict, list, str | None]:
    """The whole trigger pull, in the order the game resolves it."""
    if not match or not game:
        return match, game, [], "there is no round to shoot in"
    if game["phase"] != "turn":
        return match, game, [], "the round is not running"
    if game["turn"] != by:
        return match, game, [], "it is not your turn"
    if at not in ("self", "other"):
        return match, game, [], "a shot is at self or other"
    fired, shell = fire(game)
    if not shell:
        return match, game, [], "there is nothing chambered"

    match = statbook.bump(statbook.bump(match, by, "shots"), by, "ejected")

    target = by if at == "self" else 1 - by
    events = [{"kind": "shot", "by": by, "at": at, "shell": shell}]
    next_game = fired
    keep = False

    if shell == "live":
        amount = (
            next_game["rules"]["damage"]["sawed"]
            if next_game["sawed"]
            else next_game["rules"]["damage"]["live"]
        )
        next_game = damage(next_game, target, amount)
        events.append(
            {
                "kind": "damage",
                "seat": target,
                "amount": amount,
                "hp": next_game["seats"][target]["hp"],
            }
        )
    elif at == "self":
        # a blank at yourself keeps the turn, and blanks chain
        keep = True

    if next_game["phase"] == "over":
        events.append({"kind": "round", "winner": next_game["winner"]})
        banked = round_finished({**match, "game": next_game})
        if banked["phase"] == "over":
            events.append({"kind": "match", "winner": banked["winner"]})
        return banked, next_game, events, None

    # The end of a load always ends the turn, even on a blank at yourself: the
    # next holder is the alternation's, not the shooter's.
    if empty_tube(next_game):
        next_match, reloaded, reload_events = _reload_round(match, next_game, count=count, rng=rng)
        events.append({"kind": "turn", "seat": reloaded["turn"]})
        return next_match, reloaded, [*events, *reload_events], None

    # The turn is settled first and the phone's call moves after it: arriving at
    # the chamber is knowledge the seat keeps, and advance_turn would clear it.
    next_game = _shift_call(advance_turn(next_game, keep=keep))
    events.append({"kind": "turn", "seat": next_game["turn"]})
    return match, next_game, events, None


def _apply_effect(state: dict, by: int, item: str, events: list, rng) -> dict:
    """What an item does, with possession already answered.

    Split out so adrenaline can apply a stolen item without owning it first.
    """
    if item == "cigarettes":
        before = state["seats"][by]["hp"]
        next_state = heal(state, by, 1)
        events.append(
            {
                "kind": "heal",
                "seat": by,
                "amount": next_state["seats"][by]["hp"] - before,
                "hp": next_state["seats"][by]["hp"],
            }
        )
        return next_state
    if item == "jammer":
        events.append({"kind": "cuff", "seat": 1 - by})
        return use_jammer(state, by)
    if item == "glass":
        events.append({"kind": "reveal", "seat": by, "shell": chambered(state)})
        return {**state, "revealedTo": by}
    if item == "saw":
        events.append({"kind": "saw"})
        return {**state, "sawed": True}
    if item == "beer":
        emptied, shell = fire(state)
        events.append({"kind": "eject", "shell": shell})
        return {**emptied, "ejected": shell}
    if item == "inverter":
        tube = list(state["tube"])
        if tube:
            tube[0] = "blank" if tube[0] == "live" else "live"
        events.append({"kind": "flip", "seat": by})
        return {**state, "tube": tube}
    if item == "phone":
        size = len(state["tube"])
        index = 1 + min(size - 2, max(0, int(rng() * max(1, size - 1))))
        shell = state["tube"][index]
        events.append({"kind": "reveal", "seat": by, "shell": shell, "at": index})
        return {**state, "called": {"seat": by, "index": index, "shell": shell}}
    return state


def use_item(
    *,
    match: dict,
    game: dict,
    by: int,
    item: str,
    rng=random.random,
    steal: str | None = None,
    count: int = DEFAULT_LOAD,
) -> tuple[dict, dict, list, str | None]:
    """One item, used by the seat whose turn it is.

    An item never ends the turn by itself, with one exception: a beer over the
    last shell empties the tube, and the end of a load always ends the turn.

    Adrenaline takes one of the other seat's items and uses it at once. The
    thief picks it in the real game; the caller may pass `steal`, and without it
    the pick is random. A stolen adrenaline is not chained - it goes into the
    thief's hand if there is room, and is spent for nothing if there is not.
    """
    if not match or not game:
        return match, game, [], "there is no round to play in"
    problem = item_blocked(game, by, item)
    if problem:
        return match, game, [], problem

    events = [{"kind": "item", "seat": by, "item": item}]
    next_game = spend_item(game, by, item)
    applied = item

    if item == "adrenaline":
        other = 1 - by
        theirs = next_game["seats"][other]["items"]
        if not theirs:
            return match, game, events, "they have nothing to take"
        if steal and steal in theirs:
            pick = steal
        else:
            pick = theirs[min(len(theirs) - 1, max(0, int(rng() * len(theirs))))]
        taken = spend_item(next_game, other, pick)
        events.append({"kind": "steal", "seat": by, "item": pick})
        applied = pick
        if pick == "adrenaline":
            next_game = give_item(taken, by, pick) if can_carry(taken, by) else taken
        else:
            next_game = _apply_effect(taken, by, pick, events, rng)
    else:
        next_game = _apply_effect(next_game, by, item, events, rng)

    if applied == "cigarettes":
        match = statbook.bump(match, by, "cigarettes")
    elif applied == "beer":
        match = statbook.bump(statbook.bump(match, by, "ejected"), by, "beerMl", statbook.BEER_ML)

    # The end of a load always ends the turn, and a beer can be the thing that
    # ends it - whether the seat used it or stole it with adrenaline.
    if empty_tube(next_game):
        next_match, reloaded, reload_events = _reload_round(match, next_game, count=count, rng=rng)
        events.append({"kind": "turn", "seat": reloaded["turn"]})
        return next_match, reloaded, [*events, *reload_events], None
    return match, next_game, events, None
