-- Standups: three lines per member per day, read by the team leader only.
--
-- One row per member per day, so posting again the same day replaces the lines
-- instead of piling up. member_id comes from the token, never from a request
-- body: a member can only ever write their own row.
--
-- Reads are split on the server, not in the client:
--   GET /api/standups/mine  the caller's own rows, nothing else
--   GET /api/standups       every member's rows, leader only (403 before any query)
--
-- The leader's badge is measured against members.standups_seen_at, so new_count
-- is a fact the server computes, not a number the client remembers.

CREATE TABLE IF NOT EXISTS standups (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id  uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    day        date NOT NULL,
    working    text NOT NULL CHECK (char_length(working) BETWEEN 1 AND 500),
    blocking   text NOT NULL DEFAULT '' CHECK (char_length(blocking) <= 500),
    finished   text NOT NULL DEFAULT '' CHECK (char_length(finished) <= 500),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (member_id, day)
);

-- The leader's inbox reads a window newest-first; a member's own history reads
-- their rows newest-first. Both are index scans on these.
CREATE INDEX IF NOT EXISTS standups_day_idx ON standups (day DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS standups_member_day_idx ON standups (member_id, day DESC);

-- When the leader last opened the standup inbox.
ALTER TABLE members ADD COLUMN IF NOT EXISTS standups_seen_at timestamptz;
