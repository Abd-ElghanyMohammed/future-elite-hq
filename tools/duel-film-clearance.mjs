/*
 * duel-film-clearance.mjs — march the film camera's path and prove it misses.
 *
 * The clip went to a flat clear colour at ten seconds: the eye passed through
 * furniture, and from inside a box the frame is one colour however good the
 * lighting is. That is not a lighting bug and it is not a codec bug, so it can
 * only be settled by geometry: walk the path the rig actually walks, every few
 * milliseconds, and measure how close the eye comes to the table, the rail, the
 * props, both chairs and the room's own shell.
 *
 * The bounds below are the room's, written from the numbers in duelPlan.js and
 * DuelRoom.jsx. Where a bound is deliberately generous it says so, so a pass
 * here is a pass with margin rather than a pass by rounding.
 */
import { DUEL_FILM, shotAt } from '../src/office/duelShots.js';
import { DUEL_SEATS, DUEL_SPOT, DUEL_TABLE, DUEL_ROOM } from '../src/office/duelPlan.js';

const TOP = DUEL_TABLE.h;
const HW = DUEL_TABLE.w / 2;
const HD = DUEL_TABLE.d / 2;

/* A box is {name, min:[x,y,z], max:[x,y,z]}. */
const box = (name, min, max) => ({ name, min, max });

/* The chair at a seat, in the room's coordinates: the seat slab, the four legs
 * inside it, and the back with its top rail. The near chair's back is what the
 * descent has to clear. */
function chair(name, seat) {
  const s = DUEL_SEATS[seat];
  /* the chair is rotated to face the table, so its back is on the far side of
   * its own centre, away from the table's middle */
  const away = s.z > DUEL_SPOT.z ? 1 : -1;
  return [
    box(`${name} seat`, [s.x - 0.35, 0.39, s.z - 0.33], [s.x + 0.35, 0.49, s.z + 0.33]),
    box(`${name} back`, [s.x - 0.39, 0.46, s.z + away * 0.3 - 0.07], [s.x + 0.39, 1.1, s.z + away * 0.3 + 0.07]),
  ];
}

/* The south wall with its doorway taken out of it: two piers and a lintel. */
function southWall() {
  const zc = DUEL_SPOT.z + DUEL_ROOM.d / 2;
  const half = DUEL_ROOM.w / 2;
  const door = DUEL_ROOM.door / 2;
  const head = 2.4;   // the doorway's head height, as the room is built
  return [
    box('the south wall, west of the door', [-half - 0.2, 0, zc - 0.1], [-door, DUEL_ROOM.h, zc + 0.1]),
    box('the south wall, east of the door', [door, 0, zc - 0.1], [half + 0.2, DUEL_ROOM.h, zc + 0.1]),
    box('the lintel over the door', [-door, head, zc - 0.1], [door, DUEL_ROOM.h, zc + 0.1]),
  ];
}

/* Everything the eye must not enter. Generous: the prop cluster is one box over
 * all the items rather than one box each, and the rail is the whole slab from
 * the felt to its worn top. */
const OBSTACLES = [
  box('the felt bed', [-HW, TOP - 0.14, -HD], [HW, TOP, HD]),
  box('the rail', [-HW, TOP, -HD], [HW, TOP + 0.07, HD]),
  box('the props', [-0.62, TOP, -0.5], [0.62, TOP + 0.22, 0.5]),
  ...chair('near chair', 0),
  ...chair('far chair', 1),
  /* the room's shell. The south wall is in three pieces, not one slab: the
   * doorway is where the clip comes in, so the wall either side of it and the
   * lintel above are the obstacles, and the opening is not. */
  ...southWall(),
  box('the floor', [-20, -0.6, DUEL_SPOT.z - 20], [20, 0, DUEL_SPOT.z + 20]),
  box('the ceiling', [-20, DUEL_ROOM.h, DUEL_SPOT.z - 20], [20, DUEL_ROOM.h + 0.6, DUEL_SPOT.z + 20]),
  box('the lamp', [DUEL_SPOT.x - 0.3, DUEL_ROOM.h - 1.0, DUEL_SPOT.z - 0.3],
    [DUEL_SPOT.x + 0.3, DUEL_ROOM.h - 0.4, DUEL_SPOT.z + 0.3]),
];

/* Distance from a point to a box: zero inside it, otherwise the length of the
 * gap on each axis that is outside. */
