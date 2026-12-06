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
export const DESK_W = 3.0;
export const DESK_D = 1.6;
export const DESK_GAP = 1.1;
export const ROW_GAP = 5.0;
export const ROW_MAX = 6;

const SECTION_ROW_MAX = 6;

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
  const rowMax = narrow ? 3 : ROW_MAX;
  const sectionRowMax = narrow ? 3 : SECTION_ROW_MAX;
  const list = members.slice();
  // a stable order keeps desks from jumping between renders
  list.sort((a, b) => {
    const sa = a.desk_slot ?? 999;
    const sb = b.desk_slot ?? 999;
    if (sa !== sb) return sa - sb;
    return String(a.id).localeCompare(String(b.id));
  });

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
 * Camera zoom that fits the whole room.
 *
 * Orthographic: visible world width is viewportWidth / zoom, so the fit is a
 * plain division on both axes. The height side accounts for the depth of the
 * floor foreshortened by the camera angle plus the wall standing up in it.
 */
const PROJECTED_H = 20 * Math.sin((35 * Math.PI) / 180) + 8.5 * Math.cos((35 * Math.PI) / 180);

export function frameFor(width, height, spanW = ROOM_W) {
  // Frame the occupied desks rather than the whole room: on a phone the room's
  // empty edges waste the width that keeps sixteen name tags apart.
  const zoom = Math.min(width / (spanW + 3.0), height / (PROJECTED_H + 4.0));
  return { zoom: Math.max(9, Math.min(zoom, 90)), lookY: 0.6 };
}
