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
export const DUEL_TABLE = { x: DUEL_SPOT.x, z: DUEL_SPOT.z, w: 2.5, d: 1.25, h: TABLE_TOP };

const SEAT_GAP = 1.55;   // from the table's centre to the middle of a chair
const EYE = 1.31;        // eye height of a seated person, over the chair's back
const HEAD = 0.92;
/* The seat camera, raised and angled down.
 *
 * His voice note: the camera sits above the table and looks down, so the whole
 * table reads with both players' item counts on it, and a life counter stands
 * beside each seat inside that frame. At eye height it was a level view of the
 * far half of a table; from here it is a table with two ends.
 *
 * RAISED is the height of that eye, RAISED_BACK how far behind the seat, and
 * FELT the height on the far side of the table it looks at. The old EYE and
 * HEAD still place the seated figure in the room's other views. */
const RAISED = 1.62;
const RAISED_BACK = 1.75;
const FELT = 0.70;      // the felt, the height the raised camera looks at
                         // down at the table, and the other face is still in frame above it

/* One table. He settled it himself: the room is one table and one table only,
 * and two pairs playing at once is a game-server idea, not this room. Every
 * index resolves here, so a caller that still passes a table number lands at
 * the one table instead of at nothing. */
export const DUEL_TABLES = [
  { index: 0, x: DUEL_SPOT.x, z: DUEL_SPOT.z },
];

export const DUEL_TABLE_COUNT = DUEL_TABLES.length;

export function tableAt(index) {
  return DUEL_TABLES[index] || DUEL_TABLES[0];
}

/* The two seats at one table: seat 0 is the one nearer the door, which is the
 * seat the member who walks in takes. */
export function seatsAt(index = 0) {
  const table = tableAt(index);
  return [
    {
      seat: 0,
      table: table.index,
      x: table.x,
      z: table.z + SEAT_GAP,
      facing: Math.PI,
      camera: { x: table.x, y: RAISED, z: table.z + RAISED_BACK },
      lookAt: { x: table.x, y: FELT, z: table.z - 0.2 },
    },
    {
      seat: 1,
      table: table.index,
      x: table.x,
      z: table.z - SEAT_GAP,
      facing: 0,
      camera: { x: table.x, y: RAISED, z: table.z - RAISED_BACK },
      lookAt: { x: table.x, y: FELT, z: table.z + 0.2 },
    },
  ];
}

/* The table's seats, kept for the callers that predate the table index. */
export const DUEL_SEATS = seatsAt(0);

/* The seat a member sits in, as world numbers: the anchor for the figure, the
 * camera for the first person view, and the point the other seat looks at. */
export function seatAnchor(seat, table = 0) {
  const s = seatsAt(table)[seat];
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
/* The way in. The room's door faces the office's north door 1.3 m away, so a
 * member walks out of the building and straight into the room - but from the
 * office camera the room is behind the building's own wall, so the way in has
 * to be marked on the floor inside the building where it can be seen. These are
 * the points that marker and the walk use. */
export const DUEL_DOOR = {
  /* the room's own doorway, in world coordinates */
  x: DUEL_SPOT.x,
  z: SOUTH,
  /* the way in, marked over the office's north door from the inside. The floor
     there is behind the corridor's own 2.1 m parapets from the office camera,
     so the marker hangs above the door instead: sign.y is the height that
     clears them (see tools/duel-reach.test.mjs, which walks the sight line). */
  mark: { x: DUEL_SPOT.x, z: -13.7 },
  sign: { y: 2.7 },
  /* where a click on the way in walks the member to: inside the room, clear of
     the door frame and facing the table */
  inside: { x: DUEL_SPOT.x, z: SOUTH - 1.1 },
  /* the standing view: just inside the door, looking at the felt */
  eye: { x: DUEL_SPOT.x, y: 1.58, z: SOUTH - 0.95 },
  lookAt: { x: DUEL_SPOT.x, y: 0.95, z: DUEL_SPOT.z },
};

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
