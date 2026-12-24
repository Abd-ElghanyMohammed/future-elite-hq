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
import {
  BRIEFING, BRIEFING_COUNT, SPOKEN_COUNT, lineAt, clipName, clipOf, textOf, variantOf,
  isChoice, isCheck, isAsk, fill, greetingFor,
} from '../src/office/duelBriefing.js';
import { explainAgain, CHECK_QUESTION } from '../src/office/duelExplainer.js';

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

check('he stands outside, on the visitor side of the door', GREETER.z > DUEL_DOOR.z,
  `z ${GREETER.z} against the door line ${DUEL_DOOR.z}`);
check('he stands beside the door, not out in the yard', Math.hypot(GREETER.x - DUEL_DOOR.x, GREETER.z - DUEL_DOOR.z) < 3,
  `${Math.hypot(GREETER.x - DUEL_DOOR.x, GREETER.z - DUEL_DOOR.z).toFixed(2)} m from the door`);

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
/* somebody standing in the doorway on their way in is in front of him */
const atDoor = Math.hypot(GREETER.x - DUEL_DOOR.x, GREETER.z - DUEL_DOOR.z);
check('standing at the door puts you in front of him', atDoor <= GREETER.near,
  `${atDoor.toFixed(2)} m against a radius of ${GREETER.near}`);

check('he is not offering himself from across the room', GREETER.near <= 3.2, String(GREETER.near));
check('atGreeter says yes at his own feet', atGreeter(GREETER.x, GREETER.z));
check('atGreeter says yes to somebody inside the room', atGreeter(DUEL_SPOT.x, DUEL_SPOT.z));
check('atGreeter says no out in the office', !atGreeter(DUEL_SPOT.x, DUEL_SPOT.z + 12));
check('atGreeter refuses a broken position', !atGreeter(NaN, 0) && !atGreeter(0, Infinity));

/* the briefing camera has to be in front of his face, at a standing eye */
check('the camera is in front of him, not behind', Math.hypot(
  GREETER.camera.x - GREETER.x, GREETER.camera.z - GREETER.z,
) > 1.6);
check('the camera is at eye height', GREETER.camera.y > 1.3 && GREETER.camera.y < 2.0, String(GREETER.camera.y));
check('the camera looks at his chest and hood, not at his feet',
  GREETER.lookAt.y > 1.0 && GREETER.lookAt.y < 1.5, String(GREETER.lookAt.y));

/* ---- what he says ------------------------------------------------------- */

check('there is a sequence, not a monologue', BRIEFING_COUNT >= 8 && BRIEFING_COUNT <= 18, String(BRIEFING_COUNT));

const ids = new Set();
for (const line of BRIEFING) {
  check(`step ${line.id} has a slug id`, /^[a-z][a-z0-9-]*$/.test(line.id), line.id);
  check(`step ${line.id} is unique`, !ids.has(line.id));
  ids.add(line.id);
  if (isAsk(line)) continue;                  // a question is not a spoken line
  check(`line ${line.id} is Arabic`, /[\u0600-\u06FF]/.test(line.ar || ''), line.ar);
  check(`line ${line.id} has no latin letters`, !/[A-Za-z]/.test((line.ar || '').replace(/\{name\}/g, '')), line.ar);
  const length = (line.ar || '').length;
  check(`line ${line.id} is short enough to hear`, length >= 25 && length <= 260, `${length} chars`);
}

check('lineAt returns a line in range', !!lineAt(0) && !!lineAt(BRIEFING_COUNT - 1));
check('lineAt returns nothing past the end', lineAt(BRIEFING_COUNT) === null && lineAt(-1) === null);

/* every rule the briefing claims is one the code has. These are the numbers it
 * says out loud, checked against the authority that plays the game. */
