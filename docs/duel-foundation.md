# The duel room: what is built, and what plugs in where

The foundation for the two-player duel he asked for, and the interfaces the rest
of the pieces attach to. Written so that somebody can take one piece below and
work without touching another.

- Branch: `feature/buckshot-room` in `future-elite-hq-frontend`
- Branched from: `rebuild/four-rooms` at `4d3e084` ("Table tennis: the table in
  the plaza, the lobby and the match")
- Not merged, not deployed, and nothing on `rebuild/four-rooms` touched: another
  agent is splitting `App.jsx` there.

## The flow, in one list (to be corrected before the rest is built)

1. **The room.** A dark room north of the office, out of its north door. One
   table, two chairs facing each other, one lamp over the table, and a coin
   lying on it.
2. **The invite.** Standing at the table offers to open the invite panel. The
   panel lists only members who are online with the dashboard open - an open
   socket, not a last-seen time - and never yourself.
3. **The seating.** The invitee accepts. Their character walks to the far chair
   and sits; the challenger sits in the near one. Two humans, never a bot.
4. **The toss.** The coin on the table is tossed. The server decided it; the
   toss only presents the result, so both players see the same side.
5. **The camera.** Once both are seated, each screen goes first person across
   the table: you see the other player's masked face, your own hands and the
   gun. Nothing else in the room is in shot.
6. **The shells.** The load is shown to both as counts (how many live, how many
   blank), never as an order. On your turn you shoot yourself or the opponent.
   Blank at yourself keeps the turn; everything else passes it. The order stays
   on the server for the whole load.
7. **The match.** Best of three. Health per round is his to choose and is 2, 3,
   4 for now. No items in round one, two per load in round two, four in round
   three, four in hand. A seat at zero loses the round; two rounds take the
   match; a rematch is offered at the end.
8. **A seat that drops.** Held for sixty seconds, then it forfeits. Both gone
   cancels the match with no winner.

If any line above is not what he meant - especially the seating and the camera -
it is cheap to change now and expensive after four people have built against it.

## What this branch contains

| File | What it is | Lines |
| --- | --- | --- |
| `src/office/duel.js` | one round: seats, turn, tube, items, the win, `publicView` | ~430 |
| `src/office/duelMatch.js` | the match: best of three, round rules, the toss, the alternation, the hold | ~300 |
| `src/office/duelPlan.js` | where the room, table, seats, coin and walls are, in numbers | ~130 |
| `src/office/duelRules.js` | the rules piece's interface. **Not written: this is the piece to take** | ~140 |
| `src/lib/duelProtocol.js` | the message list, the client's builders and parser | ~160 |
| `src/lib/duelSocket.js` | the duel's socket, built the way the room socket is | ~150 |
| `src/components/office/DuelRoom.jsx` | the room drawn: floor, walls, doorway, lamp, table, two chairs | ~200 |
| `src/components/office/DuelProps.jsx` | every prop on the table, procedural, in the office's own materials | ~290 |
| `tools/duel-model.test.mjs` | 21 checks on the round (`npm run test:duel`) | ~250 |
| `tools/duel-match.test.mjs` | 13 checks on the match (`npm run test:duel`) | ~200 |
| `tools/duel-redaction.test.mjs` | 10 checks attacking `publicView` (`npm run test:duel`) | ~200 |

The room sits under `src/components/office/` with the rest of the office
components, not beside `TableTennis.jsx`. Wired in: `src/office/World.jsx`
renders `<DuelRoom />`, and
`src/office/collide.js` treats `DUEL_WALLS` as solid, so the room can be walked
into through its door and not through its walls.

## What is deliberately not built

The five pieces below. Each one has its own files, its own exports to consume,
and one thing it must not touch.

### 1. The invite panel and the online-only list

- Owns: a new `src/components/office/DuelInvite.jsx`, its CSS, and the wiring in
  `ThreeOffice.jsx` (one `useState`, one `<DuelNear>` line, one overlay line).
- Consumes: `DuelNear`, `DUEL_SPOT`, `seatAnchor` from `office/DuelRoom.jsx`;
  `build.invite/accept/decline` from `duelProtocol.js`; the `onOnline` and
  `onInvited` callbacks of `openDuelSocket`.
- Must not touch: `duel.js`, `duelMatch.js`, `duelRules.js`, `duelPlan.js`.
- "Online with the dashboard open" is the server's `duel.online` list, which is
  every member with an open duel socket - not `last_seen_at`, which stays true
  for five minutes after somebody closes the tab.

### 2. The atmosphere, the coin, the masked faces and the first-person view

- Owns: a new `src/components/office/DuelMatch.jsx`, whatever face, mask and coin
  models it needs, its CSS, and the `<DuelRoom>{children}</DuelRoom>` slot.
- Consumes: `DUEL_SEATS[i].camera` and `.lookAt` (the eye and the point it looks
  at, in world coordinates), `seatAnchor(seat).position` and `.facing` for the
  figures, `DUEL_TABLE` and `DUEL_COIN` for the gun and the coin on the table,
  and `duel.event` frames for the things that make noise.
- The coin: our own model, our own sound, and it lands on `match.coin` from the
  server. It never flips locally and it never decides anything - the animation
  presents a result that already exists. Same rule as the shells.
- Must not touch: `DuelRoom.jsx` (it may pass `children`, never edit it),
  `duel.js`, `duelMatch.js`.
- Our own audio and our own models: nothing copied from the original game.

### 3. The rules engine

- Owns: `src/office/duelRules.js`, and nothing else. One module, as he asked.
- Implements: `loadTube`, `dealItems`, `resolveShot`, `useItem`. Items are dealt
  per load from a shared pool, both seats drawing at the same moment. Every
  signature, the resolution order and the event vocabulary are already written
  in that file; the bodies throw with a message naming the file.
- Consumes from `duel.js`: `fire`, `damage`, `heal`, `advanceTurn`, `spendItem`,
  `giveItem`, `endGame`, `appendLog`, `checkTube`, `chambered`, `LIMITS`,
  `ITEMS`. From `duelMatch.js`: `roundRules`, `holderForLoad`, `loadStarted`,
  `roundFinished`.
- Must not touch: `duel.js` or `duelMatch.js` (if a model is wrong, say so - do
  not edit around it), the transport, the scene.
- Tests belong in `tools/duel-rules.test.mjs` with `npm run test:rules`, in the
  same shape as the two that exist: a fixed `rng`, a whole load played out, no
  browser.

### 4. The server that owns the game

- Owns: a new `app/game/` package and `app/api/duel_ws.py` in
  `Abd-ElghanyMohammed/future-elite-hq` (the API repo), plus the two lines that
  register the router in `app/main.py`.
- Mounts `GET /ws/duel?token=...` with the handshake `/ws/rooms/{room_id}`
  already uses (`app/api/ws.py`): same `_token`, same `_origin_allowed`, same
  `ready_member_from_token`, same `ratelimit.ws_handshake_*`. Copy it; do not
  invent a second auth path.
- Imports `duel.js`, `duelMatch.js` and `duelRules.js` as the single source of
  the rules. A second copy of the rules on the server will drift, and then a
  client can disagree with the server about what is legal.
- Holds per member: one socket, one match, one seat. Sends `matchView(match,
  seat)` and never the state itself. Calls `coinFor` once per match, and
  `checkHold` on a timer.
- Must not: send the tube order, accept an action from a seat whose turn it is
  not, or let a client name its own damage or its own toss.

### 5. The two-page test

- Owns: `docs/duel-uat.md` and whatever script drives it.
- Needs two browsers with separate profiles (two cloud-browser configs, or one
  normal and one private window) because the session token is in `localStorage`
  per origin: two tabs of one browser are one member.
- Pass/fail per step: invite list shows only the online member; accept; both
  seated; both screens first person with the other's masked face; the coin lands
  on the same side on both screens; a blank at self keeps the turn; a live at
  self costs one health; a live at the opponent costs them one; the tube reloads
  when empty and the first holder alternates; a seat at zero ends the round; two
  rounds end the match and offer a rematch; a closed tab is held for sixty
  seconds and then forfeits.

## Redaction: why the order cannot reach a browser

This is the boundary the whole game rests on, so it is defended twice and
attacked once.

**In the model.** `publicView(state, seat)` is built field by field; the tube is
reduced to `{ left, live, blank }` and the only shell that can appear is the
chambered one, for the seat in `state.revealedTo`. Nothing spreads the state.

**In the transport.** `duelProtocol.js` has `findHidden`, and `parseServer`
refuses a `duel.state`, `duel.ended` or `duel.event` frame that carries one: any
array of `live`/`blank` strings anywhere in the frame, or an array under a name
that means an order (`stack`, `order`, `deck`, `shells`, `chambered`). A server
bug therefore shows up as a game that will not start, which is loud and wins
nobody anything, instead of shells one player can see.

**In the test.** `tools/duel-redaction.test.mjs` builds the fullest state the
model can be in - items in hand, a revealed shell, an ejected shell, a sawed
barrel, a cuff, a paused seat, log entries - and runs it through every path a
client can take: `publicView` for both seats and an onlooker, `matchView` for the
same three, the serialised JSON, and the client's parser fed a deliberately
leaky frame. It also pins the exact field sets of both views, so a field added
to the state later cannot start flowing to a browser without somebody editing
that test and saying why.

Any piece that adds a field to what a browser sees has to change that test. That
is the point.

## The socket, message by message

`/ws/duel?token=<bearer>` — one connection per member, opened when the dashboard
is signed in, closed on sign out. The token may also arrive as the second
subprotocol value (`["bearer", token]`), the way the room socket allows.

Client to server (builders in `duelProtocol.js`):

| Message | Body | Notes |
| --- | --- | --- |
| `duel.invite` | `{ to }` | member id; refused unless that member has an open socket |
| `duel.accept` | `{ challenge }` | the invitee only |
| `duel.decline` | `{ challenge }` | the invitee only |
| `duel.ready` | `{ match }` | my character is at the table and my screen is in first person |
| `duel.action` | `{ match, action }` | `{kind:'shoot',at:'self'\|'other'}` or `{kind:'item',item:'beer'}` |
| `duel.rematch` | `{ match }` | yes to the rematch on offer |
| `duel.leave` | `{ match }` | forfeits or voids, per the hold rules |
| `duel.ping` | — | every two seconds, so a proxy releases what it holds |

Server to client:

| Message | Body | Notes |
| --- | --- | --- |
| `duel.online` | `{ members: [{id,name}] }` | who may be invited; on connect and on every change |
| `duel.invited` | `{ challenge: {id, from:{id,name}, expiresAt} }` | to the invitee's socket only |
| `duel.state` | `{ match: matchView }` | redacted for that recipient, after every change |
| `duel.event` | `{ match, event }` | one thing that happened, for sound and motion |
| `duel.ended` | `{ match, winner }` | the match is over |
| `duel.error` | `{ code, detail }` | codes are listed in `duelProtocol.js` |

Rules the server keeps:

- Every state frame is `matchView(match, seat)`, which carries
  `publicView(match.game, seat)`. `state.tube` is an order and must never be
  serialised; `publicView` sends `{ left, live, blank }`.
- The chambered shell reaches a client only for the seat a magnifying glass was
  used by (`state.revealedTo`); the shell a beer ejected is public.
- The toss is `coinFor` on the server, once, in `match.coin`. No client computes
  it.
- An action is checked against `legalActions(state, seat)` before it is applied.
  A refused action comes back as `duel.error` and changes nothing.
- One match per member. A second invite while in a match is `already_in_game`.

## The state, field by field

A match, from `duelMatch.js`:

```
id, bestOf, phase('lobby'|'playing'|'between'|'over'|'cancelled'),
round, roundWins[2], rounds[{round,winner}], seats[2]{index,memberId,name},
coin (the toss: 0|1), loadsPlayed, game (the current round | null),
away[2] ({since,deadline}|null), winner, rematchOffered, updatedAt
```

A round, from `duel.js`:

```
id, rules, phase('lobby'|'seated'|'turn'|'paused'|'over'),
seats[2]{index,memberId,name,hp,hpMax,items[],seated},
turn, load, tube[] (server-only), revealedTo, ejected, sawed, cuffed,
paused{seat,reason,at}|null, log[], winner, startedAt, updatedAt
```

`matchView(match, seat)` is the only shape a screen sees: the score, the round,
the hold timers, the round's rules, and the round itself through `publicView`.

Model invariants a client may rely on:

- `checkTube` refuses any load that is not 2..8 shells with at least one of
  each, even loads split evenly and odd loads one apart.
- `damage` is the only way health changes, it stops at zero, and it settles the
  round's winner in the same call.
- `advanceTurn({keep:true})` keeps the turn (a blank fired at yourself) and
  clears the private reveal; a cuffed seat loses exactly one turn.
- A seat may act only on its own turn, and only through `legalActions`.
- The first holder is `holderForLoad(match)`: the toss for load one, then strict
  alternation, across rounds as well as within them.

## The decisions, and where each one lives

All six are settled. Change a value, never a code path.

1. **Who holds the gun.** The toss (`match.coin`, set by `coinFor` on the
   server) decides the first load; `holderForLoad` alternates every load after
   it. `duelMatch.js`.
2. **Health.** Equal for both seats, chosen by him and still open. The ladder in
   the code is 2, 3, 4 (`HP_BY_ROUND` in `duelMatch.js`), and it is provisional:
   the original is 2, 4, 4 in story mode with two faded charges, and the official
   multiplayer mode lets the host pick 1 to 6 or random. One line changes when he
   picks, and nothing reads the numbers directly.
3. **One round or a series.** Best of three, two rounds takes it, rematch
   offered: `MATCH.bestOf`, `roundFinished`, `rematch`.
4. **Items.** None in round one, two per load in round two, four per load in
   round three, the advanced items from round three, four in hand:
   `ITEMS_PER_LOAD` (`[0, 2, 4]`), `MATCH.advancedFromRound`,
   `MATCH.itemSlots`. Dealt per load, not per round, from a shared pool both
   seats draw from at the same moment.
5. **A disconnect.** Hold sixty seconds, resume the exact state, forfeit on
   timeout, cancel if both are gone: `MATCH.holdSeconds`, `away`, `back`,
   `checkHold`.
6. **The coin.** There is no coin toss in the original game at all. This is his
   idea and ours to own, so it is never described as a rule of the game: a real
   object on the table (`DUEL_COIN`), our own model and sound, presenting the
   server's result (`duelMatch.coinFor`, the `toss` event in `duelRules.js`).

## Where the numbers came from

Six of these come from a public decompilation of the build, and every one is a
named constant with the original's behaviour in the comment beside it.

**The load.** A generated load is 2 to 8 shells; live is `max(1, total / 2)` in
integer division and blank takes the rest, so on an odd count the extra shell is
always a **blank** and live is capped at four. A load is never live-ahead. The
3-live/2-blank case is story mode's fixed preset table, which this game does not
use, so `checkTube` refuses a live-ahead tube. `LIMITS.tube`.

**The items.**

- Expired medicine is a float roll under 0.5, exactly 50 percent; the 40 percent
  in older guides is an old build. `MEDICINE_HEAL_CHANCE`.
- The burner phone reveals a random shell **after** the chambered one, counting
  the current shell as the first. The use is spent even when it finds nothing,
  and the original's refusal to name positions seven and eight is a quirk we do
  not copy.
- Handcuffs do not survive a reload: both seats' cuffs are cleared before items
  are dealt, so a cuff on the last shell is wasted in the original. Ours is
  **refused** instead, so nobody loses an item to a dead turn: `itemBlocked`.
  A cuff costs exactly one turn: `advanceTurn`.
- Adrenaline's steal window is seven seconds; on timeout the steal reverts and
  the adrenaline is spent. A disconnect inside the window gets the same
  treatment: `STEAL_SECONDS`, `openSteal`/`closeSteal`, and `away()` in
  `duelMatch.js` reverts an open steal.
- The saw carries: it is a turn-scoped flag, so a beer that ejects the sawed
  shell leaves the next live shot that turn still doubled. `advanceTurn` does
  not clear it; only a live shot does.
- A cigarette at full health is allowed and consumed, the heal just clamps:
  `itemBlocked` no longer refuses it.

**Health.** 2, then 4, then 4, with two faded charges: the last two points do
not heal, and once only faded ones remain a cigarette is spent for nothing and
the next hit kills. Round one is two health, both faded, and no items - the
first hit ends it, which is how the original plays. `HP_BY_ROUND`,
`RULES.faded`, `heal`, `damage`.

**The jammer.** It skips the chosen seat's next turn, and the skip dies when the
tube is reloaded. It is a separate field from the handcuff on purpose: a cuff is
spent by the turn it skips, a jammer expires with the tube, so a jammer played on
the last shell is wasted - and is refused for that reason - losing an item with
nothing to show for it is invisible until it has already cost a turn, so it is
not allowed to happen silently. The same rule, and the same reason, as the cuff. `RULES.jammed` is the field, `advanceTurn` spends it, `start` clears it.

**The pool.** A two-human match draws from the original multiplayer pool:
cigarettes, magnifying glass, beer, handsaw and the jammer, with adrenaline, the
burner phone and the inverter from round three. Handcuffs and expired medicine
are out; the remote is out because it does nothing with two players.
`MULTIPLAYER_POOL`, `MULTIPLAYER_LATER`.

**The rest of the original.** No turn timeout exists in the original at all (it
was only ever a requested feature). Single player's only rematch is the yes/no
after three rounds and it waits forever; multiplayer offers none. There is no
ready check, no countdown and no backfill.

## The models

Every prop on the table is procedural geometry built from primitives in code, in
the office's own style and palette - the same way the members are built. No
Blender, no imported files, nothing downloaded: that route was killed once and
is not reopening.

They live in one module, `src/components/office/DuelProps.jsx`, beside the
character's own geometry, so proportions and materials stay shared. The pool a
two-human match actually sees is what is modelled: shotgun, saw, beer,
cigarettes, magnifying glass, adrenaline, burner phone, inverter, jammer, and the
coin. No handcuffs, no expired medicine, no remote.

Each prop is built to read from across a dark table, not from ten centimetres
away: a chunky silhouette, one bright edge, and a colour that survives a single
warm lamp. `PROP_SPOTS` puts each one on the table so the match layer never has
to decide where the gun goes.

**Filming it.** `src/components/office/DuelFilm.jsx` is a presentation rig, not
the game camera. It is mounted in `OfficeScene.jsx` beside `<World />` and it
only runs when the page was opened with `?duel=film`, so a member in a normal
session can never lose the camera to it. With that flag it takes the camera for
twenty seconds and walks it in through the door, over the lamp, down over the
props on the table, and into the near seat looking across at the empty chair. It
puts the camera back where it found it, and `DUEL_FILM.shots` is the shot list in
one place. The game's own first-person camera belongs to the match piece and is
not this.

**Still owed on the models:** a rendered screenshot at the real playing distance.
They compile and the reference check passes, but nobody has looked at them yet,
and that is the only proof that counts for this piece.

## Ours, and marked as ours

These are his choices, not the original's, and each is a constant:

| Constant | Value | What it does |
| --- | --- | --- |
| `TURN_SECONDS` | 90 | the turn passes without firing on expiry, so nobody loses health to a distraction |
| `REMATCH_SECONDS` | 60 | the rematch offer closes and defaults to declined |
| `INVITE_SECONDS` | 60 | an invite expires; the host may cancel before both are seated (`cancelInvite`) |
| `STEAL_SECONDS` | 7 | the original's adrenaline window, kept |
| `MEDICINE_HEAL_CHANCE` | 0.5 | the original's own roll, kept |

The coin toss is ours too: there is no coin toss in the original game at all,
and it is never described as a rule of the game.

## Commands

```
npm test              # every suite, every result, fails at the end if any failed
npm run test:duel     # just the duel: 48 checks, no browser
npm run build         # one index.html, as the deploy flow wants
```

The rules piece adds `npm run test:rules`; the two-page test adds its own.
