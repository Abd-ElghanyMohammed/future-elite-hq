-- Per-member storage quota for the desk computer.
--
-- NULL means "use the default": 200 MB for a member, 1 GB for an admin, so the
-- leader's own computer starts larger than a member's without him setting
-- anything. A number the leader sets wins over both.

ALTER TABLE members ADD COLUMN IF NOT EXISTS desktop_quota_bytes bigint
    CHECK (desktop_quota_bytes IS NULL OR desktop_quota_bytes > 0);