const rulesText = BRIEFING.map((l) => l.ar || '').join(' ');
check('the briefing states the two-round win', rulesText.includes('جولتين من تلاتة'));
check('the briefing states the four-shell default', rulesText.includes('بأربعة'));
check('the briefing states the health ladder', rulesText.includes('اتنين في الأولى') && rulesText.includes('أربعة في التانية') && rulesText.includes('أربعة في التالتة'));
check('the briefing explains the faded charges as two extra in the third round', rulesText.includes('باهتين زيادة'));
check('the jammer is called الجامر, never التشويش', !rulesText.includes('التشويش'));
check('the briefing does not mention the handcuffs', !rulesText.includes('الكلبش'));
check('the briefing names the four base items', ['سجائر كليوباترا', 'الزجاجة المكبّرة', 'البيرة', 'المنشار']
  .every((item) => rulesText.includes(item)));
check('the items line names the brand the recording says', rulesText.includes('سجائر كليوباترا'));
check('the briefing names the four advanced items', ['الأدرينالين', 'التليفون', 'العاكس', 'الجامر']
  .every((item) => rulesText.includes(item)));

/* the room has to draw him at all: a merge once took the render out of
 * DuelRoom and left a briefing with nobody in it */
const roomSource = fs.readFileSync(path.join(process.cwd(), 'src/components/office/DuelRoom.jsx'), 'utf8');
check('the room renders the greeter', /<Greeter\b/.test(roomSource), 'no <Greeter> in DuelRoom.jsx');
check('the room hands him the click', /<Greeter[^>]*onOpen=\{onGreet\}/.test(roomSource), 'Greeter without onOpen');

/* he stands inside the house's frontage, not out in the yard beside it */
check('he stands within the shack frontage', Math.abs(GREETER.x - DUEL_DOOR.x) < 2.9,
  `x offset ${Math.abs(GREETER.x - DUEL_DOOR.x)}`);
check('he stands on the porch, not against the boards', GREETER.z - DUEL_DOOR.z > 0.4 && GREETER.z - DUEL_DOOR.z < 1.4,
  `${(GREETER.z - DUEL_DOOR.z).toFixed(2)} m in front of the door line`);

/* ---- the flow at the door ---------------------------------------------- */

const opening = BRIEFING.find((l) => l.id === 'opening');
const consent = BRIEFING.find((l) => l.id === 'consent');
const close = BRIEFING.find((l) => l.id === 'close');

check('he greets them first', BRIEFING[0] && BRIEFING[0].id === 'opening', BRIEFING[0] && BRIEFING[0].id);
check('the recorded greeting carries no name', opening && !opening.m.includes('{name}') && !opening.f.includes('{name}'));
check('the name is a greeting of its own', greetingFor('نور') === 'أهلاً نور.', greetingFor('نور'));
check('a record with no name has no greeting', greetingFor('') === '' && greetingFor(null) === '');
check('the greeting does not invite them to sit',
  opening && !opening.m.includes('اقعد') && !opening.f.includes('اقعدي'), opening && opening.m);
check('the fork is the second step', BRIEFING[1] && isChoice(BRIEFING[1]), BRIEFING[1] && BRIEFING[1].id);
check('the fork says nothing', BRIEFING[1] && !BRIEFING[1].ar && !BRIEFING[1].m && !BRIEFING[1].f);
check('continue is followed by the consent line', BRIEFING[2] && BRIEFING[2].id === 'consent', BRIEFING[2] && BRIEFING[2].id);
check('the consent line is gendered', consent && consent.m && consent.f && consent.m !== consent.f);
check('the rules come after it, one wording each',
  BRIEFING.slice(3).filter((l) => l.kind === 'say' && l.id !== 'close').every((l) => !l.m),
  String(BRIEFING.length));
check('the close is last', BRIEFING[BRIEFING_COUNT - 1].id === 'close');
check('the counter counts only what he says', SPOKEN_COUNT === BRIEFING.filter((l) => !isAsk(l)).length,
  `${SPOKEN_COUNT} of ${BRIEFING_COUNT}`);

/* ---- the checkpoints ---------------------------------------------------- */

