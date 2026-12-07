-- Board post colour: IMPORTANT (red, must act), ATTENTION (yellow, important but not
-- urgent), NORMAL (green, ordinary). Existing rows become NORMAL.
ALTER TABLE posts
    ADD COLUMN color text NOT NULL DEFAULT 'NORMAL'
    CHECK (color IN ('IMPORTANT', 'ATTENTION', 'NORMAL'));
