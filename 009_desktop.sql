-- The desk computer: one member's own files, plus the name and password they
-- set for it.
--
-- A file belongs to exactly one member. Only that member may list, download or
-- delete it; the leader does not get a back door, which is what "nobody else
-- can open someone else's computer" means at the data layer.
--
-- The computer password is stored as a hash, like a login password. No endpoint
-- ever returns it. An empty value means "no password set yet", never "open".

ALTER TABLE members ADD COLUMN IF NOT EXISTS computer_name text;
ALTER TABLE members ADD COLUMN IF NOT EXISTS computer_password_hash text;

CREATE TABLE IF NOT EXISTS desktop_files (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id   uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    file_name   text NOT NULL,
    mime_type   text NOT NULL,
    byte_size   bigint NOT NULL CHECK (byte_size >= 0),
    storage_key text NOT NULL UNIQUE,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS desktop_files_member_idx
    ON desktop_files (member_id, created_at DESC);
