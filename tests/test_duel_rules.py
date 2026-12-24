"""The duel's rules, as the server plays them.

This is the authority's own test: the load, the deal, the trigger pull and the
items, played through `app/game/rules.py` the way the websocket will play them.
The cases are the ones `tools/duel-rules.test.mjs` used to carry, so the port
was checked against the model it replaces rather than against itself.
"""

from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

from app.game import rules
from app.game import facts
from app.game.duel import check_tube, damage, give_item, public_view
from app.game.match import begin_round, match_view, new_match, round_rules, take_seat_in_match

TUBE = ["live", "blank", "live", "blank"]


def room_for(game, seat=0):
    """The round deals its own hand now, so a test that hands out a particular
    item has to start from an empty hand or it hits the four-item cap."""
    game["seats"][seat]["items"] = []
    return game


def fixed(value):
    return lambda: value


def ready():
    match = new_match(id="match-1")
    match = take_seat_in_match(match, 0, member_id="m-a", name="A", now=0)
    match = take_seat_in_match(match, 1, member_id="m-b", name="B", now=0)
    return match


def started(tube=None, first=0, round_no=1):
    """A round already running: the tube is fixed, so every expectation below is
    about the rules and not about the shuffle."""
    before = {
        **ready(),
        "round": max(1, round_no - 1),
        "coin": first,
        "phase": "between" if round_no > 1 else "lobby",
    }
    match, problem = begin_round(before, tube=list(tube or TUBE), now=0, rng=fixed(0.5))
    assert problem is None, problem
    return match


# ---- the load --------------------------------------------------------------


def test_a_generated_load_is_half_live_and_legal():
    for count in (2, 3, 4, 5, 6, 7, 8):
        tube = rules.load_tube(count=count, rng=fixed(0.42))
        assert len(tube) == count
        assert tube.count("live") == max(1, count // 2)
        assert check_tube(tube) is None


def test_a_load_size_outside_the_tube_is_clamped_not_trusted():
    assert len(rules.load_tube(count=1)) == 2
    assert len(rules.load_tube(count=99)) == 8
    assert len(rules.load_tube(count="x")) == rules.DEFAULT_LOAD
    assert len(rules.load_tube()) == rules.DEFAULT_LOAD


def test_the_shuffle_changes_the_order_and_a_broken_rng_cannot_break_the_load():
    low = rules.load_tube(count=8, rng=fixed(0.9))
    high = rules.load_tube(count=8, rng=fixed(0.0))
    assert low != high
    assert check_tube(low) is None
    assert check_tube(high) is None
    assert check_tube(rules.load_tube(count=4, rng=fixed(1))) is None


# ---- the deal --------------------------------------------------------------


def test_a_load_deals_nothing_in_round_one_two_in_round_two_and_four_in_round_three():
    def at(round_no):
        return rules.deal_items(
            match={**ready(), "round": round_no, "game": None}, seat=0, rng=fixed(0.0)
        )

    assert at(1) == []
    assert len(at(2)) == 2
    assert len(at(3)) == 4


def test_the_deal_never_passes_the_four_a_seat_can_hold_and_draws_from_the_round_pool():
    match = {**ready(), "round": 3, "game": None}
    pool = round_rules(match)["items"]
    dealt = rules.deal_items(match=match, seat=0, rng=fixed(0.999))
    assert all(item in pool for item in dealt)
    # expired medicine and handcuffs are not in his pool; the jammer is
    assert "medicine" not in dealt and "cuffs" not in dealt

    round_match = started(round_no=3)
    game = round_match["game"]
    game["seats"][0]["items"] = []  # start empty: the round itself dealt a hand
    for item in ("beer", "saw", "glass"):
        game = give_item(game, 0, item)
    assert len(rules.deal_items(match={**round_match, "game": game}, seat=0, rng=fixed(0.0))) == 1


# ---- the trigger pull ------------------------------------------------------


def test_a_blank_at_yourself_keeps_the_turn_and_the_tube_shrinks():
    match = started(["blank", "live", "live", "blank"])
    _m, game, events, problem = rules.resolve_shot(match=match, game=match["game"], by=0, at="self")
    assert problem is None
    assert game["turn"] == 0
    assert len(game["tube"]) == 3
    assert game["seats"][0]["hp"] == game["seats"][0]["hpMax"]
    assert any(e["kind"] == "shot" and e["shell"] == "blank" for e in events)


def test_a_live_at_the_other_seat_takes_one_health_and_passes_the_turn():
    match = started(["live", "blank", "live", "blank"], round_no=2)
    _m, game, events, _p = rules.resolve_shot(match=match, game=match["game"], by=0, at="other")
    assert game["seats"][1]["hp"] == game["seats"][1]["hpMax"] - 1
    assert game["turn"] == 1
    assert any(e["kind"] == "damage" and e["seat"] == 1 and e["amount"] == 1 for e in events)


def test_a_live_at_yourself_costs_the_health_and_the_turn():
    match = started(["live", "blank", "live", "blank"], round_no=2)
    _m, game, _e, _p = rules.resolve_shot(match=match, game=match["game"], by=0, at="self")
    assert game["seats"][0]["hp"] == game["seats"][0]["hpMax"] - 1
    assert game["turn"] == 1


def test_the_saw_doubles_the_next_live_shell_and_dies_with_the_turn():
    match = started(["live", "blank", "live", "blank"], round_no=3)
    _m, sawed, _e, problem = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "saw"), by=0, item="saw"
    )
    assert problem is None
    assert sawed["sawed"] is True
    _m2, game, _e2, _p2 = rules.resolve_shot(match=match, game=sawed, by=0, at="other")
    assert game["seats"][1]["hp"] == game["seats"][1]["hpMax"] - 2
    assert game["sawed"] is False


