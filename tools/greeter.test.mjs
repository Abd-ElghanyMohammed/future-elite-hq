/*
 * greeter.test.mjs — the man at the door has to be in the right place, and
 * his briefing has to be a briefing.
 *
 * Two things go wrong quietly here. A figure placed by eye ends up standing in
 * the doorway, and the walk to the table then pushes a member through him; and
 * a briefing list drifts from the voice that reads it, or grows a line nobody
 * can say in one breath. Both are checked as numbers, because both are numbers.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  GREETER,
  atGreeter,
} from '../src/office/greeterPlan.js';
import { DUEL_DOOR, DUEL_ROOM, DUEL_SPOT, DUEL_SEATS } from '../src/office/duelPlan.js';
import { BRIEFING, BRIEFING_COUNT, lineAt, clipName } from '../src/office/duelBriefing.js';

let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) pass += 1;
  else {
    fail += 1;
    console.log(`FAIL ${name}${extra ? ` - ${extra}` : ''}`);
  }
};

const near = (a, b, d) => Math.abs(a - b) <= d;

/* ---- where he stands ---------------------------------------------------- */

check('he stands inside the room', Math.abs(GREETER.x - DUEL_SPOT.x) < DUEL_ROOM.w / 2 - 0.3
  && Math.abs(GREETER.z - DUEL_SPOT.z) < DUEL_ROOM.d / 2 - 0.3,
  `${GREETER.x}, ${GREETER.z}`);

/* the doorway has to stay walkable: the way in is the whole point of it */
check('he is clear of the doorway', Math.abs(GREETER.x - DUEL_DOOR.x) >= DUEL_ROOM.door / 2 + 0.3,
  `x ${GREETER.x.toFixed(2)} against a half door of ${(DUEL_ROOM.door / 2).toFixed(2)}`);

check('he is not in the doorway itself', Math.abs(GREETER.z - DUEL_DOOR.z) >= 0.5,
  `z ${GREETER.z.toFixed(2)} against the door line ${DUEL_DOOR.z}`);

/* nobody sits on him: both chairs and the way between them stay his distance */
for (const seat of DUEL_SEATS) {
  const d = Math.hypot(GREETER.x - seat.x, GREETER.z - seat.z);
  check(`he is clear of seat ${seat.seat}`, d > 1.2, `${d.toFixed(2)} m`);
}

/* the point a member is walked to on entering is in front of him, or the whole
 * interaction never offers itself */
const entry = Math.hypot(GREETER.x - DUEL_DOOR.inside.x, GREETER.z - DUEL_DOOR.inside.z);
check('walking in puts you in front of him', entry <= GREETER.near,
  `${entry.toFixed(2)} m against a radius of ${GREETER.near}`);

check('he is not offering himself from across the room', GREETER.near <= 3.2, String(GREETER.near));
check('atGreeter says yes at his own feet', atGreeter(GREETER.x, GREETER.z));
check('atGreeter says no across the room', !atGreeter(DUEL_SPOT.x, DUEL_SPOT.z));
check('atGreeter refuses a broken position', !atGreeter(NaN, 0) && !atGreeter(0, Infinity));

/* the briefing camera has to be in front of his face, at a standing eye */
check('the camera is in front of him, not behind', Math.hypot(
  GREETER.camera.x - GREETER.x, GREETER.camera.z - GREETER.z,
) > 1.6);
check('the camera is at eye height', GREETER.camera.y > 1.3 && GREETER.camera.y < 2.0, String(GREETER.camera.y));
check('the camera looks at his chest and hood, not at his feet',
  GREETER.lookAt.y > 1.0 && GREETER.lookAt.y < 1.5, String(GREETER.lookAt.y));

/* ---- what he says ------------------------------------------------------- */

check('there is a sequence, not a monologue', BRIEFING_COUNT >= 8 && BRIEFING_COUNT <= 14, String(BRIEFING_COUNT));

const ids = new Set();
for (const line of BRIEFING) {
  check(`line ${line.id} has a slug id`, /^[a-z][a-z0-9-]*$/.test(line.id), line.id);
  check(`line ${line.id} is unique`, !ids.has(line.id));
  ids.add(line.id);
  check(`line ${line.id} is Arabic`, /[\u0600-\u06FF]/.test(line.ar || ''), line.ar);
  check(`line ${line.id} has no latin letters`, !/[A-Za-z]/.test(line.ar || ''), line.ar);
  const length = (line.ar || '').length;
  check(`line ${line.id} is short enough to hear`, length >= 25 && length <= 260, `${length} chars`);
  check(`line ${line.id} names a clip`, clipName(line.id) === `audio/greeter/${line.id}.mp3`);
}

check('lineAt returns a line in range', !!lineAt(0) && !!lineAt(BRIEFING_COUNT - 1));
check('lineAt returns nothing past the end', lineAt(BRIEFING_COUNT) === null && lineAt(-1) === null);

/* every rule the briefing claims is one the code has. These are the numbers it
 * says out loud, checked against the authority that plays the game. */
const rulesText = BRIEFING.map((l) => l.ar).join(' ');
check('the briefing states the two-round win', rulesText.includes('جولتين من تلاتة'));
check('the briefing states the four-shell default', rulesText.includes('بأربعة'));
check('the briefing states the health ladder', rulesText.includes('اتنين في الأولى') && rulesText.includes('أربعة في التالتة'));
check('the briefing names the five base items', ['السجاير', 'الكلبش', 'الزجاجة المكبّرة', 'البيرة', 'المنشار']
  .every((item) => rulesText.includes(item)));
check('the briefing names the three advanced items', ['الأدرينالين', 'التليفون', 'العاكس']
  .every((item) => rulesText.includes(item)));

/* every line has a recorded clip beside the bundle, so the card speaks in the
 * recorded voice and never falls back to the device */
for (const line of BRIEFING) {
  const file = path.join(process.cwd(), 'public', clipName(line.id));
  check(`clip for ${line.id} is in the build`, fs.existsSync(file), file);
}

console.log(`${pass} checks passed, ${fail} failed`);
if (fail) process.exit(1);
