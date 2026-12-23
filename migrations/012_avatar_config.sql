-- Per-member character configuration, written by the dashboard avatar editor.
--
-- Nullable with no default, on purpose:
--   * null means "this member has never saved a config", and the office then
--     draws exactly the look it draws today, so adding the column changes
--     nobody's avatar;
--   * adding a nullable column with no default is a metadata-only change in
--     PostgreSQL 11+, so it does not rewrite the table and is safe to run on a
--     live database while members are connected.
--
-- The JSON shape is documented in app/avatar_config.py (DEFAULT_CONFIG) and is
-- validated on write; nothing else in the schema depends on it.

ALTER TABLE members ADD COLUMN IF NOT EXISTS avatar_config jsonb;

COMMENT ON COLUMN members.avatar_config IS
    'Avatar editor config (version 1). NULL means the renderer keeps the look derived from members.avatar.';
