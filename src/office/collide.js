/*
 * collide.js — what a body can walk through, and the way round it.
 *
 * The office used to move a figure straight at wherever it was going, so a
 * walk ended inside a desk or through a wall, and a member could be pushed out
 * of the room they were standing in. Here a step is tested before it is taken:
 * the body slides along what it cannot cross, and a walk between rooms leaves
 * by the door, crosses the corridor and comes in through the other door.
 */
import {
  BUILDING,
  ENTRANCES,
  ROOMS,
  WALLS,
  deskBox,
  roomAt,
} from './plan.js';
import { DUEL_ROOM, DUEL_SPOT, DUEL_WALLS } from './duelPlan.js';

// A body has to fit between the front edge of a desk and the chair it sits on,
// which is 0.40 apart: any wider and a member is stuck in their own chair the
// moment they try to stand up. Chairs are furniture a person walks round, not
// a wall, so they are not solid at all.
export const BODY_R = 0.34;

/* Walls never move - the building's and the duel room's are both fixed - while
 * desks are registered once the roster is known, because a desk only exists
 * where somebody sits. */
let furniture = [];
let solids = WALLS.concat(DUEL_WALLS);

export function setSeats(seats) {
  furniture = [];
  for (const id of Object.keys(seats || {})) {
    const seat = seats[id];
    if (!seat) continue;
    furniture.push(deskBox(seat));
  }
  solids = WALLS.concat(DUEL_WALLS, furniture);
}

export function insideBuilding(x, z) {
  return x > BUILDING.x0 && x < BUILDING.x1 && z > BUILDING.z0 && z < BUILDING.z1;
}

/* Circle against every solid box: the closest point of the box to the body,
 * and whether that point is nearer than the body's own radius. */
export function blocked(x, z, r = BODY_R) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
  for (let i = 0; i < solids.length; i += 1) {
    const s = solids[i];
    const cx = Math.max(s.x0, Math.min(x, s.x1));
    const cz = Math.max(s.z0, Math.min(z, s.z1));
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

/* A step from where the body is to where it wants to be, sliding along
 * whatever is in the way: full step, then one axis at a time. The result
 * carries how far it actually got, so the walk animation follows the ground
 * covered rather than the ground wanted. */
export function step(fromX, fromZ, toX, toZ, r = BODY_R) {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const d = Math.hypot(dx, dz);
  if (!Number.isFinite(d) || d < 1e-6) return { x: fromX, z: fromZ, moved: 0 };
  const ux = dx / d;
  const uz = dz / d;
  const tries = [
    [ux, uz],
    [ux, 0],
    [0, uz],
  ];
  for (let i = 0; i < tries.length; i += 1) {
    const nx = fromX + tries[i][0] * d;
    const nz = fromZ + tries[i][1] * d;
    if (!blocked(nx, nz, r)) return { x: nx, z: nz, moved: Math.hypot(nx - fromX, nz - fromZ) };
  }
  return { x: fromX, z: fromZ, moved: 0 };
}

/* The doors, the two ways in and the middle of the corridor, as a graph. Every
 * edge is a walk down the corridor, which is open floor by construction. */
const NODES = [
  ...ROOMS.map((r) => ({ id: `d${r.id}`, x: r.door.x, z: r.door.z })),
  ...ENTRANCES.map((e, i) => ({ id: `e${i}`, x: e.x, z: e.z })),
  { id: 'c', x: 0, z: 0 },
];

const EDGES = (() => {
  const out = {};
  const link = (a, b) => {
    (out[a] = out[a] || []).push(b);
    (out[b] = out[b] || []).push(a);
  };
  for (const r of ROOMS) link(`d${r.id}`, 'c');
  ENTRANCES.forEach((e, i) => link(`e${i}`, 'c'));
  return out;
})();

function shortest(a, b) {
  if (a === b) return [];
  const seen = new Set([a]);
  const queue = [[a]];
  while (queue.length) {
    const path = queue.shift();
    const last = path[path.length - 1];
    for (const next of EDGES[last] || []) {
      if (seen.has(next)) continue;
      const grown = path.concat(next);
      if (next === b) return grown.slice(1);
      seen.add(next);
      queue.push(grown);
    }
  }
  return [];
}

function gateFor(z) {
  return z > 0 ? 'e1' : 'e0';
}

/* The duel room is the one walled place outside the building, so a walk to it
 * has to go out of the office's north door and in through its own. Without
 * this, the route to it was a straight line from the last room door and the
 * body slid along the north wall until the walk gave up. */
const DUEL_DOOR_POINT = { x: DUEL_SPOT.x, z: DUEL_SPOT.z + DUEL_ROOM.d / 2 };

function inDuelRoom(x, z) {
  return Math.abs(x - DUEL_SPOT.x) < DUEL_ROOM.w / 2
    && Math.abs(z - DUEL_SPOT.z) < DUEL_ROOM.d / 2;
}

/* The way from here to there, as a list of points to walk to in order. A walk
 * that stays in one room is a straight line; anything else goes out of the
 * door, down the corridor and in through the other door. */
export function route(from, to) {
  const ra = roomAt(from.x, from.z);
  const rb = roomAt(to.x, to.z);
  if (ra !== null && rb === ra) return [{ x: to.x, z: to.z }];
  const da = inDuelRoom(from.x, from.z);
  const db = inDuelRoom(to.x, to.z);
  if (da && db) return [{ x: to.x, z: to.z }];

  const legs = [];
  const startInside = ra !== null || insideBuilding(from.x, from.z);
  const endInside = rb !== null || insideBuilding(to.x, to.z);
  let startNode = null;
  let endNode = null;

  if (ra !== null) {
    startNode = `d${ra}`;
  } else if (startInside) {
    startNode = gateFor(to.z);
  }
  if (rb !== null) {
    endNode = `d${rb}`;
  } else if (endInside) {
    endNode = gateFor(from.z);
  }
  /* the duel room is entered and left through the office's north door */
  if (da) startNode = 'e0';
  if (db) endNode = 'e0';

  if (startNode && endNode) {
    for (const id of shortest(startNode, endNode)) {
      const node = NODES.find((n) => n.id === id);
      if (node) legs.push({ x: node.x, z: node.z });
    }
  }
  if (rb !== null) {
    const room = ROOMS[rb];
    legs.push({ x: room.door.x, z: room.door.z });
  }
  if (da) legs.unshift({ ...DUEL_DOOR_POINT });
  if (db) legs.push({ ...DUEL_DOOR_POINT });
  legs.push({ x: to.x, z: to.z });
  return legs;
}
