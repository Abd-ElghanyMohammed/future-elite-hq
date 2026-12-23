-- The tasks panel: what a member sees when they open their tasks, and what the
-- badge on it counts.
--
-- The panel lists open work newest first, so it needs an index that only covers
-- rows that are not done. The unseen badge counts the tasks handed to one member
-- that they have not opened yet, so it needs the member and the fact that
-- seen_at is still empty. Both are partial indexes on purpose: the panel never
-- reads finished tasks, and a full index on either column would be mostly rows
-- nobody asks for.
--
-- tasks.seen_at is set the first time the member opens the task. NULL means
-- "handed over, not opened yet" - it is not the same as an empty timestamp.
--
-- Written to be safe to re-run: every statement is a no-op if the object exists.

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS seen_at timestamptz;

CREATE INDEX IF NOT EXISTS tasks_panel_idx
    ON tasks (created_at DESC) WHERE status <> 'done';

CREATE INDEX IF NOT EXISTS tasks_unseen_idx
    ON tasks (assignee_id) WHERE seen_at IS NULL;
