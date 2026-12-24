/*
 * layout.js — who sits where.
 *
 * The roster is ordered by the desk slot the server holds, and the first
 * sixteen of it fill the four rooms in that order: room A, then B, then C,
 * then D, four to a room. Nobody is given a chair twice, and a member whose
 * slot is not a number still gets one of the seats left over rather than
 * standing in the corridor with no desk.
 *
 * Camera framing lives here too, because it is the same arithmetic: project
 * the corners of what must be in shot onto the screen axes and divide.
 */
import {
  BUILDING,
  CAPACITY,
  DESK_D,
  DESK_W,
  ROOM_D,
  ROOM_W,
  ROOMS,
  SEATS,
  seatOf,
} from './plan.js';

export { DESK_D, DESK_W, ROOM_D, ROOM_W, ROOMS, SEATS, BUILDING, CAPACITY } from './plan.js';

/**
 * @param {Array} members
 * @returns {{ rows: Array, seats: Object, bounds: Object }}
 */
export function layOut(members, { narrow = false } = {}) {
  const list = (members || []).slice();
  // a stable order: the server's slot first, then the roster's own id, so two
  // members with the same slot cannot swap chairs between renders
  list.sort((a, b) => {
    const sa = Number.isFinite(Number(a.desk_slot)) && a.desk_slot !== null ? Number(a.desk_slot) : 9999;
    const sb = Number.isFinite(Number(b.desk_slot)) && b.desk_slot !== null ? Number(b.desk_slot) : 9999;
    if (sa !== sb) return sa - sb;
    return String(a.id).localeCompare(String(b.id));
  });

  const seats = {};
  const taken = new Set();
  const overflow = [];
  list.forEach((m) => {
    if (Object.keys(seats).length >= CAPACITY) {
      overflow.push(m);
      return;
    }
    let index = -1;
    // the slot the server gave, read as a position in the roster: the slots
    // the team leader hands out are 1..n, not room numbers
    const slot = Number(m.desk_slot);
    if (Number.isFinite(slot) && m.desk_slot !== null) {
      const want = Math.floor(slot) - 1;
      if (want >= 0 && want < CAPACITY && !taken.has(want)) index = want;
    }
    if (index < 0) {
      for (let i = 0; i < CAPACITY; i += 1) {
        if (!taken.has(i)) {
          index = i;
          break;
        }
      }
    }
    if (index < 0) return;
    taken.add(index);
    const seat = seatOf(index);
    if (!seat) return;
    seats[m.id] = { ...seat, row: Math.floor(index / SEATS), column: index % SEATS };
  });

  /* A member past the sixteenth desk still has to stand somewhere. Sixteen is
   * the building's capacity, not the team's: everyone past it used to be
   * dropped here, which left them with no figure at all - no avatar, no name
   * tag, and no click could move them. They now get a body on the corridor
   * floor, spaced along it in the order they joined, and can walk from there
   * like anybody else. The corridor is four units wide and runs the depth of
   * the building, so every one of these points is on open floor. */
  const spawns = {};
  overflow.forEach((m, i) => {
    spawns[m.id] = { x: 0, z: -8 + (i % 12) * 1.6 };
  });

  // one row per room, in room order, so a room with nobody in it still exists
  const rows = ROOMS.map((room) => ({
    room: room.id,
    label: room.name,
    members: [],
  }));
  Object.keys(seats).forEach((id) => {
    const seat = seats[id];
    const row = rows[seat.room];
    if (row) row.members.push(list.find((m) => m.id === id));
  });
  rows.forEach((r) => {
    r.members = r.members.filter(Boolean);
    r.members.sort((a, b) => (seats[a.id].column - seats[b.id].column));
  });

  // a phone shows one room at a time; a wide frame shows the building
  const bounds = narrow
    ? { w: ROOM_W + 2, d: ROOM_D + 2, x0: -ROOM_W / 2, x1: ROOM_W / 2, z0: -ROOM_D / 2, z1: ROOM_D / 2 }
    : { w: BUILDING.x1 - BUILDING.x0, d: BUILDING.z1 - BUILDING.z0, ...BUILDING };

  return { rows, seats, bounds, overflow, spawns };
}

/**
 * Camera framing.
 *
 * The camera looks from the front-right corner at a fixed isometric angle.
 * Orthographic zoom is pixels per world unit, so the fit is: project the eight
 * corners of the box we want in frame onto the screen axes, take the extents,
 * and divide the viewport by them. Nothing here is guessed.
 */
export const AZIMUTH = (45 * Math.PI) / 180;
export const ELEVATION = (32 * Math.PI) / 180;

// phones look straight on: at an isometric angle sixteen heads are too close
// together on a 390 px screen for any name tag to stay readable
export function azimuthFor(narrow) {
  return narrow ? 0 : AZIMUTH;
}

export function cameraOffset(r = 70, az = AZIMUTH, el = ELEVATION) {
  return [
    r * Math.sin(az) * Math.cos(el),
    r * Math.sin(el),
    r * Math.cos(az) * Math.cos(el),
  ];
}

export function frameBox(width, height, box, pad = 2.0, az = AZIMUTH, el = ELEVATION) {
  const right = [Math.cos(az), 0, -Math.sin(az)];
  const up = [-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el)];
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const x of [box.x0, box.x1]) {
    for (const y of [box.y0, box.y1]) {
      for (const z of [box.z0, box.z1]) {
        const sx = x * right[0] + y * right[1] + z * right[2];
        const sy = x * up[0] + y * up[1] + z * up[2];
        x0 = Math.min(x0, sx);
        x1 = Math.max(x1, sx);
        y0 = Math.min(y0, sy);
        y1 = Math.max(y1, sy);
      }
    }
  }
  const zoom = Math.min(width / (x1 - x0 + pad * 2), height / (y1 - y0 + pad * 2));
  return {
    zoom: Math.max(3, Math.min(zoom, 120)),
    target: [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.z0 + box.z1) / 2],
  };
}
