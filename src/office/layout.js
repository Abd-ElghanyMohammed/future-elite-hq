/*
 * layout.js — where every desk goes.
 *
 * One desk per member, one character per desk, no overlaps. A single
 * department of more than four people lays out one labelled row per section so
 * the room still reads as a team; small teams get rows of three, which keeps
 * the room full instead of one lonely line of desks.
 */

export const ROOM_W = 26;
export const ROOM_D = 20;
export const DESK_W = 2.6;
export const DESK_D = 1.5;
export const DESK_GAP = 1.3;
export const ROW_GAP = 3.6;
export const ROW_MAX = 4;

const SECTION_ROW_MAX = 4;

function rowsOf(list, max, offsetRatio) {
  const rows = [];
  for (let i = 0; i < list.length; i += max) {
    rows.push({ members: list.slice(i, i + max), offset: rows.length % 2 === 1 ? offsetRatio : 0 });
  }
  return rows;
}

/**
 * @param {Array} members
 * @returns {{ rows: Array, seats: Object, bounds: {w:number,d:number} }}
 */
export function layOut(members, { narrow = false } = {}) {
  // A phone frame is wide and short: four desks across puts the heads a few
  // pixels apart. Three across makes the room deeper, so rows separate.
  // A desk belongs to the member whose own desk field names it. A member with
  // no desk value is not seated at all rather than being given the next free
  // chair, and two members claiming one desk do not both get it: that guessing
  // is what put people in each other's seats.
  const claimed = new Set();
  const list = members.filter((m) => {
    const slot = Number(m.desk_slot);
    if (!Number.isFinite(slot)) return false;
    const key = Math.floor(slot);
    if (claimed.has(key)) return false;
    claimed.add(key);
    return true;
  });
  // a stable order keeps desks from jumping between renders
  list.sort((a, b) => {
    const sa = a.desk_slot ?? 999;
    const sb = b.desk_slot ?? 999;
    if (sa !== sb) return sa - sb;
    return String(a.id).localeCompare(String(b.id));
  });

  // sixteen desks go four across with an aisle between every pair of bays;
  // a bigger roster goes six across instead of squeezing six rows into a
  // floor that only has room for four
  const wide = list.length > ROW_MAX * 4;
  const rowMax = narrow ? 3 : wide ? 6 : ROW_MAX;
  const sectionRowMax = narrow ? 3 : wide ? 6 : SECTION_ROW_MAX;
  const departments = new Set(list.map((m) => m.department || 'Team'));
  const sections = new Set(list.map((m) => (m.section || '').trim()).filter(Boolean));
  const singleDepartment = departments.size <= 1;

  let rows = [];
  if (singleDepartment && list.length > 4 && sections.size > 1) {
    const bySection = new Map();
    for (const m of list) {
      const key = (m.section || '').trim() || 'Team';
      if (!bySection.has(key)) bySection.set(key, []);
      bySection.get(key).push(m);
    }
    for (const [label, group] of bySection) {
      const parts = rowsOf(group, sectionRowMax, 0.33);
      parts.forEach((r, i) => rows.push({ label: i === 0 ? label : `${label} (cont.)`, members: r.members, offset: rows.length % 2 === 1 ? 0.33 : 0 }));
    }
  } else if (singleDepartment) {
    const max = list.length <= 6 ? 2 : rowMax;
    rows = rowsOf(list, max, 0.33).map((r) => ({ ...r, label: '' }));
  } else {
    rows = rowsOf(list, rowMax, 0.33).map((r) => ({ ...r, label: '' }));
  }

  const widest = rows.reduce((n, r) => Math.max(n, r.members.length), 1);
  const width = widest * (DESK_W + DESK_GAP);
  // three desks across makes a deep room; squeeze the row gap rather than let
  // desks march out past the floor
  const rowGap = Math.min(ROW_GAP, (ROOM_D - 4.5) / Math.max(rows.length, 1));
  const depth = rows.length * rowGap;
  const seats = {};

  const startZ = -(depth / 2) + rowGap / 2;
  rows.forEach((row, ri) => {
    const z = startZ + ri * rowGap;
    const count = row.members.length;
    const rowWidth = count * (DESK_W + DESK_GAP) - DESK_GAP;
    const startX = -(rowWidth / 2) + DESK_W / 2 + (row.offset ? (DESK_W + DESK_GAP) * row.offset : 0);
    row.members.forEach((m, i) => {
      const x = startX + i * (DESK_W + DESK_GAP);
      seats[m.id] = { x, z, row: ri, index: i };
      row.z = z;
    });
  });

  return { rows, seats, bounds: { w: Math.max(width, 12), d: Math.max(depth, 6) } };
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