const checks = BRIEFING.filter(isCheck);
check('there is a question after each group', checks.length === 3, String(checks.length));
check('the first question comes after the load', BRIEFING.findIndex((l) => l.id === 'check-load') > BRIEFING.findIndex((l) => l.id === 'load'));
check('the second comes after the health rule', BRIEFING.findIndex((l) => l.id === 'check-turn') > BRIEFING.findIndex((l) => l.id === 'health'));
check('the third comes after the item rules', BRIEFING.findIndex((l) => l.id === 'check-items') > BRIEFING.findIndex((l) => l.id === 'reload'));
check('a question knows what it is about', checks.every((l) => Array.isArray(l.about) && l.about.length > 0));
check('a question is not spoken', checks.every((l) => !l.ar && !l.m));
check('the card has a question to ask', typeof CHECK_QUESTION === 'string' && CHECK_QUESTION.length > 10);

/* explaining again: different words each time, never the same twice in a row */
const first = explainAgain({ rule: ['load'], history: [] });
const second = explainAgain({ rule: ['load'], history: [first.id] });
check('the first explanation is about the rule', typeof first.ar === 'string' && first.ar.length > 20, first.ar);
check('the second explanation is not the first', second.ar !== first.ar, second.ar);
check('the second explanation has its own id', second.id !== first.id);
const third = explainAgain({ rule: ['load'], history: [first.id, second.id] });
check('a third time still answers', typeof third.ar === 'string' && third.ar.length > 10);

/* a typed question is answered about what it asks, not about where it was asked */
const asked = explainAgain({ rule: ['load'], question: 'يعني إيه سجائر؟', history: [] });
check('a question about items is answered about items', asked.id.startsWith('items'), asked.id);
check('the answer names the question before answering', asked.ar.includes('سؤالك'), asked.ar);
const askedHealth = explainAgain({ rule: ['items'], question: 'الصحة بتزيد إزاي؟', history: [] });
check('a question about health is answered about health', askedHealth.id.startsWith('health'), askedHealth.id);
const askedNothing = explainAgain({ rule: ['turn'], question: 'كلام مش مفهوم', history: [] });
check('a question that matches nothing answers the current rule', askedNothing.id.startsWith('turn'), askedNothing.id);

/* the name goes into the line, and a record with no name still reads */
check('a girl gets the feminine opening', textOf(opening, 'girl', 'نور').startsWith('بصي في عيني'), textOf(opening, 'girl', 'نور'));
check('a boy gets the masculine opening', textOf(opening, 'boy', 'عمر').startsWith('بص في عيني'), textOf(opening, 'boy', 'عمر'));
check('the opening is the same words whatever the name', textOf(opening, 'boy', '') === textOf(opening, 'boy', 'عمر'));
check('an unknown gender takes the masculine wording', textOf(opening, null, 'نور') === textOf(opening, 'boy', 'نور'));
check('fill leaves a line with no placeholder alone', fill('اللعبة اتنين بس', 'نور') === 'اللعبة اتنين بس');

/* the clips the player hears differently, and the nine that are one */
check('a boy is sent the masculine opening', clipOf(opening, 'boy') === 'audio/greeter/opening-m.mp3', clipOf(opening, 'boy'));
check('a girl is sent the feminine opening', clipOf(opening, 'girl') === 'audio/greeter/opening-f.mp3', clipOf(opening, 'girl'));
check('an unknown gender is sent the masculine opening', clipOf(opening, null) === 'audio/greeter/opening-m.mp3');
check('the consent line has its own pair', clipOf(consent, 'boy') === 'audio/greeter/consent-m.mp3'
  && clipOf(consent, 'girl') === 'audio/greeter/consent-f.mp3');
check('the close has its own pair', clipOf(close, 'girl') === 'audio/greeter/close-f.mp3');
check('a rule line is one clip for everybody', clipOf(BRIEFING.find((l) => l.id === 'load'), 'girl') === 'audio/greeter/load.mp3');