def test_only_the_seat_whose_turn_it_is_may_shoot_and_only_at_self_or_other():
    match = started()
    _m, _g, _e, problem = rules.resolve_shot(match=match, game=match["game"], by=1, at="other")
    assert problem == "it is not your turn"
    _m2, _g2, _e2, problem2 = rules.resolve_shot(match=match, game=match["game"], by=0, at="sky")
    assert problem2 == "a shot is at self or other"


def test_the_last_shell_of_a_load_reloads_alternates_the_holder_and_keeps_the_health():
    match = started(["blank", "live"], round_no=2)
    _m1, first, _e1, _p1 = rules.resolve_shot(match=match, game=match["game"], by=0, at="self")
    assert first["turn"] == 0
    next_match, game, events, problem = rules.resolve_shot(match=match, game=first, by=0, at="self")
    assert problem is None
    assert len(game["tube"]) == rules.DEFAULT_LOAD
    assert game["load"] == match["game"]["load"] + 1
    assert game["turn"] == 1
    assert next_match["loadsPlayed"] == 2
    assert game["seats"][0]["hp"] == first["seats"][0]["hp"] - 1
    assert game["seats"][0]["hp"] < game["seats"][0]["hpMax"]
    assert any(e["kind"] == "reload" for e in events)


def test_a_round_ends_on_a_live_shell_that_takes_the_last_health_and_the_match_banks_it():
    match = started(["live", "blank", "live", "blank"], round_no=1)
    # one point left, where the next damage ends the round (round one has no
    # faded band at all)
    match["game"]["seats"][1]["hp"] = 1
    _m, sawed, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "saw"), by=0, item="saw"
    )
    next_match, game, events, _p2 = rules.resolve_shot(match=match, game=sawed, by=0, at="other")
    assert game["phase"] == "over"
    assert game["winner"] == 0
    assert any(e["kind"] == "round" and e["winner"] == 0 for e in events)
    assert next_match["roundWins"] == [1, 0]
    assert next_match["phase"] == "between"


def test_the_second_round_win_ends_the_match_not_the_round():
    match = started(["live", "blank", "live", "blank"], round_no=1)
    match = {**match, "roundWins": [1, 0]}
    match["game"]["seats"][1]["hp"] = 1
    _m, sawed, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "saw"), by=0, item="saw"
    )
    next_match, _g, events, _p2 = rules.resolve_shot(match=match, game=sawed, by=0, at="other")
    assert next_match["phase"] == "over"
    assert next_match["winner"] == 0
    assert any(e["kind"] == "match" and e["winner"] == 0 for e in events)


# ---- the items -------------------------------------------------------------


def test_a_cigarette_heals_one_and_clamps_at_the_maximum():
    match = started(round_no=3)
    # a round three hand is full, so make room for the cigarette this is about
    match["game"]["seats"][0]["items"] = []
    hurt = copy.deepcopy(match)
    # one point above the faded band, which is the lowest a cigarette still works
    hurt["game"]["seats"][0]["hp"] = hurt["game"]["seats"][0]["faded"] + 1
    _m, healed, _e, problem = rules.use_item(
        match=hurt, game=give_item(room_for(hurt["game"], 0), 0, "cigarettes"), by=0, item="cigarettes"
    )
    assert problem is None
    assert healed["seats"][0]["hp"] == hurt["game"]["seats"][0]["faded"] + 2
    _m2, full, _e2, _p2 = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "cigarettes"), by=0, item="cigarettes"
    )
    assert full["seats"][0]["hp"] == full["seats"][0]["hpMax"]
    assert "cigarettes" not in full["seats"][0]["items"]


