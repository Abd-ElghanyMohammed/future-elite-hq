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
| `src/office/duel.js` | one round: seats, turn, tube, the win, `publicView`, the reload | ~420 |
| `src/office/duelFacts.js` | the catalogue and the limits both the model and the items read | ~45 |
| `src/office/duelItems.js` | the inventory: what a seat carries, what it may use, the open steal | ~85 |
| `src/office/duelMatch.js` | the match: best of three, round rules, the toss, the alternation, the hold | ~300 |
| `src/office/duelPlan.js` | where the room, table, seats, coin and walls are, in numbers | ~130 |
| `src/office/duelRules.js` | the rules piece: the load, the deal, the trigger pull, the items | ~300 |
| `src/lib/duelProtocol.js` | the message list, the client's builders and parser | ~160 |
| `src/lib/duelSocket.js` | the duel's socket, built the way the room socket is | ~150 |
| `src/components/office/DuelRoom.jsx` | the room drawn: floor, walls, doorway, lamp, table, two chairs | ~200 |
| `src/components/office/DuelProps.jsx` | every prop on the table, procedural, in the office's own materials | ~290 |
| `tools/duel-model.test.mjs` | 28 checks on the round (`npm run test:duel`) | ~360 |
| `tools/duel-rules.test.mjs` | 25 checks playing whole exchanges through the rules (`npm run test:duel`) | ~300 |
| `tools/duel-match.test.mjs` | 18 checks on the match (`npm run test:duel`) | ~260 |
| `tools/duel-redaction.test.mjs` | 11 checks attacking `publicView` (`npm run test:duel`) | ~215 |

The room sits under `src/components/office/` with the rest of the office
components, not beside `TableTennis.jsx`. Wired in: `src/office/World.jsx`
renders `<DuelRoom />`, and
`src/office/collide.js` treats `DUEL_WALLS` as solid, so the room can be walked
into through its door and not through its walls.

## What is deliberately not built

Three pieces are left: the invite panel and its online list, the server that
owns the game, and the two-page test. The rules engine, which used to be the
fourth, is built and tested - see section 3. Each piece has its own files, its
own exports to consume, and one thing it must not touch.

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

### 3. The rules engine — built

- `src/office/duelRules.js` implements `loadTube`, `dealItems`, `resolveShot`
  and `useItem`, and `tools/duel-rules.test.mjs` plays whole exchanges through
  it: a load, a shot that empties the tube, the reload and its holder, a round
  that ends, and every item once.
- It touches no model. Where the model needed something it did not have - a
  reload that does not heal, a field for what the phone named - the model got
  that function or field, with this document updated in the same push.
- Three numbers in it are ours and not the original's, and each is marked in
  the file: the size of a load (`DEFAULT_LOAD`, four), duplicates allowed when
  the deal draws, and the thief's pick under adrenaline being random unless the
  caller passes the item it chose. None of them is in the rules document.
- The resolution order is the document's, in one place: fire, damage if live,
  keep the turn only for a blank at yourself, pass the turn otherwise, and a
  load that runs out always ends the turn and reloads with the next holder from
  the alternation.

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
2. **Health.** Settled by the rules document: 2 in round one, 3 in round two, 4
   in round three, equal for both seats, and no faded charges - every charge
   heals and healing clamps at the round's maximum (`HP_BY_ROUND` in
   `duelMatch.js`, `RULES.faded` in `duel.js`).
3. **One round or a series.** Best of three, two rounds takes it, rematch
   offered: `MATCH.bestOf`, `roundFinished`, `rematch`.
4. **Items.** None in round one, two per load in round two, four per load in
   round three, the advanced items from round three, four in hand
   (`MATCH.itemSlots`):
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

## The settled rules

These come from the twelve-page rules document built off the game's own
decompiled code. Every one is a constant or a model function, and where an
earlier brief said something different the document wins - the places where they
disagree are listed at the end of this section.

- **Hand.** Four item slots a seat (`MATCH.itemSlots`). The eight in this
  document's earlier draft was superseded by the rules document.
- **Loads.** Two to eight shells, live is `max(1, floor(total / 2))`, blanks the
  rest: never more than four live, never more live than blank (`checkTube`).
- **Items per load.** None in round one, two in round two, four in the final
  round (`ITEMS_PER_LOAD`).
- **Turn.** A blank fired at yourself keeps the turn and can be chained
  indefinitely; shooting yourself live ends it, shooting the other seat ends it
  either way, and being shot costs the victim no turn. A turn also ends without a
  shot on a beer over the last shell, and the end of a load always ends it
  (`advanceTurn({ keep })`). A live shell at yourself costs two when the barrel
  is sawed (`rules.damage.sawed`).
- **Saw.** The barrel regrows when the turn ends, survives a beer inside the
  same turn, and two saws in one turn do not stack (`advanceTurn`,
  `itemBlocked`).
