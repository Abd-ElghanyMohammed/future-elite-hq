-- Live voice meetings (Agora). One row per started meeting; the monthly cap is the
-- number of rows whose month_key matches the current month. month_key is written at
-- insert time in MEETING_TZ so the count survives restarts and timezone changes.
CREATE TABLE meeting_sessions (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    channel     text NOT NULL UNIQUE,
    started_by  uuid NOT NULL REFERENCES members (id),
    month_key   text NOT NULL CHECK (month_key ~ '^[0-9]{4}-[0-9]{2}$'),
    started_at  timestamptz NOT NULL DEFAULT now(),
    ended_at    timestamptz,
    ended_by    uuid REFERENCES members (id)
);
CREATE INDEX meeting_sessions_month_idx ON meeting_sessions (month_key);
