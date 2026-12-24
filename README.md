# Future Elite HQ

The team's office app, in one repository: a 3D office the members walk around, a
board, tasks with submissions, meetings, chat and table tennis. The API is Python
(FastAPI, Postgres); the front end is React and three.js and is built into the
folder the API serves, so this repository produces the whole thing and there is
no second line of development.

There is one version. Everything - layout, board, game, API, migrations - is
developed here, on `rebuild/four-rooms`, and a deploy is a build of this branch.

## Requirements

- Python 3.10+ (tested on 3.10.12)
- PostgreSQL 13+ (uses `gen_random_uuid()`)

## Run it (one command)

```bash
cp .env.example .env     # then edit DATABASE_URL, SECRET_KEY, ADMIN_PASSWORD
./run.sh
```

`run.sh` creates `.venv`, installs `requirements.txt`, applies migrations, and
starts uvicorn on <http://127.0.0.1:8000>. Interactive docs: `/docs`.
Set `RELOAD=1` to run with autoreload during development.

The first start seeds one admin from `ADMIN_USERNAME` / `ADMIN_PASSWORD` with
`must_change_password = true`, plus two default rooms (Team Lounge, Shared Files).

## The web UI

The API serves the front end it ships with, so there is one host and no CORS:

- <http://127.0.0.1:8000/> redirects to <http://127.0.0.1:8000/app/>
- `/app/` is the app: sign in, then the 3D office.

The front end's source is the repository root (`src/`, `index.html`,
`vite.config.js`). `npm run build` writes one self-contained
`app/static/frontend/index.html` - no sibling assets, no asset routing - and that
is what the API mounts at `/app/`. The built file is committed, because the
service deploys the repository as it stands.

```bash
npm ci
npm run build        # writes app/static/frontend/index.html
npm run test:tt      # the table-tennis rules and physics, no browser needed
```

For front-end work with a live reload, `npm run dev` serves on
<http://127.0.0.1:5173> and proxies `/api` and `/ws` to
<http://127.0.0.1:8000>; set `FE_API` to point the proxy at another host.

The member guide - what each button does - is [docs/member-guide.md](docs/member-guide.md).

## Rate limits and lockout

Sign-in failures are counted per username and per client address. The numbers are
the defaults; every one of them is an environment variable (see `.env.example`).

| What | Value | The client sees |
| --- | --- | --- |
| Wrong password, 1st to 3rd try | - | `401 {"detail": "Invalid username or password", "code": "unauthorized"}` |
| 4th failure within 15 minutes | 60 s cooldown | `429`, code `too_many_attempts`, `retry_after_seconds` |
| 5th failure in the cooldown | 120 s | same `429` |
| 6th failure and every one after it | 900 s, the full lockout window | same `429` |
| 10th failure within 15 minutes | 15 minute lockout | `423`, code `account_locked`, `retry_after_seconds` |
| 30 failures from one address within 15 minutes | 60 s cooldown for that address | `429`, code `too_many_attempts` |

Both refusals carry `Retry-After` and `retry_after_seconds`, and the wait is
reported in the `detail` sentence as well. A successful sign-in clears every
counter for the account; the lockout also expires by itself, and an admin
password reset clears it immediately.

Other limits, all answering `429` with code `too_many_requests`:
30 messages a minute per member, 60 uploads an hour per member, 5 wrong current
passwords per 15 minutes, 120 requests a minute from an address that sends no
token, 20 failed websocket handshakes per address per 5 minutes.

The state is in process memory, so it resets when the app restarts and it is per
worker: run one uvicorn worker, as the websocket hub already requires.

## Tokens

A bearer token carries the member's `token_version`. Changing a password - the
member's own change or an admin reset - bumps that version, so every token minted
before it stops working. A client that changes a password signs in again with the
new one. `TOKEN_TTL_MINUTES` still caps how long any token lives.

## Environment variables

