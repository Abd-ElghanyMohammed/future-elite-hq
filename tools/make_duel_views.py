"""Write the view fixture the client's redaction test attacks.

The server is the authority, so the shapes it sends are generated here rather
than typed into a JavaScript test by hand: a fixture that drifts from the real
view is worse than no fixture, because it passes. `tests/test_duel_rules.py`
regenerates the same object and fails if the file on disk disagrees.

Run: python3 tools/make_duel_views.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.game.duel import append_log, damage, give_item, pause, public_view
from app.game.match import begin_round, match_view, new_match, take_seat_in_match

OUT = Path(__file__).with_name("fixtures") / "duel-views.json"


def rich_match() -> dict:
    """The deepest state a match can be in, so nothing is hidden by an empty path."""
    match = new_match(id="match-redaction")
    match = take_seat_in_match(match, 0, member_id="m-a", name="A", now=0)
    match = take_seat_in_match(match, 1, member_id="m-b", name="B", now=0)
    tube = ["live", "blank", "live", "blank", "live", "blank"]
    first, _problem = begin_round(match, tube=list(tube), rng=lambda: 0.1, now=1000)
    second, _problem2 = begin_round(
        {**first, "phase": "between", "roundWins": [0, 0]},
        tube=list(tube),
        rng=lambda: 0.1,
        now=1000,
    )
    game = second["game"]
    game = give_item(game, 0, "beer")
    game = give_item(game, 0, "glass")
    game = give_item(game, 1, "saw")
    game = damage(game, 1, 1, 1100)
    game = append_log(game, kind="shot", seat=0, detail="live", now=1200)
    game = {**game, "revealedTo": 0, "ejected": "blank", "sawed": True, "cuffed": 1}
    game = pause(game, 0, "away", 1300)
    return {**second, "game": game, "away": [{"since": 1300, "deadline": 61300}, None]}


def running_match() -> dict:
    """A match with a round in progress and seat 0 to move."""
    match = new_match(id="match-running")
    match = take_seat_in_match(match, 0, member_id="m-a", name="A", now=0)
    match = take_seat_in_match(match, 1, member_id="m-b", name="B", now=0)
    started, _problem = begin_round(match, tube=["live", "blank", "live", "blank"], rng=lambda: 0.1, now=0)
    return started


def running_view() -> dict:
    """A plain round with seat 0 to move, so the fixture carries a view that is
    not paused and therefore has legal actions in it."""
    match = new_match(id="match-running")
    match = take_seat_in_match(match, 0, member_id="m-a", name="A", now=0)
    match = take_seat_in_match(match, 1, member_id="m-b", name="B", now=0)
    started, _problem = begin_round(
        match, tube=["live", "blank", "live", "blank"], rng=lambda: 0.1, now=0
    )
    return public_view(started["game"], 0)


def views() -> dict:
    match = rich_match()
    return {
        "publicView running": running_view(),
        "matchView running": match_view(running_match(), 0),
        "publicView seat 0": public_view(match["game"], 0),
        "publicView seat 1": public_view(match["game"], 1),
        "publicView onlooker": public_view(match["game"], None),
        "matchView seat 0": match_view(match, 0),
        "matchView seat 1": match_view(match, 1),
        "matchView onlooker": match_view(match, None),
    }


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(views(), indent=2, sort_keys=True) + "\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
