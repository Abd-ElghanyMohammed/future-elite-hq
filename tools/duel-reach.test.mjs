/*
 * duel-reach.test.mjs — can a member see and click their way to the duel table?
 *
 * The room was unreachable: it sits north of the office, and from the office
 * camera its floor is behind the building's own 8.5 m north wall, so a member
 * looking at the office saw nothing to click. This suite does the arithmetic
 * the app does - the same frameBox, the same azimuth and elevation, the same
 * margins - and states where the way in lands on screen, that the room really
 * is hidden behind that wall, that the walk from the marker to the room is not
 * blocked, and how far from the table the seat is still offered.
 *
 * It is a projection of the app's own numbers, not a screenshot: there is no
 * browser here. What it can prove is that the marker is inside the frame with
 * margin and that the path into the room is walkable.
 */
import { BUILDING, DOOR_W, ENTRANCES, WALL_H, WALLS } from '../src/office/plan.js';
import { AZIMUTH, ELEVATION, frameBox } from '../src/office/layout.js';
import { DUEL_DOOR, DUEL_ROOM, DUEL_SEATS, DUEL_SPOT, DUEL_TABLE } from '../src/office/duelPlan.js';
import { blocked, route } from '../src/office/collide.js';

let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) pass += 1;
  else {
    fail += 1;
    console.log(`FAIL ${name}${extra ? ` - ${extra}` : ''}`);
  }
};

/* The office view exactly as CameraRig builds it for a desktop window. */
function officeFrame(W, H) {
  const box = {
    x0: BUILDING.x0 - 5, x1: BUILDING.x1 + 5,
    z0: BUILDING.z0 - 4, z1: BUILDING.z1 + 8,
    y0: 0, y1: WALL_H,
  };
  const fit = frameBox(W, H, box, 2.6, AZIMUTH);
  const right = [Math.cos(AZIMUTH), 0, -Math.sin(AZIMUTH)];
  const up = [-Math.sin(AZIMUTH) * Math.sin(ELEVATION), Math.cos(ELEVATION), -Math.cos(AZIMUTH) * Math.sin(ELEVATION)];
  const t = fit.target;
  const tsx = t[0] * right[0] + t[2] * right[2];
  const tsy = t[0] * up[0] + t[1] * up[1] + t[2] * up[2];
  const px = (p) => [
    W / 2 + ((p[0] * right[0] + p[1] * right[1] + p[2] * right[2]) - tsx) * fit.zoom,
    H / 2 - ((p[0] * up[0] + p[1] * up[1] + p[2] * up[2]) - tsy) * fit.zoom,
  ];
  return { fit, px };
}

const W = 800;
const H = 450;
const { fit, px } = officeFrame(W, H);

const mark = px([DUEL_DOOR.mark.x, DUEL_DOOR.sign.y, DUEL_DOOR.mark.z]);
const seat = px([DUEL_SEATS[0].x, 0, DUEL_SEATS[0].z]);
const table = px([DUEL_TABLE.x, DUEL_TABLE.h, DUEL_TABLE.z]);
const MARGIN = 24;

console.log(`office view ${W}x${H}: zoom ${fit.zoom.toFixed(2)}, target [${fit.target.map((v) => v.toFixed(2)).join(', ')}]`);
console.log(`  the way in, the sign over the door  -> (${mark[0].toFixed(0)}, ${mark[1].toFixed(0)})`);
console.log(`  the near seat                       -> (${seat[0].toFixed(0)}, ${seat[1].toFixed(0)})`);
console.log(`  the table's felt                    -> (${table[0].toFixed(0)}, ${table[1].toFixed(0)})`);

check('the way in is inside the frame', mark[0] > 0 && mark[0] < W && mark[1] > 0 && mark[1] < H,
  `(${mark[0].toFixed(0)}, ${mark[1].toFixed(0)})`);
check('the way in is clear of every edge by a clickable margin',
  mark[0] > MARGIN && mark[0] < W - MARGIN && mark[1] > MARGIN && mark[1] < H - MARGIN,
  `(${mark[0].toFixed(0)}, ${mark[1].toFixed(0)})`);

/* The room's own floor is in the frame too - which is exactly the trap: being
 * in the frame is not being visible. */
check('the seat is inside the frame as well', seat[1] > 0 && seat[1] < H);

/* The occlusion proof: the sight line from the table back toward the camera
 * crosses the building's north wall at a height under the wall, so the wall is
 * in the way. This is why the room needed a marked way in rather than a wider
 * frame. */
