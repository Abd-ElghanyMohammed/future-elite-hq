/*
 * duel-seating.mjs — where every prop actually ends up, in world coordinates.
 *
 * The placement suite checks that the spots do not overlap on the felt. It
 * passed while the table was empty, because a prop nobody can see still has a
 * spot. This suite answers the other question: after the model is rolled, the
 * spot is applied and the prop is lifted onto the felt, where is it?
 *
 * It reads each GLB's own POSITION bounds - the accessor min/max every glTF
 * carries - applies the same roll the scene applies, lifts it by the same rule,
 * and asserts two things for every prop: its lowest point is the felt's top, and
 * its footprint is inside the felt. It prints the numbers for the gun and the
 * cuffs, because a bounding box nobody printed is a bounding box nobody checked.
 *
 *   node tools/duel-seating.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const DIR = 'public/models/duel';
const FELT_TOP = 0.75;            // DuelTableProps mounts the props at this height



const { PROP_SPOTS: spots, FELT, MODEL_OF, LAY_ON_SIDE } = await import('../src/office/duelSpots.js');

let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL', name, extra); }
};

function bounds(file) {
  const buf = fs.readFileSync(path.join(DIR, file));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      const acc = gltf.accessors[prim.attributes.POSITION];
      if (!acc || !acc.min || !acc.max) continue;
      for (let i = 0; i < 3; i += 1) {
        min[i] = Math.min(min[i], acc.min[i]);
        max[i] = Math.max(max[i], acc.max[i]);
      }
    }
  }
  return { min, max };
}

/* A quarter turn about one axis, applied to the model's own bounds. */
function roll({ min, max }, axis) {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  if (axis === 'z') return { min: [-y1, x0, z0], max: [-y0, x1, z1] };
  if (axis === 'x') return { min: [x0, -z1, y0], max: [x1, -z0, y1] };
  return { min, max };
}


const reported = {};
const round = (v) => Math.round(v * 1000) / 1000;

for (const [kind, spot] of Object.entries(spots)) {
  /* a prop with no model is built in code and has no GLB to measure */
  if (MODEL_OF[kind] === null) continue;
  const file = `${MODEL_OF[kind] || kind}.glb`;
  if (!fs.existsSync(path.join(DIR, file))) {
    check(`${kind}: a model exists`, false, file);
    continue;
  }
  const lay = LAY_ON_SIDE[kind];
  const box = lay ? roll(bounds(file), lay.axis) : bounds(file);
  const lift = -box.min[1];
  const world = {
    min: [spot.x + box.min[0], FELT_TOP + box.min[1] + lift, spot.z + box.min[2]],
    max: [spot.x + box.max[0], FELT_TOP + box.max[1] + lift, spot.z + box.max[2]],
  };
  const y = [round(world.min[1]), round(world.max[1])];
  check(`${kind}: rests on the felt`, Math.abs(world.min[1] - FELT_TOP) < 0.001, `min y ${y[0]}`);
  check(`${kind}: sits above the felt, not through it`, world.max[1] > FELT_TOP, `max y ${y[1]}`);
  /* the counter and the case stand on the rail, not on the felt */
  if (spot.railY) continue;
  check(
    `${kind}: its footprint is inside the felt`,
    world.min[0] > -FELT.halfX && world.max[0] < FELT.halfX
      && world.min[2] > -FELT.halfZ && world.max[2] < FELT.halfZ,
    `x ${round(world.min[0])}..${round(world.max[0])} z ${round(world.min[2])}..${round(world.max[2])}`,
  );
  reported[kind] = {
    x: [round(world.min[0]), round(world.max[0])],
    y,
    z: [round(world.min[2]), round(world.max[2])],
    tall: round(world.max[1] - world.min[1]),
  };
}

for (const kind of ['shotgun', 'cuffs']) {
  const r = reported[kind];
  if (r) {
    console.log(
      `${kind.padEnd(8)} world x ${r.x[0]}..${r.x[1]}  y ${r.y[0]}..${r.y[1]}  z ${r.z[0]}..${r.z[1]}  (${r.tall} m tall)`,
    );
  }
}
console.log(`felt top y = ${FELT_TOP}, felt x +/-${FELT.halfX}, z +/-${FELT.halfZ}`);

/* The gun on its side is 5 cm tall, not 10; the cuffs flat are 3 cm, not 9. If a
 * roll is ever dropped, these fail before anybody has to look at a screenshot. */
check('the gun lies on its side', reported.shotgun && reported.shotgun.tall < 0.08,
  reported.shotgun && reported.shotgun.tall);
check('the cuffs lie flat', reported.cuffs && reported.cuffs.tall < 0.05,
  reported.cuffs && reported.cuffs.tall);

if (fail) {
  console.log(`duel-seating: ${pass} passed, ${fail} failed`);
  process.exit(1);
}
console.log(`duel-seating: ${pass} checks passed`);
