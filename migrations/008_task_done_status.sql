-- A leader can accept a delivered task, which closes it.
-- The tasks.status CHECK was written with the three original states; widen it.
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
ALTER TABLE tasks
    ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('assigned', 'submitted', 'missed', 'done'));