def test_the_jammer_skips_the_other_seat_and_sets_the_no_repeat_mark():
    match = started(round_no=2)
    _m, game, _e, problem = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "jammer"), by=0, item="jammer"
    )
    assert problem is None
    assert game["cuffed"] == 1
    assert game["cuffLastBy"] == 0
    assert game["turn"] == 0


def test_the_glass_shows_the_chambered_shell_to_the_seat_that_used_it_only():
    match = started(["live", "blank", "live", "blank"], round_no=2)
    _m, game, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "glass"), by=0, item="glass"
    )
    assert public_view(game, 0)["chamber"] == "live"
    assert public_view(game, 1)["chamber"] is None


def test_a_beer_ejects_the_chambered_shell_and_shows_it_to_both():
    match = started(["live", "blank", "live", "blank"], round_no=2)
    _m, game, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "beer"), by=0, item="beer"
    )
    assert len(game["tube"]) == 3
    assert game["ejected"] == "live"
    assert public_view(game, 1)["ejected"] == "live"
    assert game["turn"] == 0


def test_a_beer_over_the_last_shell_ends_the_turn_and_reloads():
    match = started(["blank", "live"], round_no=2)
    m1, first, _e1, _p1 = rules.resolve_shot(match=match, game=match["game"], by=0, at="self")
    _m, game, _e, _p = rules.use_item(match=m1, game=give_item(room_for(first, 0), 0, "beer"), by=0, item="beer")
    assert len(game["tube"]) == rules.DEFAULT_LOAD
    assert game["turn"] == 1


def test_the_inverter_flips_the_chambered_shell():
    match = started(["live", "blank", "live", "blank"], round_no=2)
    _m, game, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "inverter"), by=0, item="inverter"
    )
    assert game["tube"][0] == "blank"
    _m2, back, _e2, _p2 = rules.use_item(
        match=match, game=give_item(room_for(game, 0), 0, "inverter"), by=0, item="inverter"
    )
    assert back["tube"][0] == "live"


def test_the_phone_names_a_shell_after_the_chambered_one_and_only_that_seat_hears_it():
    match = started(["live", "blank", "live", "blank"], round_no=3)
    _m, game, _e, problem = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "phone"), by=0, item="phone"
    )
    assert problem is None
    called = public_view(game, 0)["called"]
    assert called is not None and 1 <= called["index"] <= 3
    assert called["shell"] == game["tube"][called["index"]]
    assert public_view(game, 1)["called"] is None
    assert public_view(game, None)["called"] is None


def test_the_phone_call_walks_toward_the_chamber_and_arrives():
    tube = ["blank", "blank", "blank", "blank", "live", "live", "live", "live"]
    match = started(tube, round_no=3)
    m1, game, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(match["game"], 0), 0, "phone"), by=0, item="phone", rng=fixed(0.2)
    )
    assert public_view(game, 0)["called"]["index"] == 2
    m2, shot, _e2, _p2 = rules.resolve_shot(match=m1, game=game, by=0, at="self")
    assert public_view(shot, 0)["called"]["index"] == 1
    _m3, shot2, _e3, _p3 = rules.resolve_shot(match=m2, game=shot, by=0, at="self")
    assert public_view(shot2, 0)["called"] is None
    assert public_view(shot2, 0)["chamber"] == "blank"
    assert public_view(shot2, 1)["chamber"] is None


def test_adrenaline_takes_one_of_the_other_seat_items_and_uses_it_at_once():
    match = started(round_no=3)
    match["game"]["seats"][0]["items"] = []
    match["game"]["seats"][1]["items"] = []
    game = give_item(give_item(room_for(match["game"], 0), 0, "adrenaline"), 1, "beer")
    _m, out, events, problem = rules.use_item(
        match=match, game=game, by=0, item="adrenaline", steal="beer"
    )
    assert problem is None
    assert "beer" not in out["seats"][1]["items"]
    assert len(out["tube"]) == 3
    assert any(e["kind"] == "steal" and e["item"] == "beer" for e in events)


def test_a_stolen_adrenaline_goes_into_the_hand_instead_of_chaining():
    match = started(round_no=3)
    # the hand is dealt now, so make room for the two this test hands out
    match["game"]["seats"][0]["items"] = []
    match["game"]["seats"][1]["items"] = []
    game = give_item(give_item(room_for(match["game"], 0), 0, "adrenaline"), 1, "adrenaline")
    _m, out, _e, _p = rules.use_item(match=match, game=game, by=0, item="adrenaline")
    assert "adrenaline" in out["seats"][0]["items"]
    assert "adrenaline" not in out["seats"][1]["items"]


