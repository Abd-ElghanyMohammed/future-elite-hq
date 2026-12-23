-- Live positions inside a room, so two browsers in the same room see each other move.
-- One row per member per room, overwritten on every report: the table stays the size of
-- the room no matter how long it runs. A row older than POSITION_TTL_SECONDS is left out
-- of reads, so a closed tab cannot leave a ghost standing in the room.
CREATE TABLE room_positions (
    room_id    uuid NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
    member_id  uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    x          double precision NOT NULL,
    z          double precision NOT NULL,
    heading    double precision NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, member_id)
);