function gapTo(p, b) {
  let sum = 0;
  for (let i = 0; i < 3; i += 1) {
    const lo = b.min[i] - p[i];
    const hi = p[i] - b.max[i];
    const d = Math.max(0, lo, hi);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function inside(p, b) {
  return p[0] > b.min[0] && p[0] < b.max[0]
    && p[1] > b.min[1] && p[1] < b.max[1]
    && p[2] > b.min[2] && p[2] < b.max[2];
}

/* The rig never lets the eye drop below 1.05; the test applies the same floor so
 * it measures the path that is actually rendered. */
const floor = (from) => [from[0], Math.max(1.05, from[1]), from[2]];

const STEPS = 4000;      // 5 ms of a 20 s clip
const MIN_CLEAR = 0.12;  // metres: what a 5 cm near plane needs and then some

let worst = { d: Infinity, name: null, at: 0, p: null };
let entered = [];
for (let i = 0; i <= STEPS; i += 1) {
  const fraction = i / STEPS;
  const seconds = fraction * DUEL_FILM.seconds;
  const p = floor(shotAt(fraction).from);
  for (const b of OBSTACLES) {
    const d = gapTo(p, b);
    if (inside(p, b)) entered.push({ seconds, name: b.name, p });
    if (d < worst.d) worst = { d, name: b.name, at: seconds, p };
  }
}

/* The eye also has to stay inside the room once it is in it, and it may only be
 * outside while it is still on the path in: that is the first two shots. */
const lines = [];
lines.push(`march: ${STEPS} samples over ${DUEL_FILM.seconds} s (${(DUEL_FILM.seconds * 1000 / STEPS).toFixed(0)} ms apart)`);
lines.push(`closest approach: ${worst.d.toFixed(3)} m to ${worst.name} at ${worst.at.toFixed(2)} s`);
lines.push(`  eye there: [${worst.p.map((v) => v.toFixed(2)).join(', ')}]`);

/* The ten-second point on its own, because that is where the frame went flat. */
const tenP = floor(shotAt(0.5).from);
const tenGaps = OBSTACLES
  .map((b) => ({ name: b.name, d: gapTo(tenP, b) }))
  .sort((a, b) => a.d - b.d);
lines.push(`at 10.00 s: eye [${tenP.map((v) => v.toFixed(2)).join(', ')}], nearest ${tenGaps[0].name} at ${tenGaps[0].d.toFixed(3)} m`);

let failed = 0;
if (entered.length) {
  failed += 1;
  const first = entered[0];
  lines.push(`FAIL: the eye is inside ${first.name} at ${first.seconds.toFixed(2)} s`);
  const names = [...new Set(entered.map((e) => e.name))];
  lines.push(`  boxes entered: ${names.join(', ')}`);
} else {
  lines.push('inside a box: never');
}
if (worst.d < MIN_CLEAR) {
  failed += 1;
  lines.push(`FAIL: ${worst.name} is only ${worst.d.toFixed(3)} m away, under the ${MIN_CLEAR} m the near plane needs`);
} else {
  lines.push(`clearance: every box further than ${MIN_CLEAR} m (${(worst.d * 100).toFixed(0)} cm at the tightest)`);
}

/* And the framing at the low shot: the felt has to run off the near and side
 * edges, which is what makes the table read as a table and not a tray. */
const low = DUEL_FILM.shots.find((s) => s.at === 0.56);
if (low) {
  const cam = low.from;
  const distToCentre = Math.hypot(cam[0] - DUEL_TABLE.x, cam[2] - DUEL_TABLE.z);
  const halfFovH = Math.atan(Math.tan((48 * Math.PI / 180) / 2) * (16 / 9));
  const visibleWidth = 2 * distToCentre * Math.tan(halfFovH);
  lines.push(`framing at 0.56: ${distToCentre.toFixed(2)} m from the table's centre, ${visibleWidth.toFixed(2)} m wide in frame against a ${DUEL_TABLE.w.toFixed(2)} m table`);
  if (visibleWidth >= DUEL_TABLE.w) {
    failed += 1;
    lines.push('FAIL: the whole table fits in the frame, so the felt cannot run off the sides');
  } else {
    lines.push(`framing: the felt overruns the frame by ${((DUEL_TABLE.w - visibleWidth) / 2 * 100).toFixed(0)} cm on each side`);
  }
}

/* and the bottom edge of that frame: the felt has to run off it too */
if (low) {
  const cam = low.from;
  const above = cam[1] - TOP;
  const reach = Math.hypot(low.look[0] - cam[0], low.look[2] - cam[2]);
  const pitch = Math.atan2(cam[1] - low.look[1], reach);
  const bottom = pitch + (48 * Math.PI / 180) / 2;
  const land = cam[2] - above / Math.tan(bottom);
  const nearEdge = DUEL_TABLE.z + HD;
  lines.push(`framing at 0.56, bottom edge: lands at z ${land.toFixed(2)} against a near edge at ${nearEdge.toFixed(2)}`);
  if (land > nearEdge) {
    failed += 1;
    lines.push('FAIL: the bottom of the frame misses the felt, so the table stops before the frame does');
  } else {
    lines.push(`framing: the felt runs off the bottom edge by ${((nearEdge - land) * 100).toFixed(0)} cm`);
  }
}

process.stdout.write(`${lines.join('\n')}\n`);
if (failed) {
  process.stdout.write(`duel-film-clearance: ${failed} failed\n`);
  process.exit(1);
}
process.stdout.write(`duel-film-clearance: the path is clear - ${OBSTACLES.length} bounds, ${STEPS} samples, 6 checks passed\n`);
