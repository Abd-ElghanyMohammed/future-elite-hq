-- The winners board by the court, for the whole team.
--
-- Additive: a new table only. One row per finished match, written by the
-- socket handler that already ends a match, read by GET /api/tt/recent so
-- every member's board shows the same names instead of a per-device list.

CREATE TABLE IF NOT EXISTS tt_results (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    winner_name text NOT NULL,
    score text,
    played_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tt_results_played_at_idx
    ON tt_results (played_at DESC);