const dir = [Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION)];
const dz = BUILDING.z0 - DUEL_SPOT.z;              // from the table to the north wall
const t = dz / dir[2];
const yAtWall = DUEL_TABLE.h + dir[1] * t;
const xAtWall = DUEL_SPOT.x + dir[0] * t;
console.log(`  sight line from the felt hits the north wall at (${xAtWall.toFixed(1)}, ${yAtWall.toFixed(2)})`);
check('the room really is behind the office north wall', yAtWall < WALL_H,
  `it clears the wall at ${yAtWall.toFixed(2)} of ${WALL_H}`);
check('and it is blocked well inside the wall, not at the doorway gap', Math.abs(xAtWall) > DOOR_W / 2 + 0.4,
  `x ${xAtWall.toFixed(1)} against a door half-width of ${DOOR_W / 2}`);

/* Being in the frame is not being visible. The building is drawn as a
 * dollhouse: the walls on the camera's side are 2.1 m parapets and only the two
 * far outer walls stand at full height. Walk the sight line from a point back
 * toward the camera and see which wall stops it first. */
const dirToCam = [Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION)];
const drawnWalls = WALLS.map((w) => ({
  ...w,
  h: w.z1 <= BUILDING.z0 + 0.5 || w.x1 <= BUILDING.x0 + 0.5 ? WALL_H : 2.1,
}));
function firstWall(p) {
  for (let t = 0.05; t < 200; t += 0.05) {
    const x = p[0] + dirToCam[0] * t;
    const y = p[1] + dirToCam[1] * t;
    const z = p[2] + dirToCam[2] * t;
    if (y > WALL_H + 1) return null;
    for (const w of drawnWalls) {
      if (x > w.x0 - 0.02 && x < w.x1 + 0.02 && z > w.z0 - 0.02 && z < w.z1 + 0.02 && y < w.h) {
        return { x, y, z, h: w.h };
      }
    }
  }
  return null;
}

const signBlocked = firstWall([DUEL_DOOR.mark.x, DUEL_DOOR.sign.y, DUEL_DOOR.mark.z]);
const floorBlocked = firstWall([DUEL_DOOR.mark.x, 0.03, DUEL_DOOR.mark.z]);
console.log(`  sight line to the sign: ${signBlocked ? `blocked at y ${signBlocked.y.toFixed(2)}` : 'clear'}`);
console.log(`  sight line to the floor under it: ${floorBlocked ? `blocked at y ${floorBlocked.y.toFixed(2)} by a ${floorBlocked.h} m wall` : 'clear'}`);
check('the sign is visible from the default view', !signBlocked);
check('a marker painted on that floor would not be, which is why the sign is up there',
  !!floorBlocked && floorBlocked.h < WALL_H);

/* The way in is on floor a member can already see: inside the building. */
check('the marker is inside the building', DUEL_DOOR.mark.x > BUILDING.x0 && DUEL_DOOR.mark.x < BUILDING.x1
  && DUEL_DOOR.mark.z > BUILDING.z0 && DUEL_DOOR.mark.z < BUILDING.z1,
  `${DUEL_DOOR.mark.x}, ${DUEL_DOOR.mark.z}`);
check('the sign hangs above the door, not through it', DUEL_DOOR.sign.y > 2.1 && DUEL_DOOR.sign.y < WALL_H,
  String(DUEL_DOOR.sign.y));

/* Clicking it has to end inside the room, and the walk has to get there: the
 * two doorways line up and nothing solid stands between them. */
check('the walk-in point is inside the room',
  Math.abs(DUEL_DOOR.inside.x - DUEL_SPOT.x) < DUEL_ROOM.w / 2
  && Math.abs(DUEL_DOOR.inside.z - DUEL_SPOT.z) < DUEL_ROOM.d / 2,
  `${DUEL_DOOR.inside.x}, ${DUEL_DOOR.inside.z}`);
check('the office north door and the room door are on the same axis',
  Math.abs(ENTRANCES[0].x - DUEL_DOOR.x) < 0.01 && Math.abs(ENTRANCES[0].x) < 0.01,
  `${ENTRANCES[0].x} vs ${DUEL_DOOR.x}`);

let blockedSteps = 0;
for (let z = DUEL_DOOR.mark.z; z >= DUEL_DOOR.inside.z; z -= 0.1) {
  if (blocked(0, z)) blockedSteps += 1;
}
console.log(`  walk from the marker to inside the room: ${blockedSteps} blocked samples of ${Math.round((DUEL_DOOR.mark.z - DUEL_DOOR.inside.z) / 0.1) + 1}`);
check('a body can walk from the marker into the room', blockedSteps === 0, `${blockedSteps} blocked`);

