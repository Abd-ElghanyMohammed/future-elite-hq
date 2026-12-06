-- Future Elite HQ - initial schema.
-- Requires PostgreSQL 13+ (gen_random_uuid is built in).

CREATE TABLE members (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    display_name         text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
    username             text NOT NULL CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
    password_hash        text NOT NULL,
    must_change_password boolean NOT NULL DEFAULT true,
    email                text,
    role                 text,
    department           text,
    -- Profile fields: filled in by the member, visible only to them.
    student_code         text,
    phone                text,
    section              text,
    profile_completed    boolean NOT NULL DEFAULT false,
    avatar               jsonb NOT NULL DEFAULT '{}'::jsonb,
    desk_slot            integer CHECK (desk_slot > 0),
    joined_at            timestamptz NOT NULL DEFAULT now(),
    is_admin             boolean NOT NULL DEFAULT false,
    -- Activity: written on authenticated requests (throttled), read by the admin panel.
    last_seen_at         timestamptz,
    deleted_at           timestamptz
);

-- Usernames and desk slots are unique among active members only, so removing a
-- member frees both up again.
CREATE UNIQUE INDEX members_username_active_key ON members (username) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX members_desk_slot_active_key
    ON members (desk_slot) WHERE desk_slot IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX members_student_code_active_key
    ON members (student_code) WHERE student_code IS NOT NULL AND deleted_at IS NULL;
-- "Who is active now" and "who has gone quiet" are both index scans on this.
CREATE INDEX members_last_seen_idx ON members (last_seen_at) WHERE deleted_at IS NULL;

CREATE TABLE posts (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id  uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    text       text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 2000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz
);
CREATE INDEX posts_feed_idx ON posts (created_at DESC, id DESC) WHERE deleted_at IS NULL;

CREATE TABLE reactions (
    post_id    uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    member_id  uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    emoji      text NOT NULL CHECK (emoji IN ('🔥', '👏', '😂', '🎯', '👍')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, member_id, emoji)
);
CREATE INDEX reactions_post_idx ON reactions (post_id);

CREATE TABLE board_seen (
    member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    post_id   uuid NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    seen_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, post_id)
);

CREATE TABLE tasks (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title       text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
    description text,
    assignee_id uuid NOT NULL REFERENCES members (id),
    created_by  uuid NOT NULL REFERENCES members (id),
    due_at      timestamptz,
    status      text NOT NULL DEFAULT 'assigned'
                CHECK (status IN ('assigned', 'submitted', 'missed')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_assignee_idx ON tasks (assignee_id, created_at DESC);
CREATE INDEX tasks_open_due_idx ON tasks (due_at) WHERE status = 'assigned';

CREATE TABLE submissions (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id    uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    member_id  uuid NOT NULL REFERENCES members (id),
    text       text,
    file_path  text,
    file_name  text,
    file_size  bigint CHECK (file_size IS NULL OR file_size >= 0),
    mime_type  text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (text IS NOT NULL OR file_path IS NOT NULL)
);
CREATE INDEX submissions_task_idx ON submissions (task_id, created_at DESC);
CREATE UNIQUE INDEX submissions_file_path_key ON submissions (file_path)
    WHERE file_path IS NOT NULL;

CREATE TABLE meetings (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind           text NOT NULL CHECK (kind IN ('one_to_one', 'team')),
    with_member_id uuid REFERENCES members (id),
    created_by     uuid NOT NULL REFERENCES members (id),
    task_id        uuid REFERENCES tasks (id) ON DELETE SET NULL,
    scheduled_at   timestamptz NOT NULL,
    status         text NOT NULL DEFAULT 'scheduled'
                   CHECK (status IN ('scheduled', 'done', 'cancelled')),
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    CHECK (kind <> 'one_to_one' OR with_member_id IS NOT NULL)
);
CREATE INDEX meetings_with_member_idx ON meetings (with_member_id, scheduled_at DESC);
CREATE INDEX meetings_task_idx ON meetings (task_id);

-- Rooms: 'chat' and 'upload' are open to every active member; 'meeting' rooms are
-- restricted to the members listed in room_members.
CREATE TABLE rooms (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
    kind       text NOT NULL CHECK (kind IN ('chat', 'upload', 'meeting')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE room_members (
    room_id   uuid NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
    member_id uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    PRIMARY KEY (room_id, member_id)
);

CREATE TABLE messages (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Global monotonic sequence: clients order and de-duplicate by seq, never by
    -- created_at (two messages can share a timestamp).
    seq               bigint NOT NULL GENERATED ALWAYS AS IDENTITY,
    room_id           uuid NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
    author_id         uuid NOT NULL REFERENCES members (id),
    body              text,
    kind              text NOT NULL DEFAULT 'text' CHECK (kind IN ('text', 'voice')),
    file_path         text,
    file_size         bigint CHECK (file_size IS NULL OR file_size >= 0),
    mime_type         text,
    duration_ms       integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
    -- Set by the sender so a retried send cannot create a duplicate.
    client_message_id uuid,
    created_at        timestamptz NOT NULL DEFAULT now(),
    edited_at         timestamptz,
    deleted_at        timestamptz,
    CHECK (kind <> 'text' OR body IS NOT NULL),
    CHECK (kind <> 'voice' OR file_path IS NOT NULL)
);
CREATE UNIQUE INDEX messages_seq_key ON messages (seq);
CREATE INDEX messages_room_seq_idx ON messages (room_id, seq DESC);
CREATE UNIQUE INDEX messages_client_id_key
    ON messages (room_id, author_id, client_message_id)
    WHERE client_message_id IS NOT NULL;

-- Read state: the highest seq a member has read per room. Unread counts are
-- derived from it, so a late reader never marks newer messages read by accident.
CREATE TABLE room_reads (
    room_id       uuid NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
    member_id     uuid NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    last_read_seq bigint NOT NULL DEFAULT 0 CHECK (last_read_seq >= 0),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, member_id)
);