| Variable | Default | What it does |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://$USER@127.0.0.1:5432/future_elite_hq` | libpq URL. Neon: `postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/db?sslmode=require` (no `channel_binding`) |
| `SECRET_KEY` | random per process | Signs bearer tokens. **Set it in production**, otherwise every restart logs everyone out |
| `ADMIN_USERNAME` | - | Username for the seeded leader account |
| `ADMIN_PASSWORD` | - | Its first password (change on first login) |
| `ADMIN_DISPLAY_NAME` | `Team Leader` | Display name for that account |
| `TOKEN_TTL_MINUTES` | `10080` (7 days) | Token lifetime |
| `UPLOAD_DIR` | `./uploads` | Local storage root for submissions and voice notes |
| `STORAGE_BACKEND` | `local` | `local` (disk, under `UPLOAD_DIR`) or `s3` (any S3-compatible bucket). Anything else fails at startup |
| `S3_ENDPOINT` | - | S3 endpoint URL. Falls back to `AWS_ENDPOINT_URL_S3` |
| `S3_REGION` | - | S3 region. Falls back to `AWS_REGION` |
| `S3_BUCKET` | - | Bucket for submissions and voice notes. Falls back to `AWS_BUCKET` |
| `S3_ACCESS_KEY_ID` | - | Access key id. Falls back to `AWS_ACCESS_KEY_ID` |
| `S3_SECRET_ACCESS_KEY` | - | Secret access key. Falls back to `AWS_SECRET_ACCESS_KEY`. Secret: host environment only |
| `S3_PREFIX` | - | Optional key prefix inside the bucket, for sharing one bucket between apps |
| `MAX_SUBMISSION_MB` | `10` | Submission upload cap |
| `MAX_VOICE_MB` | `10` | Voice note cap |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated origins for the 3D front end |
| `SWEEP_INTERVAL_SECONDS` | `60` | Background missed-deadline sweep interval |
| `ACTIVITY_WRITE_INTERVAL_SECONDS` | `60` | At most one `last_seen_at` write per member per interval |
| `ONLINE_WINDOW_SECONDS` | `300` | A member counts as "online now" if seen within this window |
| `POSITION_TTL_SECONDS` | `15` | A member's position in a room is left out of reads after this many seconds of silence |
| `INACTIVITY_NOTICE_DAYS` | `7` | A member returning after this many days gets the in-app welcome-back notice |
| `AGORA_APP_ID` | - | Agora project App ID (public). Voice meetings answer 503 without it |
| `AGORA_APP_CERTIFICATE` | - | Agora App Certificate. **Secret**: host environment only, never returned or logged |
| `MEETING_MONTHLY_CAP` | `20` | Voice meetings the whole team may start per calendar month |
| `MEETING_TIMEZONE` | `Africa/Cairo` | Timezone that decides where a month starts and ends |
| `MEETING_TOKEN_SECONDS` | `7200` | Agora token lifetime |

## Tests and lint

```bash
./check.sh          # ruff + black --check + pytest
./check.sh -k task  # extra pytest arguments are passed through
```

Tests run against a real Postgres database: `DATABASE_URL` with a `_test`
suffix, or set `TEST_DATABASE_URL`. The test database is dropped and recreated
on every run, so it must not be a database you care about.

## Migrations

`migrations/` holds ordered plain-SQL files. `python -m app.migrate` applies any
file not yet recorded in `schema_migrations`, each in its own transaction, and is
safe to run on every boot. To change the schema, add `migrations/003_what_changed.sql`;
never edit a file that has already been applied.

## Layout

```
app/
  api/            HTTP layer: routing, status codes, response models, dependencies
  services/       business rules, authorisation, transactions
  repositories/   SQL - the only place that knows about tables
  models.py       domain dataclasses passed between layers
  schemas.py      every request and response model (one file, for the front end)
  storage.py      file storage interface + local-disk implementation
  realtime.py     websocket fan-out per room
  security.py     argon2 hashing, password generation, JWT
  db.py           connection pool and transaction boundary
  static/frontend/  the built web UI served at /app (one index.html)
  migrate.py      migration runner
  bootstrap.py    first-run seeding (admin, default rooms)
  seed_demo.py    demo members, posts, tasks, meetings and chat
tests/            pytest suite against a real Postgres database
migrations/       the schema, 001 to 014, applied in filename order
src/              the front end: scene, rooms, board, chat, tasks, table tennis
tools/            the front-end test runner and the local QA stub
docs/             the member guide and design notes
```

Rules the layering keeps: routes never write SQL, services never touch HTTP,
repositories never decide permissions.

## Auth and roles

Login only, no signup: `POST /api/auth/login` returns a bearer token, the member,
and two flags.

Two roles: `admin` (the team leader) and `member`. `is_admin` is the permission
flag; `role` is a job title shown in the roster.

Two first-login gates, in this order:

1. `must_change_password` - only `/api/me*` is reachable until
   `PATCH /api/me/password` succeeds. Blocked calls return
   `403 {"code": "password_change_required"}`.