def test_an_item_the_seat_does_not_hold_is_refused_by_the_model_not_resolved():
    match = started(round_no=2)
    # an empty hand, so the item is certainly not held
    match["game"]["seats"][0]["items"] = []
    _m, game, events, problem = rules.use_item(match=match, game=match["game"], by=0, item="beer")
    assert problem == "you do not have it"
    assert events == []
    assert game is match["game"]


def test_no_shot_ever_puts_the_order_in_a_view():
    match = started(["live", "blank", "live", "blank"], round_no=2)
    _m, game, _e, _p = rules.resolve_shot(match=match, game=match["game"], by=0, at="other")
    view = public_view(game, 1)
    assert isinstance(view["tube"], dict)
    assert sorted(view["tube"]) == ["blank", "left", "live"]
    assert '"live","blank"' not in str(view)


# ---- the counters the end screen reads ------------------------------------


def test_a_match_counts_what_each_seat_did():
    """The end screen is five numbers, so the match keeps them: a shot is a shot
    and a shell out of the tube, a beer is a shell and a drink, a cigarette is
    one smoked, and every load lands on the seat it goes to."""
    match = started()
    first = match["game"]["turn"]
    match, game, _events, problem = rules.resolve_shot(
        match=match, game=match["game"], by=first, at="self"
    )
    assert problem is None
    assert match["stats"][first] == {
        "shots": 1, "ejected": 1, "loaded": 4, "cigarettes": 0, "beerMl": 0,
    }
    assert match["stats"][1 - first]["shots"] == 0

    who = game["turn"]
    game = give_item(give_item(game, who, "beer"), who, "cigarettes")
    match, game, _events, problem = rules.use_item(
        match=match, game=game, by=who, item="beer"
    )
    assert problem is None
    match, game, _events, problem = rules.use_item(
        match=match, game=game, by=game["turn"], item="cigarettes"
    )
    assert problem is None
    assert match["stats"][who]["beerMl"] == 330
    assert match["stats"][who]["cigarettes"] == 1


def test_the_counters_reach_both_screens_as_plain_numbers():
    match = started()
    view = match_view(match, 0)
    assert view["stats"] == match["stats"]
    assert view["stats"][0] is not match["stats"][0]
    assert view["stats"][0]["loaded"] == 4


# ---- the fixture the client attacks ----------------------------------------


def test_the_view_fixture_the_client_attacks_is_what_the_server_sends():
    """A hand-written fixture would pass while the server leaked, so the client's
    redaction test reads a file the server generates, and this fails if the file
    on disk is not what the server produces now."""
    root = Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(root / "tools"))
    import make_duel_views

    on_disk = json.loads((root / "tools" / "fixtures" / "duel-views.json").read_text())
    assert on_disk == json.loads(json.dumps(make_duel_views.views()))

def test_the_pool_is_the_eight_he_published_and_arrives_in_two_parts():
    """His list, over the code and over the doc: handcuffs out, jammer in. Round
    two deals the four that need no explaining; the third round deals all eight,
    which is what the greeter tells the room."""
    base = ["cigarettes", "glass", "beer", "saw"]
    later = ["phone", "inverter", "adrenaline", "jammer"]
    assert sorted(round_rules(started(round_no=1))["items"]) == sorted(base)
    assert sorted(round_rules(started(round_no=2))["items"]) == sorted(base)
    assert sorted(round_rules(started(round_no=3))["items"]) == sorted(base + later)
    assert "cuffs" not in facts.ITEMS


def test_round_two_never_deals_an_advanced_item_and_round_three_can():
    advanced = {"phone", "inverter", "adrenaline", "jammer"}
    two = started(round_no=2)
    for step in range(60):
        two["game"]["seats"][0]["items"] = []  # a hand with room, so the draw happens
        dealt = rules.deal_items(match=two, seat=0, rng=lambda step=step: step / 60)
        assert not (set(dealt) & advanced), f"round two dealt {dealt}"

    three = started(round_no=3)
    seen = set()
    for step in range(60):
        three["game"]["seats"][0]["items"] = []
        seen.update(rules.deal_items(match=three, seat=0, rng=lambda step=step: step / 60))
    assert seen & advanced, "round three never deals an advanced item"


def test_handcuffs_are_in_no_pool_and_no_deal():
    for round_no in (1, 2, 3):
        match = started(round_no=round_no)
        assert "cuffs" not in round_rules(match)["items"]
        for step in range(25):
            dealt = rules.deal_items(match=match, seat=0, rng=lambda step=step: step / 25)
            assert "cuffs" not in dealt


