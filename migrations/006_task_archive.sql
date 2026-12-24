-- A task outlives the member it was handed to, and can carry files.
--
-- Two things were true in production that the earlier migrations never said:
--
--   1. tasks.assignee_id is nullable. A task stays on the board after the member
--      it was assigned to is removed; the row keeps its history and the panel
--      shows it as unassigned rather than the row disappearing with them.
--
--   2. A submission can carry its own material - a link, a file, a voice note,
--      an image - attached to the task itself rather than only to a submission.
--      Each attachment is exactly one of a link or a stored file, never both and
--      never neither, which is what the task_attachments_payload check enforces.
--
-- Written to be safe to re-run: every statement is a no-op if the object exists.

ALTER TABLE tasks ALTER COLUMN assignee_id DROP NOT NULL;

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS submitted_at timestamptz;

CREATE TABLE IF NOT EXISTS task_attachments (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id     uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    kind        text NOT NULL,
    label       text,
    url         text,
    file_path   text,
    file_name   text,
    file_size   bigint,
    mime_type   text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT task_attachments_kind_check
        CHECK (kind IN ('link', 'file', 'voice', 'image')),
    CONSTRAINT task_attachments_label_check
        CHECK (label IS NULL OR char_length(label) <= 200),
    CONSTRAINT task_attachments_payload
        CHECK (
            (kind = 'link' AND url IS NOT NULL AND file_path IS NULL)
            OR (kind <> 'link' AND file_path IS NOT NULL AND url IS NULL)
        )
);

CREATE INDEX IF NOT EXISTS task_attachments_task_idx
    ON task_attachments (task_id, created_at);
