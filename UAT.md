# UAT — Future Elite HQ dashboard

User acceptance test record for the Future Elite HQ web app (the single-file
Three.js dashboard served from the `agent-office` Pages repo).

## Build under test

| Field | Value |
| --- | --- |
| Publish commit | `748ce7dd` ("Rollback frontend to last QA-passed build") |
| File | `index.html` |
| Size | 2,833,200 bytes |
| SHA-256 | `ea24c04cd4e2792b42224fc3e46c760a03f9074bf4a9081304e5eaf5da5a5374` |
| First served | 8 Dec 2026, 19:56:58 EET |
| Live URL | https://abd-elghanyMohammed.github.io/agent-office/ |
| API | `https://abd-elghanymohammed--future-elite-hq-web.us-east.modal.run` (FastAPI on Modal), read from `config.json` |
| Stack | Three.js / React front end, Python API, Postgres |

This is the pre-first-person build. The first-person view was rolled back
before this publish and is not part of it.

## How these cases were run

Two environments, both at 1440x900 and at 390x844 (iPhone user agent, touch
events on):

1. **Live URL.** The published page was loaded at
   https://abd-elghanyMohammed.github.io/agent-office/ to confirm it boots,
   that the served bytes match the size and hash above, and that the sign-in
   card renders and rejects a wrong password. No leader account credentials
   were available to this test run, so signed-in surfaces could not be driven
   on the live backend.
2. **Local harness on the published bytes.** The same `index.html` was served
   from `127.0.0.1:8099` with a small stub of the documented API
   (`/api/auth/login`, `/api/me`, `/api/members`, `/api/admin/members`,
   `/api/posts`, `/api/board/*`, `/api/rooms/*`, `/api/meetings/*`,
   `/api/tasks/*`) holding 16 members, two board posts, two rooms and four
   tasks. Every signed-in case below was run there, in headless Chrome, with
   screenshots captured per step. The UI code exercised is byte-identical to
   the published build; only the data source differs.

A case is marked **pass** only when the expected result was seen. Cases that
need something this run did not have (a second live session, a real audio
call, leader credentials on the live backend) are marked **not run** with the
reason, never as a pass.

## Results

### Sign-in

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 1.1 | Sign-in card renders | Open the app with no session | Card titled "Future Elite HQ", line "Sign in with the username and password you were given.", USERNAME and PASSWORD fields, "Sign in" button | As expected (live URL and harness) | As expected | pass |
| 1.2 | Wrong password is rejected | USERNAME = a real user, PASSWORD = wrong, click "Sign in" | Stays on the card, shows "Invalid username or password" | As expected (live URL) | As expected (harness) | pass |
| 1.3 | Correct password signs in | USERNAME/PASSWORD of a leader account, click "Sign in" | Office floor loads, header shows the name and "you are <name>" | As expected (harness) | As expected (harness) | pass (harness) |
| 1.4 | Sign out | Header "Sign out" | Returns to the sign-in card | As expected (harness) | As expected (harness) | pass (harness) |

### Office floor

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 2.1 | Everyone appears with a name tag | Sign in with a 16-member team | 16 name tags, one per member, no two overlapping | 16 tags, 0 overlaps | 16 tags, 0 overlaps | pass |
| 2.2 | Walk hint | Look at the floor on first entry | "Tap the floor to walk. Drag the view to look around." | Shown | Shown | pass |
| 2.3 | Click to walk / drag to look | Click the floor, drag the view, wheel-zoom | Avatar walks, camera pans/zooms, no page error | No error | No error | pass |
| 2.4 | HUD | Look at the bottom bar | Buttons "Tasks", "My desk", "Map", "Reset view" | All four present | All four present | pass |
| 2.5 | My desk | Click "My desk" | Camera returns to your own desk | As expected | As expected | pass |
| 2.6 | Reset view | Click "Reset view" | Camera resets to the default office view | As expected | As expected | pass |
| 2.7 | First person | Look for a "First person" control | Not part of this build | Not rendered | Not rendered | pass (absent by design) |

### Map

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 3.1 | Open the map | Click "Map" | Map view of the whole building with every member's name tag | 16 tags in the DOM | 1 tag (the viewer's own) | pass, with the 390 note below |
| 3.2 | Phone-width map | Open "Map" at 390 | Only the viewer's own name tag is drawn | n/a | 1 tag, present on screen | pass (expected behaviour) |