- **Burner phone.** Names a random shell after the chambered one, numbered from
  the current shell, never the chambered one. It may name the seventh or eighth:
  the original refusing to is a bug, not a rule. It is consumed either way.
- **Handcuffs.** Cleared on reload, exactly one turn, and wasted if played on the
  last shell of a load.
- **Expired medicine.** Fifty percent, hard-coded. Two charges, or minus one.
- **Cigarette.** Applied and clamped: at full health it heals nothing and is
  still consumed.
- **Adrenaline.** A seven-second steal window (`STEAL_SECONDS`). A timeout
  reverts the steal, no item changes hands, and the adrenaline is spent.
- **Health.** 2, then 3, then 4, equal for both seats and with no faded charges
  (`HP_BY_ROUND`, `RULES.faded` set to zero).
- **No turn timer.** There is none, and none may be added.
- **Disconnect.** Sixty seconds to return, then the seat forfeits
  (`MATCH.holdSeconds`); a disconnect inside a steal reverts the steal.
- **No rematch.** The match ends, the winner goes to the board, both back to the
  lobby.

### Where this document overruled an earlier brief

Kept here so nobody re-litigates it from a stale note:

- **"Firing any shell ends the turn"** was a bad compression in one brief. The
  document's own table is explicit: a blank at yourself keeps the turn and blanks
  chain. `advanceTurn({ keep: true })` is that path and it is load-bearing.
- **The turn timer (90 s) and the rematch offer (60 s)** were both asked for
  earlier and both are gone: the document forbids the first and has no second.
- **Eight item slots** was our earlier number and this document's; the rules
  document caps the hand at four, and four is what the model carries.
- **A cuff or jammer on the last shell** was refused by us rather than wasted;
  the document says wasted, so it is allowed and spent.
- **The burner phone refusing positions seven and eight** was in one brief and
  is wrong twice over: it is a bug in the original, not a rule, and the phone may
  name either.

## Commands

```
npm test              # every suite, every result, fails at the end if any failed
npm run test:duel     # just the duel: 48 checks, no browser
npm run build         # one index.html, as the deploy flow wants
```

The rules piece adds `npm run test:rules`; the two-page test adds its own.


## The room's music

The theme is one file, served as a file, and it is the only audio asset in the
build. `public/audio/duel-theme.mp3` (710 KB, 29.54 s, 192 kbps stereo, rendered
seamless so the last sample joins the first) is copied by vite to
`app/static/frontend/audio/duel-theme.mp3` and served at
`/app/audio/duel-theme.mp3`. It is loaded as an `Audio` element whose `src` is
resolved against the bundle (`BASE_URL`), never inlined as a data URL, and it is
routed through `createMediaElementSource` into the sound library's music bus, so
the header's Sound button and the app's own levels apply to it.

- **Where it plays.** `DuelMusic` in `DuelRoom.jsx`, mounted by `OfficeScene`
  beside `DuelNear`. In the room means inside the room's own footprint less a
  0.4 m margin, not a radius: a circle either cuts the corners off or leaks into
  the corridor. It is not mounted in film mode, so the clip is shot silent.
- **Loop and entry.** `loop = true`; every entry rewinds to 0 before playing, so
  it never starts mid-phrase. Leaving stops it and rewinds.
- **Level.** The music bus is 0.08, against 0.9 for the effects and 0.8 on the
  master: about 11 dB under the effects, which is atmosphere you can talk over.
  The effects are on their own bus and are neither ducked nor changed.
- **The switch.** There is one, the header's Sound button, persisted per browser
  as `fe.sound.v1` and applied to the master gain. The theme sits under it, so a
  second switch would only be able to disagree with the first. Muting pauses the
  theme; unmuting inside the room picks the phrase up rather than restarting it.
- **Autoplay.** The theme starts on the same gesture that calls `unlock()`. If a
  member is in the room before touching anything, `musicEnter` records the wish
  and `unlock` starts it. A refused `play()` is caught and retried on the next
  gesture: no throw, no unhandled rejection, no dead control.

`tools/duel-music.test.mjs` checks all of that at the source, since a browser is
the one thing this repository's checks do not have.


## The way in

The room sits north of the office, and from the office camera its floor is
invisible: the seat projects to (545, 185) at 800x450, inside the frame, but the
sight line from the felt back toward the camera crosses the building's north wall
at (5.6, 5.70) where the wall is 8.5 m tall. In the frame and still hidden -
which is why nobody could click their way to the table.

So the way in is marked where it can be seen. The building is drawn as a
dollhouse: the walls on the camera's side are 2.1 m parapets and only the two far
outer walls stand full height. A threshold painted on the corridor floor at the
north door is behind those parapets - the sight line from that floor is stopped at
y 1.67 by a 2.1 m wall - so the marker is a lit sign hanging over the door at
(0, 2.7, -13.7), which projects to (514, 178) at 800x450 and is clear.