2. `profile_completed` - only `/api/me*` is reachable until
   `PATCH /api/me/profile` succeeds. Blocked calls return
   `403 {"code": "profile_incomplete"}`.

The login response carries both flags and, when relevant, `away_notice`.

Every member is in the same department, `Cybersecurity`. It is not a choice: no
request model accepts a department, no screen edits it, and `GET /api/meta`
publishes the single value for the front end to display read-only. It is defined
once in `app/constants.py` (`DEPARTMENT`) and written on insert; `section` is the
editable field next to it.

Passwords are argon2id. Generated passwords look like `maple-otter-canyon73`.
No endpoint ever returns an existing password; create and reset return the new
one exactly once.

## Endpoints

| Method | Path | Who |
| --- | --- | --- |
| GET | `/health` | public |
| GET | `/api/meta` | public (emojis, the team department, upload limits) |
| POST | `/api/auth/login` | public |
| GET | `/api/members` | member: public shape; admin: admin shape |
| GET | `/api/admin/members` | admin |
| GET | `/api/admin/members/{id}` | admin |
| POST | `/api/admin/members` | admin - returns the generated password once |
| PATCH | `/api/admin/members/{id}` | admin |
| DELETE | `/api/admin/members/{id}` | admin (soft delete) |
| POST | `/api/admin/members/{id}/reset-password` | admin - returns the new password once |
| GET | `/api/me` | self |
| PATCH | `/api/me` | self (username, avatar) |
| PATCH | `/api/me/password` | self (current password required) |
| PATCH | `/api/me/profile` | self (student code, phone, section) |
| GET | `/api/posts?limit=30&before=` | any member |
| POST | `/api/posts` | any member (`text`, optional `color`: `IMPORTANT`/`ATTENTION`/`NORMAL`) |
| DELETE | `/api/posts/{id}` | author or admin |
| PUT | `/api/posts/{id}/reactions/{emoji}` | any member (idempotent) |
| DELETE | `/api/posts/{id}/reactions/{emoji}` | any member |
| GET | `/api/board/summary` | any member (unread count, welcome-back notice) |
| POST | `/api/board/seen` | any member (all posts, or one with `{"post_id": ...}`) |
| GET | `/api/tasks?status=&assignee_id=&limit=` | member: own only; admin: all |
| POST | `/api/admin/tasks` | admin |
| PATCH | `/api/admin/tasks/{id}` | admin |
| POST | `/api/tasks/{id}/submissions` | assignee only (multipart: `text`, `file`) |
| GET | `/api/tasks/{id}/submissions` | assignee or admin |
| GET | `/api/meetings` | member: own; admin: all |
| POST | `/api/admin/meetings` | admin |
| POST | `/api/meetings/start` | member - starts a voice meeting (uses 1 of the month's slots) and returns an Agora RTC token; body `{"meeting_id": ...}` joins an open meeting instead, free. `409 meeting_cap_reached` at the cap, `503 agora_not_configured` without keys |
| POST | `/api/meetings/end` | member who started it, or admin - body `{"meeting_id": ...}` |
| GET | `/api/meetings/usage` | any member - `{month, used, cap, remaining}` |
| GET | `/api/rooms` | any member (unread counts) |
| GET | `/api/rooms/{id}/messages?before=&limit=` | any member of the room |
| POST | `/api/rooms/{id}/messages` | any member of the room |
| POST | `/api/rooms/{id}/messages/voice` | any member of the room (multipart audio) |
| POST | `/api/rooms/{id}/read` | any member of the room |
| POST | `/api/rooms/{id}/position` | any member of the room - body `{"x": ..., "z": ..., "heading": ...}`; the server stamps the time |
| GET | `/api/rooms/{id}/positions` | any member of the room - everyone's last position, silent members left out |
| DELETE | `/api/rooms/{id}/position` | any member of the room - drop your position now (leaving the room) |
| DELETE | `/api/rooms/{id}/messages/{message_id}` | author or admin |
| POST | `/api/admin/rooms` | admin |
| GET | `/api/admin/activity?inactive_days=` | admin (who is online, who has gone quiet) |
| GET | `/api/files/{key}` | any member (submission files: owner or admin) |
| WS | `/ws/rooms/{id}?token=&after_seq=` | any member of the room |

Errors are JSON: `{"detail": "...", "code": "..."}`. Validation failures return
`422` with `errors`.

## The rules that matter

**Task visibility.** A task is visible to its assignee and the admin, nobody else.
A member asking for someone else's task gets `404`, not `403`, so the API does not
confirm that it exists. The filter is applied in the service, not by the client.

**Missed deadlines.** A task past `due_at` with no submission becomes `missed`,
and one `one_to_one` meeting is created with the leader carrying the task title and
the missed deadline. The sweep runs from a background task every
`SWEEP_INTERVAL_SECONDS` and again on read of `/api/tasks` and `/api/meetings`, so
state is right even if the loop was down. It takes row locks and checks for an
existing meeting, so repeated runs never duplicate the meeting.

**Board colour.** Every post carries a `color`: `IMPORTANT` (red, must act),
`ATTENTION` (yellow, important but not urgent) or `NORMAL` (green, ordinary). It is
stored in `posts.color`, returned on every post, and defaults to `NORMAL` when a
request omits it and for rows written before the column existed. `red`, `yellow` and
`green` are accepted on input in any case as aliases and stored as the canonical name,
so a client that names colours by appearance works; the response always carries the
canonical value. A value outside those six is rejected with `422`, never coerced.

**Admin guards.** The server refuses to leave the team with no admin, whatever the
client shows: an admin cannot remove their own account (`403 forbidden`), an admin
cannot remove the last remaining admin (`409 conflict`), and an admin cannot demote
themselves or the last admin out of admin when no other admin would remain
(`409 conflict`). Each refusal changes nothing. Demotions are serialised with a
transaction-level lock, so two admins removing each other at the same time cannot
both succeed. `PATCH /api/admin/members/{id}` accepts `is_admin`.

**Board unread counts.** `board_seen` records which posts a member has seen;
`/api/board/summary` returns how many posts they have not seen (their own posts
never count). Marking seen is an upsert, so it is safe to call repeatedly.

**Chat reliability.**
- Every message has a global monotonic `seq`. Clients order and de-duplicate by
  `seq`, never by timestamp.
- `client_message_id` makes sending idempotent: a retried send returns the original
  message instead of a duplicate.
- Read state is `room_reads.last_read_seq` per member per room; unread counts are
  derived from it, and `POST /api/rooms/{id}/read` can only move forward.
- `GET /api/rooms/{id}/messages` pages by `before=<seq>`, returning messages in
  ascending order with `next_cursor`.
- The websocket sends `hello` with the room's `last_seq`, then a presence
  `snapshot`, then streams `{"type": "message", ...}`. Connect with `after_seq` to
  replay what was missed while offline; `{"type": "ping"}` gets `{"type": "pong"}`.
  Presence frames are described under "Live positions in a room".
- Voice notes are stored through the storage interface with mime type, size and
  duration; `file_url` streams them back.

**Activity.** `last_seen_at` is written on authenticated requests, throttled per
member. `GET /api/admin/activity` returns who is online now and who has gone quiet,
indexed so it stays cheap. When a member comes back after `INACTIVITY_NOTICE_DAYS`,
the login response and `/api/board/summary` carry
`away_notice: {"days_away": 9.4, "threshold_days": 7}` and the front end shows the
"you have not opened the dashboard in N days" notice. There is no SMS, WhatsApp or
email anywhere in this product.

**Uploads.** Submissions and voice notes go through `app/storage.py` (`Storage`
interface, chosen by `STORAGE_BACKEND`): local disk, or any S3-compatible bucket.
Types and sizes are validated while streaming; a rejected or failed upload leaves no
partial file. Both backends write the same keys, so switching between them does not
touch the database.

## Presence on the roster

`GET /api/members` now returns `last_seen_at` (ISO time, or `null` if the member has never been
seen) and `is_online` (true if seen within `ONLINE_WINDOW_SECONDS`, false otherwise, including
never seen) for every member, not only for admins. `/api/me` carries `is_online` too. Additive:
no existing field changed.

## Live positions in a room

The office is drawn by each browser, so the only shared state is where people are.
`POST /api/rooms/{id}/position` with `{"x": 1.5, "z": -2.25, "heading": 90}` records the
caller's position and returns it with the server's `updated_at`; the client's clock is
never trusted. `GET /api/rooms/{id}/positions` answers
`{room_id, stale_after_seconds, positions: [{member, x, z, heading, updated_at}]}` and
leaves out anyone whose last report is older than `POSITION_TTL_SECONDS`, so a closed tab
cannot leave a ghost in the room. `DELETE /api/rooms/{id}/position` drops the caller's
entry at once, for leaving the room.

Positions live in process memory (`app/positions.py`), not in Postgres. Sixteen clients
polling twice a second would put a database round trip behind every frame of movement,
which is what exhausted the connection pool on the free-tier container; measured under
two polling browsers, the pool ran dry and requests turned into 500s. So, like the
websocket fan-out, positions need a single uvicorn worker, and a restart costs at most one
heartbeat of movement because every client reports again within two seconds. There is one
entry per member per room and stale entries are dropped on read, so the map never grows
past the room's membership. Room access still comes from the database, but the answer is
cached per member and room for a minute. `migrations/005_room_positions.sql` created a
table for the first version of this; the running code no longer uses it, and it is kept
only as the shape for a future multi-worker store.

### Presence over the websocket

Polling was the wrong shape for this. Two timers - a write every two seconds and a poll
1.5 s after each answer - are both throttled by the browser to about once a minute in a
tab that is not in the foreground, which is what made one laptop's second window fall a
minute or two behind. A socket is not a timer, and messages reach a hidden tab.

The same socket the chat already uses carries presence. Connect to
`/ws/rooms/{id}?token=<session token>`; the handshake runs the same token and room-access
checks as the HTTP routes and closes `4401` on a bad token.

- On connect the server sends `{"type": "snapshot", "stale_after_seconds": 15,
  "members": [{"member_id", "name", "x", "y", "heading", "ts"}]}`.
- The client sends `{"type": "pos", "x": ..., "y": ..., "heading": ...}` when it moved or
  turned, at most one frame per 100 ms; extra frames inside the window are dropped.
- Everyone in the room receives `{"type": "delta", "members": [...]}` at most once per
  100 ms, carrying only the members that changed. Deltas go to every socket in the room,
  including the one that moved; a client ignores its own `member_id`.
- When a socket closes, everyone else receives `{"type": "gone", "member_ids": [...]}`
  immediately, so a departing member disappears at once instead of waiting out the TTL.

Presence is the open socket, not the freshness of a position: a member whose tab stops
moving stays drawn at their last position for as long as the socket is open, and only a
close removes them. `stale_after_seconds` and `POSITION_TTL_SECONDS` still govern the
HTTP fallback path, and the fallback keeps entries for socket-present members so an idle
member is not pruned by someone else's poll. A socket that will not open falls back to
`POST`/`GET /api/rooms/{id}/position[s]`, whose contract is unchanged.

## Voice meeting uid

The Agora uid is derived from the member id so every client can map audio levels to a
person: `uid = int(member_uuid.hex[:8], 16) & 0x7FFFFFFF`, and `1` if that is 0. Example:
`12345678-...` is `305419896`. The server mints each token for that uid, so a client must
join with the `uid` from the `/api/meetings/start` response. Refreshing a token is the same
call with `{"meeting_id": ...}`. The uid is returned only by `/start`.

## Demo data

```bash
python -m app.seed_demo
```

Creates five members (passwords printed once), a handful of posts with reactions,
an open task, a missed task with its meeting, a team meeting and some chat
messages. Safe to run repeatedly.

## Deploying

Start command:

```bash
python -m app.migrate && uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

- Set `PYTHON_VERSION=3.10.12` (a `.python-version` file is included).
- Set `SECRET_KEY`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `DATABASE_URL` and
  `CORS_ORIGINS` (the deployed front-end origin).
- `DATABASE_URL` for Neon's pooled host: `?sslmode=require`, no `channel_binding`.
- Run a single uvicorn worker: websocket fan-out is in-process. With several
  workers, replace `app/realtime.py` with Postgres `LISTEN/NOTIFY` or Redis
  pub/sub; message replay via `after_seq` already covers pushes missed during a
  restart.
- A host with an ephemeral disk (Render's free tier, or any container that is
  replaced on deploy) must run with `STORAGE_BACKEND=s3` and a bucket, or uploads
  disappear on the next restart. `S3Storage` is built for exactly that: Neon Object
  Storage, Cloudflare R2, Backblaze B2 and AWS S3 all work with the `S3_*` settings.

## Known gaps

- No rate limiting on login. Add it at the proxy or as middleware before this is
  public.
- Tokens cannot be revoked individually; a password reset does not invalidate
  existing tokens. Add a token version column if that matters.
- `room_members` restricts `meeting` rooms; `chat` and `upload` rooms are open to
  every active member. Direct messages are not implemented.
