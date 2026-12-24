/*
 * duelPlan.js — where the duel room stands, in plain numbers.
 *
 * The room, the table, the two seats and the walls are here rather than in the
 * scene file so that everything that needs them can read them without pulling
 * in a renderer: the collision walk, a proximity check, a test, and the scene
 * itself. DuelRoom.jsx draws what this file describes and nothing here knows
 * how it is drawn.
 *
 * North of the office, straight out of its north door: the walk is out of the
 * building, a step across the path, and in. Kept clear of the trees at x = ±8
 * and of the building wall at z = -14.
 */

export const DUEL_SPOT = { x: 0, z: -19.6 };

export const DUEL_ROOM = {
  w: 13,          // across, wall to wall
  d: 8.6,         // deep, wall to wall
  h: 3.2,         // a low ceiling, so the room reads dark from the office camera
  wall: 0.3,
  door: 2.6,      // the opening in the south wall, centred on the room
};

const HALF_W = DUEL_ROOM.w / 2;
const HALF_D = DUEL_ROOM.d / 2;
const SOUTH = DUEL_SPOT.z + HALF_D;   // the wall facing the building
const NORTH = DUEL_SPOT.z - HALF_D;
const TABLE_TOP = 0.75;

/* The table the two of them sit at, and the two seats facing each other across
 * it. Seat 0 is the one nearer the door: that is the seat the member who walks
 * in takes. */
/* Wider and deeper than a dining table on purpose: the felt has to run off the
 * near and side edges in the film camera, and the items need room to lie at
 * angles across the marked grid without stacking on each other. */
export const DUEL_TABLE = { x: DUEL_SPOT.x, z: DUEL_SPOT.z, w: 2.35, d: 1.35, h: TABLE_TOP };

const SEAT_GAP = 1.55;   // from the table's centre to the middle of a chair
const EYE = 1.24;        // eye height of a seated person, over the chair's back
const HEAD = 1.15;       // where the other seat's face is, to look at

export const DUEL_SEATS = [
  {
    seat: 0,
    x: DUEL_SPOT.x,
    z: DUEL_SPOT.z + SEAT_GAP,
    /* the figure's rotation.y: it faces the other seat, which is north of it */
    facing: Math.PI,
    camera: { x: DUEL_SPOT.x, y: EYE, z: DUEL_SPOT.z + SEAT_GAP + 0.62 },
    lookAt: { x: DUEL_SPOT.x, y: HEAD, z: DUEL_SPOT.z - SEAT_GAP },
  },
  {
    seat: 1,
    x: DUEL_SPOT.x,
    z: DUEL_SPOT.z - SEAT_GAP,
    facing: 0,
    camera: { x: DUEL_SPOT.x, y: EYE, z: DUEL_SPOT.z - SEAT_GAP - 0.62 },
    lookAt: { x: DUEL_SPOT.x, y: HEAD, z: DUEL_SPOT.z + SEAT_GAP },
  },
];

/* The seat a member sits in, as world numbers: the anchor for the figure, the
 * camera for the first person view, and the point the other seat looks at. */
export function seatAnchor(seat) {
  const s = DUEL_SEATS[seat];
  if (!s) return null;
  return {
    position: [s.x, 0, s.z],
    facing: s.facing,
    camera: [s.camera.x, s.camera.y, s.camera.z],
    lookAt: [s.lookAt.x, s.lookAt.y, s.lookAt.z],
  };
}

/* The coin that decides the first load: a real object that lies on the table and
 * gets tossed. This is where it rests, and where the toss starts from. The
 * result is the server's (duelMatch.js coinFor); the toss only presents it. */
export const DUEL_COIN = {
  x: DUEL_SPOT.x + 0.55,
  y: DUEL_TABLE.h + 0.03,
  z: DUEL_SPOT.z + 0.1,
  r: 0.06,
};

/* The walls as collision boxes, in the shape office/collide.js wants: the south
 * wall is two pieces with the doorway between them. */
export const DUEL_WALLS = (() => {
  const t = DUEL_ROOM.wall / 2;
  const gap = DUEL_ROOM.door / 2;
  const x0 = DUEL_SPOT.x - HALF_W;
  const x1 = DUEL_SPOT.x + HALF_W;
  return [
    { x0: x0 - t, x1: x1 + t, z0: NORTH - t, z1: NORTH + t },              // north
    { x0: x0 - t, x1: x0 + t, z0: NORTH, z1: SOUTH },                      // west
    { x0: x1 - t, x1: x1 + t, z0: NORTH, z1: SOUTH },                      // east
    { x0: x0, x1: DUEL_SPOT.x - gap, z0: SOUTH - t, z1: SOUTH + t },       // south, left of the door
    { x0: DUEL_SPOT.x + gap, x1: x1, z0: SOUTH - t, z1: SOUTH + t },       // south, right of the door
  ];
})();
