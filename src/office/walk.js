/*
 * walk.js — the small geometry a walking member needs: the short way round a
 * corner, the rectangle tests, the route between two points, whether a spot can
 * be stood on, and how far a name tag may drift from its body.
 *
 * The office shell and the character both need these, so they live here rather
 * than in either of them.
 */
import { route as planRoute, blocked } from './collide.js';
import { ROOMS } from './plan.js';
import { WORLD, ZONES } from './World.jsx';
export function shortArc(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function insideRect(x, z, r) {
  return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
}

export function crosses(a, b, r) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(2, Math.ceil(d / 0.2));
  for (let i = 1; i < n; i += 1) {
    const t = i / n;
    if (insideRect(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, r)) return true;
  }
  return false;
}

export function routeFor(from, to) {
  const legs = planRoute(from, to);
  for (const r of MEET_ROOMS) {
    const box = { x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.z - r.d / 2, z1: r.z + r.d / 2 };
    const a = insideRect(from.x, from.z, box);
    const b = insideRect(to.x, to.z, box);
    if (a === b) continue;
    const door = { x: r.x, z: r.z - r.d / 2 - 0.35 };
    if (b) legs.splice(Math.max(0, legs.length - 1), 0, door);
    else legs.unshift(door);
  }
  return legs;
}

export function walkable(x, z) {
  if (x < WORLD.x0 + 1.5 || x > WORLD.x1 - 1.5 || z < WORLD.z0 + 1.5 || z > WORLD.z1 - 1.5) return false;
  const m = ZONES.meeting;
  if (Math.abs(x - m.x) < m.w / 2 + 0.8 && Math.abs(z - m.z) < m.d / 2 + 0.8) return false;
  return !blocked(x, z);
}

export const TAG_EDGE = 8;

/* the meeting rooms, in world coordinates: the shell and the walker agree on them */
export const MEET_ROOMS = ROOMS.map((r) => ({ x: ZONES.meeting.x + r.x, z: ZONES.meeting.z + r.z, w: r.w, d: r.d }));