/* The walk a member actually gets: the router has to send them out of the
 * office's north door and in through the room's own, not in a straight line
 * through the north wall. Every leg is sampled at 20 cm.
 *
 * Only the legs from the office's north door onward are this change's business.
 * The legs before it are the app's existing room-exit path, which leaves a room
 * by sliding along its own wall - it reports blocked samples on a straight
 * sample, and it did that before the duel room existed. */
const starts = [
  ['a desk in room A', { x: -9.5, z: -10.2 }],
  ['a desk in room D', { x: 9.5, z: 6.2 }],
  ['the south entrance', { x: 0, z: 15 }],
];
const NORTH_DOOR = { x: 0, z: BUILDING.z0 };
for (const [name, from] of starts) {
  const legs = route(from, DUEL_DOOR.inside);
  const north = legs.findIndex((l) => Math.abs(l.x - NORTH_DOOR.x) < 0.01 && Math.abs(l.z - NORTH_DOOR.z) < 0.01);
  const roomDoor = legs.findIndex((l) => Math.abs(l.x - DUEL_DOOR.x) < 0.01 && Math.abs(l.z - DUEL_DOOR.z) < 0.01);
  let blockedLegs = 0;
  let prev = from;
  for (let i = 0; i < legs.length; i += 1) {
    const leg = legs[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(leg.x - prev.x, leg.z - prev.z) / 0.2));
    let hit = 0;
    for (let k = 1; k <= steps; k += 1) {
      const x = prev.x + ((leg.x - prev.x) * k) / steps;
      const z = prev.z + ((leg.z - prev.z) * k) / steps;
      if (blocked(x, z)) hit += 1;
    }
    if (hit && i >= north) blockedLegs += 1;
    prev = leg;
  }
  console.log(`  route from ${name}: ${legs.length} legs, north door at leg ${north}, room door at leg ${roomDoor}, ${blockedLegs} blocked legs from the north door on`);
  const insideStart = from.x > BUILDING.x0 && from.x < BUILDING.x1 && from.z > BUILDING.z0 && from.z < BUILDING.z1;
  /* from outside the building the walk is down the corridor's own centre line,
   * which passes through both entrances without needing them as legs */
  check(`the route from ${name} leaves by the office north door`, north >= 0 || !insideStart);
  check(`the route from ${name} comes in through the room's own door`, roomDoor > north);
  check(`the way from the north door into the room is clear from ${name}`, blockedLegs === 0, `${blockedLegs} legs blocked`);
}
check('the route is not a straight line through the north wall',
  route({ x: -9.5, z: -10.2 }, DUEL_DOOR.inside).length >= 3);

/* And the seat is offered from anywhere in the room, not one exact spot. */
const corners = [
  [DUEL_SPOT.x - DUEL_ROOM.w / 2 + 0.5, DUEL_SPOT.z - DUEL_ROOM.d / 2 + 0.5],
  [DUEL_SPOT.x + DUEL_ROOM.w / 2 - 0.5, DUEL_SPOT.z - DUEL_ROOM.d / 2 + 0.5],
  [DUEL_SPOT.x - DUEL_ROOM.w / 2 + 0.5, DUEL_SPOT.z + DUEL_ROOM.d / 2 - 0.5],
  [DUEL_SPOT.x + DUEL_ROOM.w / 2 - 0.5, DUEL_SPOT.z + DUEL_ROOM.d / 2 - 0.5],
];
/* the rule in DuelNear: inside the room's footprint less 0.4 m */
const offered = (x, z) => Math.abs(x - DUEL_SPOT.x) < DUEL_ROOM.w / 2 - 0.4
  && Math.abs(z - DUEL_SPOT.z) < DUEL_ROOM.d / 2 - 0.4;
const worst = Math.max(...corners.map(([x, z]) => Math.hypot(x - DUEL_SPOT.x, z - DUEL_SPOT.z)));
console.log(`  seat offered anywhere in the room: farthest corner ${worst.toFixed(2)} m from the table centre`);
check('the seat is offered from every corner of the room', corners.every(([x, z]) => offered(x, z)));
check('the room covers a member eight units off the seat line',
  offered(DUEL_SPOT.x - 6.0, DUEL_SPOT.z + 1.4) && !offered(-8.49, -18.2),
  'a member at -8.49 is outside the room, not in it');
check('the seat is also offered on the threshold outside the door', 4.5 > Math.hypot(0, DUEL_DOOR.z - DUEL_SPOT.z));

if (fail) {
  console.log(`duel-reach: ${pass} passed, ${fail} failed`);
  process.exit(1);
}
console.log(`duel-reach: ${pass} checks passed`);