- **The marker.** `DuelEntrance` in `DuelRoom.jsx`: a warm panel with the room's
  name, its own glow, and the panel itself as the click target. It is not drawn
  in film mode.
- **The walk.** Clicking it walks the member to `DUEL_DOOR.inside`, inside the
  room. `route()` in `collide.js` now sends a walk to the duel room out of the
  office's north door and in through the room's own door; without that the route
  was a straight line from the last room door and the body slid along the north
  wall until the walk gave up.
- **The view once inside.** The office camera cannot show the room, so being
  inside its footprint opens `DuelStandingView` - the room from just inside its
  own door, with "Sit at the table" and "Back to the office". It is the same
  own-canvas pattern as the seated view.
- **The seat prompt.** `DuelNear` offers the seat anywhere inside the room's
  footprint, not on one spot: the farthest corner is 7.10 m from the table's
  centre and is still offered. The 4.5 m radius remains for the threshold just
  outside the door.

`tools/duel-reach.test.mjs` computes all of this from the app's own framing code
- the same `frameBox`, azimuth and elevation - and checks the marker's pixel, the
occlusion, the walk and the prompt. It is arithmetic, not a screenshot.


## Props as files

The table props are modelled in Blender and loaded as GLBs, not built from
primitives. `public/models/duel/<id>.glb` beside a `manifest.json`, so vite copies
them next to the bundle and they are fetched as files; the editable source is
`models/blender/duel-props.blend`, outside `public/`, so it never ships.

- **The loader.** `src/office/duelModels.js`. One `GLTFLoader` parse per file,
  cached by URL; each instance is `scene.clone(true)`, which shares geometry and
  materials by reference, so eleven props are eleven objects and one upload.
  Clones get `castShadow` and `receiveShadow`. Materials come from the GLB and
  are never assigned to or edited in code.
- **Never an empty slot.** `PropFor` asks for the model and draws the code prop
  until it lands, or forever if the file fails. `USE_MODELS` in the loader is the
  flag: every id is in it now, and taking one out puts that prop back on
  primitives.
- **Ids.** The table's item ids are not the file names in two places: `glass` is
  `magnifier.glb` and the second can is `beer.glb` (`MODEL_OF` in `DuelProps.jsx`).
- **Both cameras.** The seated view, the standing view and film mode all render
  `DuelRoom`, so all three draw the loaded models.
- **Measured on arrival** by `tools/duel-models.test.mjs`: base at y 0, centred on
  its own base, size against the manifest, length along +Z for the elongated
  props, PBR materials, transparent lens, emissive LED, no animations, cameras or
  extensions, and each file under 1 MB.


## The settled rules (final)

These supersede every provisional number earlier in this document. The spec is
the authority; where the code disagreed, the code changed. Marked **[V]** where
the spec says it is verified from the original, and **[J]** where it is our
judgement.

- **Health** **[V]**: 2 in round one, 3 in round two, 4 in round three, equal for
  both seats. No faded charges: every charge heals, and healing clamps at the
  round maximum. A cigarette at full health is spent and heals nothing.
- **Hand** **[V]**: four items, not eight. A seat already holding four is dealt
  nothing that load.
- **Items per load** **[V]**: none in round one, two in round two, four in round
  three, drawn uniformly from the round's pool, duplicates allowed.
- **The pool** **[V]**: cigarettes, magnifying glass, beer, handsaw, handcuffs,
  burner phone, inverter, adrenaline. Expired medicine and the remote are
  dropped entirely, and the jammer is gone - handcuffs is the item that skips the
  other seat's next turn.
- **Handcuffs** **[V]** for the effect, **[J]** for the multiplayer balance:
  it cannot be used on two of the seat's own turns in a row, and the skip dies
  when the tube is reloaded.
- **Burner phone** **[V]**: it needs two shells left after the current one, and
  it is spent even when the call is wasted. The tube counts the chambered shell,
  so the shortest load the phone can be used on is three; a load of two is
  refused. The floor is covered by a test in tools/duel-model.test.mjs.
  **[J]** The call describes the tube, not the turn: it is kept while shells
  leave the tube, moves one position closer with each, and becomes the seat's
  view of the chambered shell when it arrives. A new load clears it.
- **Turns** **[V]**: a server coin toss picks the first holder, then it alternates
  every load. Shooting yourself with a blank keeps the turn; with a live it costs
  health and ends it; shooting the opponent ends it either way. The turn ends
  when the load runs out, including a beer on the last shell.
- **No turn timer** **[V]**. A disconnected seat is held for sixty seconds and
  comes back to its own turn; a timeout forfeits; both gone is no winner.
- **The match** **[V]**: best of three rounds, round wins decide.
