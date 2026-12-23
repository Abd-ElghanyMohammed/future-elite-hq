/*
 * plan.js — the floor plan of the office.
 *
 * Four rooms of four, a corridor between them, one door per room and one way
 * in at each end. Every number that decides where something stands lives
 * here: the floor, the walls, the desks, the walk and the camera all read the
 * plan, so a room cannot be drawn in one place and walked in another.
 *
 * A room is ROOM_W x ROOM_D of open floor. Two rows of two desks stand inside
 * it with an aisle down the middle and a wide one in front, which is what
 * gives a member room to walk past a colleague without touching a desk.
 */

export const ROOM_W = 15;
export const ROOM_D = 12;
export const CORRIDOR = 4;
export const WALL_T = 0.26;
export const DOOR_W = 2.8;
export const WALL_H = 8.5;

export const DESK_W = 2.6;
export const DESK_D = 1.5;
export const CHAIR = 1.15; // chair centre, in front of the desk centre
export const CHAIR_W = 1.0;
export const CHAIR_D = 0.95;

export const CX = ROOM_W / 2 + CORRIDOR / 2; // 9.5 — a room centre, off axis
export const CZ = ROOM_D / 2 + CORRIDOR / 2; // 8
export const HALF_W = ROOM_W + CORRIDOR / 2; // 17
export const HALF_D = ROOM_D + CORRIDOR / 2; // 14

export const BUILDING = { x0: -HALF_W, x1: HALF_W, z0: -HALF_D, z1: HALF_D };

/* Desk centres inside a room, relative to the room's own centre. */
export const SLOTS = [
  { x: -2.6, z: -2.2 },
  { x: 2.6, z: -2.2 },
  { x: -2.6, z: 2.2 },
  { x: 2.6, z: 2.2 },
];

/* The four rooms. `in` is the side the door sits on: the corridor side, which
 * is south for the two northern rooms and north for the two southern ones. */
export const ROOMS = [
  { id: 0, name: 'ROOM A', x: -CX, z: -CZ, in: 'south', door: { x: -CX, z: -CORRIDOR / 2 } },
  { id: 1, name: 'ROOM B', x: CX, z: -CZ, in: 'south', door: { x: CX, z: -CORRIDOR / 2 } },
  { id: 2, name: 'ROOM C', x: -CX, z: CZ, in: 'north', door: { x: -CX, z: CORRIDOR / 2 } },
  { id: 3, name: 'ROOM D', x: CX, z: CZ, in: 'north', door: { x: CX, z: CORRIDOR / 2 } },
];

/* The way in from the campus: a door at each end of the corridor. */
export const ENTRANCES = [
  { x: 0, z: -HALF_D },
  { x: 0, z: HALF_D },
];

export const SEATS = SLOTS.length; // four per room
export const CAPACITY = ROOMS.length * SEATS; // sixteen

/* The room a seat index belongs to. */
export function roomOf(index) {
  return ROOMS[Math.floor(index / SEATS)] || null;
}

/* The desk a seat index names. A roster bigger than the building leaves the
 * extras without a chair rather than giving them someone else's. */
export function seatOf(index) {
  const i = Math.floor(Number(index));
  if (!Number.isFinite(i) || i < 0 || i >= CAPACITY) return null;
  const room = roomOf(i);
  const off = SLOTS[i % SEATS];
  return { x: room.x + off.x, z: room.z + off.z, room: room.id, index: i };
}

export function deskBox(seat) {
  return {
    x0: seat.x - DESK_W / 2,
    x1: seat.x + DESK_W / 2,
    z0: seat.z - DESK_D / 2,
    z1: seat.z + DESK_D / 2,
  };
}

export function chairBox(seat) {
  return {
    x0: seat.x - CHAIR_W / 2,
    x1: seat.x + CHAIR_W / 2,
    z0: seat.z + CHAIR - CHAIR_D / 2,
    z1: seat.z + CHAIR + CHAIR_D / 2,
  };
}

/* The strip in front of a room's door, inside the room and clear of every
 * desk: where a member turns off the corridor, and where the look editor
 * stands them to be seen whole. */
export function aisleOf(room) {
  const toward = room.in === 'south' ? 1 : -1;
  return { x: room.x, z: room.z + toward * (ROOM_D / 2 - 1.1) };
}

/* Which room a point stands in, or null for the corridor and the campus. */
export function roomAt(x, z) {
  for (const r of ROOMS) {
    if (Math.abs(x - r.x) < ROOM_W / 2 && Math.abs(z - r.z) < ROOM_D / 2) return r.id;
  }
  return null;
}

function wall(x0, x1, z0, z1) {
  return { x0, x1, z0, z1 };
}

/* Every wall of the building, as a rectangle. A doorway is a gap: the wall it
 * sits in is two pieces with the opening between them. */
export const WALLS = (() => {
  const t = WALL_T / 2;
  const gap = DOOR_W / 2 + 0.2;
  const out = [
    // the outer shell, with the corridor open at each end
    wall(-HALF_W, -gap, -HALF_D - t, -HALF_D + t),
    wall(gap, HALF_W, -HALF_D - t, -HALF_D + t),
    wall(-HALF_W, -gap, HALF_D - t, HALF_D + t),
    wall(gap, HALF_W, HALF_D - t, HALF_D + t),
    wall(-HALF_W - t, -HALF_W + t, -HALF_D, HALF_D),
    wall(HALF_W - t, HALF_W + t, -HALF_D, HALF_D),
  ];
  for (const r of ROOMS) {
    const x0 = r.x - ROOM_W / 2;
    const x1 = r.x + ROOM_W / 2;
    const z0 = r.z - ROOM_D / 2;
    const z1 = r.z + ROOM_D / 2;
    const sideX = r.x < 0 ? x1 : x0; // the wall onto the other corridor arm
    // the wall onto the corridor, split round the door
    out.push(wall(x0, r.door.x - DOOR_W / 2, r.door.z - t, r.door.z + t));
    out.push(wall(r.door.x + DOOR_W / 2, x1, r.door.z - t, r.door.z + t));
    out.push(wall(sideX - t, sideX + t, z0, z1));
  }
  return out;
})();

/* The floor of each room and the corridor between them, for drawing. */
export const FLOORS = [
  ...ROOMS.map((r) => ({ x: r.x, z: r.z, w: ROOM_W, d: ROOM_D, room: r.id })),
  { x: 0, z: 0, w: CORRIDOR, d: HALF_D * 2, room: null },
  { x: 0, z: 0, w: HALF_W * 2, d: CORRIDOR, room: null },
];
