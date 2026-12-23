"""What a tt_ball frame is allowed to carry.

The socket handler forwards one player's frame to the other. That frame now
carries three kinds of thing: the ball, which only the side running the physics
has; the far side's paddle, which is what makes two people play rather than one
play and one watch; and the authority's score, so both screens agree. This
checks the narrowing, which is the part that decides what a client can put on
another member's screen.
"""

from app.api.tt_frames import ball_fields


def test_a_ball_frame_carries_the_ball():
    fields = ball_fields({"p": [0, 1.5, 2], "v": [0.1, 0.2, -3]})
    assert fields == {"p": [0.0, 1.5, 2.0], "v": [0.1, 0.2, -3.0]}


def test_a_paddle_frame_carries_only_the_paddle():
    fields = ball_fields({"px": 0.42})
    assert fields == {"px": 0.42}


def test_the_ball_and_the_paddle_travel_together():
    fields = ball_fields({"p": [0, 1, 2], "v": [0, 0, 0], "px": -0.5, "hud": "3-2", "games": [1, 0]})
    assert fields["p"] == [0.0, 1.0, 2.0]
    assert fields["px"] == -0.5
    assert fields["hud"] == "3-2"
    assert fields["games"] == [1, 0]


def test_an_empty_frame_is_not_forwarded():
    assert ball_fields({}) is None
    assert ball_fields({"match_id": "m"}) is None
    assert ball_fields(None) is None


def test_junk_is_dropped_rather_than_forwarded():
    fields = ball_fields({
        "p": ["a", "b", "c"],
        "v": [0, 0, 0],
        "px": "left",
        "hud": 12,
        "games": ["1", "0"],
        "evil": "<script>",
    })
    # nothing valid survived except the velocity pair, which alone is not a ball
    assert fields is None


def test_the_paddle_has_to_be_a_number_in_range():
    assert ball_fields({"px": True}) is None
    assert ball_fields({"px": 500}) is None
    assert ball_fields({"px": 0}) == {"px": 0.0}


def test_the_score_line_has_a_length_limit():
    assert ball_fields({"hud": "1-0"}) == {"hud": "1-0"}
    assert ball_fields({"hud": "9" * 41}) is None


def test_games_are_two_small_numbers():
    assert ball_fields({"games": [2, 1]}) == {"games": [2, 1]}
    assert ball_fields({"games": [2]}) is None
    assert ball_fields({"games": [2, 1, 0]}) is None
    assert ball_fields({"games": [99, 1]}) is None
    assert ball_fields({"games": [True, 1]}) is None