Phone-width map note: at 390 the map deliberately renders only the viewer's
own name tag. This is gated on viewport width in `ThreeOffice.jsx` (around
line 2432 in the source the frontend agent holds) and is not a defect. The
office floor still shows all 16 tags at 390.

### Team board

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 4.1 | Open the board | Header "Board" | Board modal titled "TEAM BOARD" listing posts with author, time, tone label and reactions | As expected | As expected | pass |
| 4.2 | Write a post | Type in the composer, pick a tone, click "Post" | Post appears at the top of the list, character counter counts up | Post appeared | Post appeared | pass |
| 4.3 | Tones | Look at the tone picker ("What kind of note is this") | Three tones: IMPORTANT, ATTENTION, NORMAL | Three present | Three present | pass |
| 4.4 | React | Click a reaction button on a post | Count increments, reaction marked as yours | Incremented | Incremented | pass |
| 4.5 | Delete a post | Click "Delete" in your own post's row | The post is removed from the list | Removed: `DELETE /api/posts/{id}` returned 200, no error bar, the list re-fetched | Not run | pass |
| 4.6 | Empty board | Board with no posts | "No posts yet. This is where the team writes updates, wins and questions. The first one is yours." | Not run (stub always seeds posts) | Not run | not run |
| 4.7 | Post length limit | Type past the maximum (2000 by default) | Counter shows n/2000 and "Post" is refused past the limit | Not run | Not run | not run |

### Tasks

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 5.1 | Open the tasks room | HUD "Tasks" | Overlay titled "TASKS" with groups OPEN, YOURS, IN SOMEONE ELSE'S HANDS, WAITING | All four groups | All four groups | pass |
| 5.2 | Task row content | Read a row | Title, note, "<name> posted it", holder ("nobody holds it" / "<name> holds it"), due date, "waiting for the leader" when submitted | As expected | As expected | pass |
| 5.3 | Claim | Click "Claim" on an OPEN task | Task moves to YOURS and the button becomes "Submit" | Moved | Not re-run (same code path) | pass |
| 5.4 | Submit | Click "Submit" on a task in YOURS | Task moves to WAITING | Moved | Not re-run | pass |
| 5.5 | Empty room | No open tasks | "Nothing open. The room is clear." | Not run | Not run | not run |
| 5.6 | Load failure | API unreachable | Overlay shows "Could not load the tasks" instead of an empty room | Not run | Not run | not run |

