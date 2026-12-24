/*
 * duel-placement.test.mjs — the props now have real footprints, so check them.
 *
 * While the props were boxes built in code, two of them could be nudged a
 * centimetre apart and nobody could tell. They are real geometry at real sizes
 * now, and a slot where the old primitive was fudged - a can inside the gun, two
 * items sharing a corner of the felt - shows up the moment the room is filmed.
 * So this lays every prop out at its spot, with the size the GLB actually has,
 * and checks three things: it fits on the felt, it does not touch the gun, and
 * it does not touch any other prop.
 *
 * Overlap is the separating-axis test for two rotated rectangles: if either
 * rectangle's own axes separate them, they are apart.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PROP_SPOTS, FELT, MODEL_OF } from '../src/office/duelSpots.js';

const root = process.cwd();
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/models/duel/manifest.json'), 'utf8'));
const sizeOf = {};
for (const m of manifest) sizeOf[m.id] = m.size;

/* the table's ids are not the file names in two places */


let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) pass += 1;
  else {
    fail += 1;
    console.log(`FAIL ${name}${extra ? ` - ${extra}` : ''}`);
  }
};

/* A prop as a rectangle: centre, its two axes, and the half-length along each. */
function footprint(id, spot) {
  const size = sizeOf[MODEL_OF[id] || id];
  if (!size) return null;
  const c = Math.cos(spot.ry || 0);
  const s = Math.sin(spot.ry || 0);
  return {
    id,
    x: spot.x,
    z: spot.z,
    /* the prop's own axes in table space */
    ax: [c, -s],
    az: [s, c],
    hx: size[0] / 2,
    hz: size[2] / 2,
  };
}

const radius = (f, axis) => Math.abs(f.ax[0] * axis[0] + f.ax[1] * axis[1]) * f.hx
  + Math.abs(f.az[0] * axis[0] + f.az[1] * axis[1]) * f.hz;

function apart(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  for (const axis of [a.ax, a.az, b.ax, b.az]) {
    const gap = Math.abs(dx * axis[0] + dz * axis[1]);
    if (gap > radius(a, axis) + radius(b, axis)) return true;
  }
  return false;
}

const ids = Object.keys(PROP_SPOTS).filter((id) => MODEL_OF[id] !== null);
const shapes = ids.map((id) => footprint(id, PROP_SPOTS[id])).filter(Boolean);
check('every spot has a model to place', shapes.length === ids.length,
  ids.filter((id) => !shapes.some((f) => f.id === id)).join(', '));

/* on the felt, with a little air from the rail */
for (const f of shapes) {
  if (PROP_SPOTS[f.id] && PROP_SPOTS[f.id].railY) continue;
  const overX = Math.abs(f.x) + radius(f, [1, 0]);
  const overZ = Math.abs(f.z) + radius(f, [0, 1]);
  check(`${f.id}: on the felt across the table`, overX <= FELT.halfX - 0.005,
    `reaches ${overX.toFixed(3)} of ${FELT.halfX}`);
  check(`${f.id}: on the felt toward the seats`, overZ <= FELT.halfZ - 0.005,
    `reaches ${overZ.toFixed(3)} of ${FELT.halfZ}`);
}

/* nothing on the gun */
const gun = shapes.find((f) => f.id === 'shotgun');
for (const f of shapes) {
  if (f.id === 'shotgun') continue;
  check(`${f.id}: clear of the gun`, apart(f, gun));
}

/* and nothing on anything else */
for (let i = 0; i < shapes.length; i += 1) {
  for (let j = i + 1; j < shapes.length; j += 1) {
    check(`${shapes[i].id} and ${shapes[j].id}: not overlapping`, apart(shapes[i], shapes[j]));
  }
}

/* a picture of the layout for the report: x across, z down the page */
const rows = [];
for (const f of shapes) {
  rows.push(`  ${f.id.padEnd(11)} at (${f.x.toFixed(2)}, ${f.z.toFixed(2)}) yaw ${(PROP_SPOTS[f.id].ry || 0).toFixed(2)} footprint ${(radius(f, [1, 0]) * 2).toFixed(3)} x ${(radius(f, [0, 1]) * 2).toFixed(3)}`);
}
console.log(`felt ${(FELT.halfX * 2).toFixed(2)} x ${(FELT.halfZ * 2).toFixed(2)} m, ${shapes.length} props`);
console.log(rows.join('\n'));

if (fail) {
  console.log(`duel-placement: ${pass} passed, ${fail} failed`);
  process.exit(1);
}
console.log(`duel-placement: ${pass} checks passed`);
