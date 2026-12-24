-- Soft delete for tasks.
--
-- Deleting a task only marks it: the row, its submissions and their stored files
-- all stay where they are. A marked task is invisible to every list and to every
-- member, and restoring it clears the mark. NULL means live.

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS tasks_live_due_idx ON tasks (due_at) WHERE deleted_at IS NULL;
