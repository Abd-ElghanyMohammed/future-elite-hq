-- Match the deadline-sweep index to the query that actually runs.
--
-- 011 added tasks_live_due_idx on (due_at) WHERE deleted_at IS NULL. The sweep
-- filters on status = 'assigned' as well, so that index did not match the query and
-- overlapped tasks_open_due_idx from 001, which predates soft delete and cannot
-- cover the deleted_at check. Replace both with one index that carries every
-- predicate the sweep uses.

DROP INDEX IF EXISTS tasks_live_due_idx;
DROP INDEX IF EXISTS tasks_open_due_idx;

CREATE INDEX IF NOT EXISTS tasks_open_due_live_idx ON tasks (due_at)
    WHERE status = 'assigned' AND deleted_at IS NULL;