def test_round_three_deals_four_items_a_load():
    match = started(round_no=3)
    match["game"]["seats"][0]["items"] = []  # an empty hand has room for the four
    dealt = rules.deal_items(match=match, seat=0, rng=fixed(0.5))
    assert len(dealt) == 4


def test_the_faded_charges_belong_to_round_three_and_to_no_other_round():
    """His health, in his words: round one 2, round two 4, round three 4 normal
    plus 2 faded. Rounds one and two have no faded band at all."""
    for round_no, want_hp, want_faded in ((1, 2, 0), (2, 4, 0), (3, 6, 2)):
        match = started(round_no=round_no)
        seat = match["game"]["seats"][0]
        assert seat["hp"] == seat["hpMax"] == want_hp
        assert seat["faded"] == want_faded
        assert round_rules(match)["faded"] == want_faded


def test_a_cigarette_heals_and_clamps_in_rounds_one_and_two():
    for round_no in (1, 2):
        match = started(round_no=round_no)
        seat = match["game"]["seats"][0]
        hurt = copy.deepcopy(match["game"])
        hurt["seats"][0]["hp"] = seat["hpMax"] - 1
        _m, healed, _e, problem = rules.use_item(
            match=match, game=give_item(room_for(hurt, 0), 0, "cigarettes"), by=0, item="cigarettes"
        )
        assert problem is None
        assert healed["seats"][0]["hp"] == seat["hpMax"]


def test_at_the_faded_band_a_cigarette_heals_nothing_and_damage_ends_the_round():
    match = started(round_no=3)
    match["game"]["seats"][0]["items"] = []  # room for the cigarette
    seat = match["game"]["seats"][0]
    assert seat["faded"] == 2

    # a wound inside the healable band still heals
    game = copy.deepcopy(match["game"])
    game["seats"][0]["hp"] = seat["hpMax"] - 1
    _m, healed, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(game, 0), 0, "cigarettes"), by=0, item="cigarettes"
    )
    assert healed["seats"][0]["hp"] == seat["hpMax"]

    # at the band a cigarette does nothing at all
    game2 = copy.deepcopy(match["game"])
    game2["seats"][0]["hp"] = 2
    _m, same, _e, _p = rules.use_item(
        match=match, game=give_item(room_for(game2, 0), 0, "cigarettes"), by=0, item="cigarettes"
    )
    assert same["seats"][0]["hp"] == 2

    # and one point there ends the round, where four would have survived
    shot = damage(game2, 0, 1)
    assert shot["phase"] == "over"
    assert shot["seats"][0]["hp"] == 0


def test_a_round_deals_a_hand_and_round_one_deals_nothing():
    """The bug this covers was not the draw: it was that nobody called it, so no
    item ever entered play. So this starts real rounds and looks at the hands."""
    one = started(round_no=1)
    assert [s["items"] for s in one["game"]["seats"]] == [[], []]

    two = started(round_no=2)
    hands = [s["items"] for s in two["game"]["seats"]]
    assert [len(h) for h in hands] == [2, 2]
    base = {"cigarettes", "glass", "beer", "saw"}
    assert all(set(h) <= base for h in hands), hands

    three = started(round_no=3)
    hands = [s["items"] for s in three["game"]["seats"]]
    assert [len(h) for h in hands] == [4, 4]
    everything = {"cigarettes", "glass", "beer", "saw", "phone", "inverter", "adrenaline", "jammer"}
    assert all(set(h) <= everything for h in hands)


def test_a_reload_inside_the_round_leaves_the_hand_alone():
    match = started(round_no=2)
    before = [list(s["items"]) for s in match["game"]["seats"]]
    assert all(before), "round two deals a hand to test this with"
    _m, game, events = rules._reload_round(match, match["game"], count=4, rng=fixed(0.5))
    assert any(e["kind"] == "reload" for e in events)
    assert [list(s["items"]) for s in game["seats"]] == before


def test_a_new_round_clears_the_old_hand_instead_of_stacking():
    match = started(round_no=2)
    assert all(len(s["items"]) == 2 for s in match["game"]["seats"])
    between = {**match, "phase": "between"}
    nxt, problem = begin_round(between, tube=["live", "blank", "live", "blank"], now=0, rng=fixed(0.5))
    assert problem is None
    assert nxt["round"] == 3
    assert [len(s["items"]) for s in nxt["game"]["seats"]] == [4, 4]


def main() -> None:
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    for test in tests:
        test()
        print(f"pass  {test.__name__}")
    print(f"{len(tests)} rule checks passed")


if __name__ == "__main__":
    main()