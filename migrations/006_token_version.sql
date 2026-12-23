-- Token revocation. Every bearer token carries the member's token_version, and a
-- token whose version no longer matches is refused. Changing or resetting a
-- password bumps the column, so a stolen token dies the moment the password does.
ALTER TABLE members ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;