/* every spoken line that has no variants has its recording beside the bundle.
 * A line whose words just changed has no clip until it is recorded again; the
 * list below is that debt, and it is checked to be exactly the debt. It is
 * empty: the last four - the coin, the load, the items and the saw - were
 * recorded after their words settled. */
const PENDING = [];
const missing = [];
for (const line of BRIEFING) {
  if (line.m || isAsk(line)) continue;
  const file = path.join(process.cwd(), 'public', clipName(line.id));
  if (!fs.existsSync(file)) missing.push(line.id);
}
check('no line is left without its clip except the ones still waiting to be recorded',
  missing.length === PENDING.length && missing.every((id) => PENDING.includes(id)),
  missing.join(', ') || 'none');

/* The name he was given, and the crown over it: the room's owner asked for both,
 * and a name that only exists in a plan file is a name nobody sees. */
const greeterSource = fs.readFileSync(path.join(process.cwd(), 'src/components/office/Greeter.jsx'), 'utf8');
check('he carries the name he was given, both parts', /عمو جمعة/.test(greeterSource) && /\(بوت\)/.test(greeterSource));
check('the name is pinned above his head, clear of the face', /position=\{\[0, 2\.\d+, 0\]\}/.test(greeterSource));
check('a crown is drawn over the name', /function Crown\(/.test(greeterSource) && /#f0bd4d/.test(greeterSource));
check('the label rides on him rather than on the camera', /<NameLabel \/>/.test(greeterSource));

/* The talking is the voice's, not a loop's: it has to start with a clip and stop
 * with it, or he gestures at silence. */
const voiceSource = fs.readFileSync(path.join(process.cwd(), 'src/lib/greeterVoice.js'), 'utf8');
check('the voice publishes whether it is speaking', /export function onSpeakingChange/.test(voiceSource));
check('a clip turns the talking on', /note\('clip', line, gender\);\n  setSpeaking\(true\);/.test(voiceSource));
check('the end of a clip turns it off', /el\.onended = \(\) => \{[^}]*setSpeaking\(false\);/.test(voiceSource));
check('the device voice counts too', /note\('native', line, gender\);\n  setSpeaking\(true\);/.test(voiceSource));
check('cutting him off stops the talking', /export function stopVoice\(\) \{\n  setSpeaking\(false\);/.test(voiceSource));
check('the figure listens to the voice', /onSpeakingChange\(\(v\) =>/.test(greeterSource));
check('each arm hangs from its own shoulder joint', /ref=\{armL\}/.test(greeterSource) && /ref=\{armR\}/.test(greeterSource));
check('the talking pose is blended in, not switched', /talk\.current \+=/.test(greeterSource));
check('the lantern hangs from the hand that holds it', /<Lantern swing=\{swing\} offset=/.test(greeterSource));

/* The answer store: one matcher, four outcomes, and a figure who never goes
 * silent. The wiring must not carry its own copy of the rules. */
const askSource = fs.readFileSync(path.join(process.cwd(), 'src/lib/greeterAsk.js'), 'utf8');
check('the five outcomes are read off the store\'s kind', ['store_hit', 'miss', 'guard', 'ambiguous', 'step_explain']
  .every((k) => askSource.includes(k)));
check('a guard is not the refusal: it has its own line', /kind === 'guard'\) return 'off_topic'/.test(askSource)
  && !/REFUSED = new Set\(\['guard'/.test(askSource));
check('a dead service still gets a refusal out of him', /kind: 'service_down'/.test(askSource) && /refusalUrl\(\)/.test(askSource));
check('the refusal clip travels with the app', fs.existsSync(path.join(process.cwd(), 'public/audio/greeter/not_in_rules.mp3')));
check('the clip is played, never spoken from text', /speakUrl\(url/.test(askSource) && !/speechSynthesis/.test(askSource));
check('the store is asked, not re-implemented', !/function (route|match|score)/.test(askSource));
check('the client goes through the app\'s one API client', /api\.greeterAsk/.test(askSource));

console.log(`${pass} checks passed, ${fail} failed`);
if (fail) process.exit(1);