### My page

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 6.1 | Open my page | Header "Profile" | Panel "MY PAGE" with tabs "My character" and "My details" | As expected | As expected | pass |
| 6.2 | My character tab | Default tab | Line "Your character is changed on the map itself, so you see it in the office while you pick." and button "Change my look in the office" | As expected | As expected | pass |
| 6.3 | My details tab | Click "My details" | Fields USERNAME (@name, "What you sign in with. 3-24 letters, numbers, dot or underscore."), NAME, SECTION, STUDENT CODE, PHONE, and "Save details" | As expected | As expected | pass |
| 6.4 | Save details | Change SECTION, click "Save details" | Value saved and shown again after reopening | Not run (would need a writable backend) | Not run | not run |
| 6.5 | Change password | Open the password section and submit a new password | Old password stops working, new one signs in | Not run (needs a real account; must not change the leader's own password) | Not run | not run |

### Your look (appearance editor)

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 7.1 | Open the editor | Header "Look" | Overlay "YOUR LOOK", line "The office behind you is the preview.", the full wardrobe and a "Save and go back" button | As expected | As expected | pass |
| 7.2 | Every option group | Scroll the wardrobe | Presets (Casual, Sporty, Formal, Cozy, Bold, Late night, Surprise me), Girl/Boy, body builds, heights, facial hair, glasses, hair styles, hair thickness, tops, bottoms, shoes, extras | 100 option buttons, all groups present | 100 option buttons | pass |
| 7.3 | Change and save | Pick a few options, click "Save and go back" | Avatar in the office updates, overlay closes | Avatar updated, overlay closed | Overlay closed | pass |
| 7.4 | Cancel | Change options, click "Cancel" | Changes are discarded, overlay closes | Not run | Not run | not run |
| 7.5 | Footer inside the viewport | Open the editor at 390 and scroll to the end | "Save and go back" reachable without the page scrolling sideways | n/a | Footer reachable, no horizontal scroll | pass |

### Directory / roster

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 8.1 | Roster panel | Look at the side panel | "ROSTER · 16", department line, every member with role, "live now"/"offline" and a "Call" button; you are marked "you" | As expected | As expected after "Show the side panel" | pass |
| 8.2 | Call prefill | Click "Call" next to a member | The meeting composer is prefilled ("call the <role>") | Prefilled | Prefilled | pass |
| 8.3 | Hide and show the panel | Header "Panel", then "Show the side panel" | Panel hides, then comes back | As expected | As expected | pass |

### Chat in the room

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 9.1 | Send a message | Type in the room composer, click "Send" | Message appears in the room log with your name | Appeared | Appeared | pass |
| 9.2 | Room switcher | Room select in "MEETING ROOM" | Switching rooms loads that room's messages and unread count | Two rooms listed, unread shown as "Room A (2)" | Same | pass |
| 9.3 | Live updates | Watch the "CONNECTION" line | Shows the socket state and received-update count | Socket upgrade failed on the harness and the app fell back to polling ("poll · fallback (no socket: code 1006)"), updates received counted | Same | pass (fallback works; the socket itself was not exercised) |
| 9.4 | Two people in one room | Two sessions, one message each | Both see each other's message without reload | Not run (needs a second signed-in session) | Not run | not run |

### Meetings

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 10.1 | Start a meeting dialog | "Start a meeting" in the meeting panel | Modal "START A MEETING" with the people count, the monthly allowance line, "HOW LONG" duration chips (and a custom minutes field), "ROOM" chips, "WHO" list | Opened | Opened | pass |
| 10.2 | Start | Pick a duration and a room, confirm | Meeting starts, the room shows the live meeting and a join control | Request accepted by the stub; no media session in the harness | Not run | partially verified (not run for audio) |
| 10.3 | Join with microphone | Join a real meeting with a second account | Both sides hear each other, mic toggles, countdown runs, a board note written in the meeting lands in the room chat | Not run — needs two real accounts and a real Agora media session | Not run | not run |

### Admin panel (team leader only)

| # | Case | Steps | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 11.1 | Admin is leader-only | Sign in as a member without admin rights | No "Admin" button in the header | Not run (no second live account in this harness role) | Not run | not run |
| 11.2 | Open the panel | Header "Admin" | Panel "ADMIN" with the member form and the roster | Opened, 3 form inputs, roster listed | Opened, 3 inputs | pass |
| 11.3 | Create a member | Fill DISPLAY NAME, USERNAME, SECTION (OPTIONAL), click "Create member" | Card "Member created" with the one-time password, line "Give this to <name>. It is shown once and cannot be looked up again.", button "I have written it down" | As expected | Not re-run | pass |
| 11.4 | Reset a password | "Reset password" on a roster row | Card "Password reset" with a new one-time password | As expected | Not re-run | pass |
| 11.5 | Remove a member | "Remove" on a roster row, then "Confirm remove" | Member disappears from the roster after the confirmation | Confirmation shown; the removal itself was not re-verified | Not run | partially verified |
| 11.6 | Required fields | Submit the create form with an empty name or username | Refused with "A display name and a username are required." | Not run | Not run | not run |
| 11.7 | Duplicate username | Create a member with an existing username | Refused with the server's message | Not run | Not run | not run |

### First login of a new member

| # | Case | Steps | Expected | Actual | Result |
| --- | --- | --- | --- | --- | --- |
| 12.1 | Forced password change | Sign in with a freshly created account | Password step appears before the office; the new password is then required to sign in | Not run (needs a writable backend and a throwaway account) | not run |
| 12.2 | Profile step | Continue past the password step | Name, section, student code and phone are asked for once | Not run | not run |
| 12.3 | Look step | Continue past the profile step | The look editor opens over the office before the dashboard | Not run | not run |

### Layout at both widths

| # | Case | Expected | Actual 1440 | Actual 390 | Result |
| --- | --- | --- | --- | --- | --- |
| 13.1 | No horizontal page scroll | `scrollWidth == clientWidth` on every surface | 1440 = 1440 | 390 = 390 | pass |
| 13.2 | Header actions reachable | Every header action can be reached | All inline | Menu button "Open the menu" opens the drawer with Admin, Sound, Panel, Board, Look, Profile, Sign out | pass |
| 13.3 | Console health | No page errors | No page errors | No page errors | pass |

## Defects and gaps found

**D1 — The source repo does not contain the code this build was made from.**
The private repo `Abd-ElghanyMohammed/future-elite-hq-frontend` (`main`) ends at
commit `06912ae` "Merge final front-end source history (9e6a8a2)", dated
2026-12-06 12:16 +0200, and its `src/App.jsx` is the earlier agent-office shell
(roster with Call buttons, `⚙ Settings`, "offline brain" badge). It has no
tasks room, no MY PAGE, no look editor, no header menu drawer, no
`hq:open-tasks` event. Trigger: open `src/App.jsx` on `main` and search for
`hq:open-tasks` — absent; the live bundle contains it three times. Every
feature in this document was therefore derived from the published bundle and
observed behaviour, not from repo source. The two files in this commit describe
the live app; the repo's `src/` is two days behind it.

**D2 — withdrawn: the board-delete failure was a test artifact, not a defect.**
The first run clicked "Delete" while the list was re-rendering after a reaction
click, so the click landed on a stale row and no request went out. A clean
re-run against the same build and stub: post, click "Delete" inside that
post's own row, and the row disappears. The network log shows
`DELETE /api/posts/p2` → 200, the list re-fetches, and no error bar appears.
The handler removes the post only after the request resolves and shows the
server's detail in an error bar on failure; nothing failed here. Case 4.5 is a
pass at 1440.

**D3 — The inactivity nudge described in the brief is not in this build.** The
API's `away_notice` field is mapped in the store (`awayNotice`) and never
rendered anywhere in the UI. There is no idle timer, no "still there?" prompt
and no welcome-back message. Presence only shows as "live now" / "offline" in
the roster. If the nudge is expected, it is unimplemented, not broken.

**D4 — First person ships as dead code.** The bundle still contains the
`fp-toggle` button, the "First person" / "Back to office view" labels and the
first-person camera path, but the control is not rendered for any user in this
build. This matches the rollback; the dead code is still shipped in the
2.83 MB payload.

**D5 — A production API URL is baked into the bundle.** With `config.json`
pointing at the local harness, the page still issued one request to
`https://abd-elghanymohammed--future-elite-hq-web.us-east.modal.run/api/meta`
(CORS-blocked, then ignored). Trigger: serve the build with any `apiBase` and
watch the network panel on first paint. Not user-visible, but it means the
build talks to production even when configured elsewhere, and any test or demo
copy leaks traffic to the live API.

**D6 — WebSocket upgrade is not served; the app falls back to polling.** In the
harness the room socket (`/ws/rooms/<room>?token=…`) returned 404 and the app
showed "poll · fallback (no socket: code 1006)" and kept working. Recorded
because it is the intended degradation path, and because a real backend must
serve `/ws/rooms/<room>` for live chat to be push-based.

**N1 — 390 map shows only the viewer's own tag.** Expected behaviour, gated on
viewport width; not a defect. Documented in case 3.2 so nobody files it twice.

## Cases still to run, with what they need

1. Sign-in and every signed-in surface on the live backend with a leader
   account (this run had no credentials; test accounts `shosho` and `meetcheck`
   in the vault are no longer valid — both return "Invalid username or
   password").
2. Two simultaneous live sessions: presence, positions, chat delivery, Call
   reaching the second person.
3. A real meeting: join, microphone, countdown, board note landing in room
   chat, meeting end and the monthly allowance counter.
4. First login of a new member end to end (password, profile, look), then
   hard-delete the throwaway account.
5. Admin removal and the required-field / duplicate-username refusals against
   the real API.
6. The empty-board and over-length post cases.

## Regression checklist for the next build

Run at 1440 and 390 on the published bytes: sign-in (good and bad password),
office floor with every member's tag and no overlaps, walk/drag/zoom, HUD,
My desk, Map, Reset view, roster with Call prefill, room chat send, board post
with each tone, reaction, delete, tasks claim and submit, MY PAGE both tabs,
look editor save, admin create/reset/remove, sign out, and no page errors.
Record the new commit, byte size, SHA-256 and first-served time in
`README.md` with `scripts/build-notes.sh`.
