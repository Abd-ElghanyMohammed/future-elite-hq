# Future Elite HQ

A 3D virtual office for the team. Every member has a character that sits at a
desk in a shared floor plan with a meeting room, a map of the building, a team
board, a tasks room and a chat that follows the room you are standing in.

The app is one self-contained `index.html` built from this repo (`npm run
build`) and published as a single file. It talks to a Python API
(`config.json` → `apiBase`).

- Live app: https://abd-elghanyMohammed.github.io/agent-office/
- Accounts are created by the team leader. There is no sign-up.
- Test record for the current build: see [UAT.md](UAT.md).

## Signing in

1. Open the live link.
2. Type the USERNAME and PASSWORD the team leader gave you.
3. Click **Sign in**.

Wrong credentials stay on the card with "Invalid username or password". A new
account is walked through three steps before the dashboard: a new password,
your profile details, then your look. Everyone else goes straight to the
office.

## The screen

The office floor fills the page. Your character stands at your desk, and every
member's name floats above their character. Click the floor to walk, drag to
look around, and use the wheel to zoom.

- Top bar: **Future Elite HQ**, a badge showing your name, then **Admin** (team
  leader only), **Sound**, **Panel**, **Board**, **Look**, **Profile**,
  **Sign out**.
- Bottom right: **Tasks**, **My desk**, **Map**, **Reset view**.
- Right side panel: **ROSTER** with everyone's role and a **Call** button, and
  the **MEETING ROOM** chat underneath.

On a phone the top bar collapses: tap the menu button (three lines) to open
**Admin**, **Sound**, **Panel**, **Board**, **Look**, **Profile** and **Sign
out**. The side panel starts closed; open it with **Show the side panel** and
close it with the **×**.

## Member guide

**Office floor.** Click the floor to walk there. **My desk** walks your
character back to your own desk. **Reset view** puts the camera back to the
default angle. Walking is the only way to change which room you are in, and
the chat follows the room.

**Map.** **Map** opens the building map: the lounge, Room A, Room B, the
meeting rooms, gym, pool, padel court, free plot and the department floor. At
phone width the map shows only your own name tag, on purpose; the office floor
still shows everyone.

**Tasks.** **Tasks** opens the tasks room. Tasks are grouped as **OPEN**
(anyone can take them, button **Claim**), **YOURS** (yours to finish, button
**Submit**), **IN SOMEONE ELSE'S HANDS** (claimed by someone else) and
**WAITING** (submitted, waiting for the leader). Each row shows who posted it,
who holds it and its due date.

**My page.** **Profile** opens **MY PAGE**. **My character** explains that your
character is edited on the map itself and offers **Change my look in the
office**. **My details** holds your USERNAME (what you sign in with, 3-24
letters, numbers, dot or underscore), NAME, SECTION, STUDENT CODE and PHONE.
Change what you need and click **Save details**. Your code and phone are
visible only to you and the team leader.

**My look.** **Look** opens **YOUR LOOK** over the office: the office behind
the panel is the live preview. Start from a preset (Casual, Sporty, Formal,
Cozy, Bold, Late night, Surprise me) or pick each piece yourself: Girl/Boy,
build, height, facial hair, glasses, hair style, hair thickness, tops, bottoms,
shoes and extras. **Save and go back** keeps it and closes the editor;
**Cancel** throws the changes away.

**Directory.** The side panel lists every member with their role and whether
they are "live now" or "offline", and marks you as "you". **Panel** hides the
side panel; **Show the side panel** brings it back.

**Chat.** The **MEETING ROOM** panel under the roster is the room chat: type in
the box and press **Send**. If you are in more than one room, the room
selector at the top of the panel switches between them and shows unread counts.
**Call** next to a member drops "call the <role>" into the composer for you.

**Team board.** **Board** opens **TEAM BOARD**: the team's posts with author,
time and a tone label. Write in the composer, choose a tone (**IMPORTANT**,
**ATTENTION** or **NORMAL**) and click **Post**. Click a reaction under a post
to add yours. **Delete** appears on your own posts (and on the leader's posts
if you are the leader). **Done reading** clears the unread count.

**Meetings.** In the meeting panel choose **Start a meeting**, set **HOW LONG**
(the chips or a custom number of minutes), pick the **ROOM**, check **WHO** is
coming, and start. The panel shows the monthly allowance line. Joining gives
you the microphone control and the countdown; a note written in the meeting
lands in the room chat.

## Leader guide

The leader's account has one extra button: **Admin**.

**Add a member.** **Admin** → **ADD A MEMBER** → fill **DISPLAY NAME**,
**USERNAME** and **SECTION (OPTIONAL)** → **Create member**. The panel then
shows the one-time password with "Give this to <name>. It is shown once and
cannot be looked up again." Copy it and click **I have written it down**. Send
the username and password to the member yourself; nothing is emailed.

**Reset a password.** **Admin** → **Reset password** on the member's row → the
same one-time card appears with a new password. Again, it is shown once.

**Remove a member.** **Admin** → **Remove** on the member's row → confirm with
**Confirm remove**. The member disappears from the roster and from the office.

**Who can do what.** Only the leader creates, resets and removes accounts. Every
member edits their own username, password, details and look. Nobody can edit
someone else's.

## Build notes

<!-- BUILD-NOTES-START -->
| Field | Value |
| --- | --- |
| Publish commit | `38ff950e4d51a0180a9088118df9fdc1bc0e4786` |
| index.html bytes | 3804503 |
| SHA-256 | `ea6450994404167ab041e21bd8d880e4c5feed81f1ba917475a4453e772c32dc` |
| First served | 10 Dec 2026, 00:08:56 EET |
| Workflow run | https://github.com/Abd-ElghanyMohammed/agent-office/actions/runs/48416812669 |
| Rollback point | `f8378ce2` (build dbf2199f); before both bundle patches, `cca5cfc2` (build cd6e6879) |
| What changed | The visible "Attempt N." count no longer persists in localStorage, so a reopened tab starts again at one<br>No client-side lock exists any more: the 15/30/60-minute local lock is gone and a stored one is ignored<br>The server's count is untouched: the cooldown still lands on the fourth real failure in the 900-second window, and the screen shows the server's own sentence when it refuses |
| Bundle patch history | Change 1 on cd6e6879: `if(t<=M5e)` -> `if(!0)` and `locked:t>r` -> `locked:!1`. Change 2 on dbf2199f: `const t=nR(mM)+1` -> `const t=(window.__feTries=(window.__feTries||0)+1)` and `function R5e(){return nR(mM)}` -> `function R5e(){return 0}` |
| Known source gap | The live sign-in screen does not exist in this repo. src/components/Login.jsx is a 39-line plain form with no attempt counter, greeter or lock, and no branch carries the live version, so both changes above are byte-level patches of the shipped bundle. A `npm run build` from this repo loses them. Recover that screen's source and make the changes there; every further bundle patch makes that harder. |
| Not the deploy target | `/app` on futureelitehq.alwaysdata.net serves an older frontend and is not where this build ships; the live app is https://abd-elghanyMohammed.github.io/agent-office/ |
<!-- BUILD-NOTES-END -->

This block is refreshed after every verified publish, and only this block is
rewritten: run `scripts/build-notes.sh <publish-commit> <bytes> <sha256>
"<first-served time>" "<one-line change>"` from the repo root after the live
check confirms the new bytes.

## Developing

```
npm install
npm run dev      # local dev server
npm run build    # produces the single-file index.html
```

The build output is copied to the Pages repo as the root `index.html`;
`config.json` in the Pages repo is not part of this build and must not be
overwritten.
