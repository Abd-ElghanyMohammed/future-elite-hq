/*
 * greeterPlan.js — where the man at the door stands, in plain numbers.
 *
 * He belongs to the doorway, not to the building: every figure here is derived
 * from DUEL_DOOR and DUEL_ROOM, so when the room's outside is redrawn as the
 * abandoned shack and its door moves, he moves with it. Nothing in this file
 * knows what the walls look like, which is the point - the room's shape is
 * still being chosen.
 *
 * Plain numbers rather than a component because three things have to agree
 * about them: the figure, the proximity check that offers him, and the camera
 * the briefing is read from.
 */
import { DUEL_DOOR, DUEL_ROOM, DUEL_SPOT } from './duelPlan.js';

const HALF_DOOR = DUEL_ROOM.door / 2;

export const GREETER = (() => {
  /* Outside, beside the door, on the visitor's side of the threshold: he
   * receives whoever comes to the house, so he stands where they arrive rather
   * than inside where they play. Clear of the opening, so the walk in is never
   * through him. */
  /* On the porch, inside the house's frontage and just left of the opening:
   * the shack is 5.8 m across, so this is still its face, not the wall beside
   * it. Derived from the room's door line, which is the door the shack is
   * built over (DuelShack publishes SHACK_OUTSIDE as DUEL_DOOR.z + 0.9). */
  const x = DUEL_DOOR.x - 1.75;
  const z = DUEL_DOOR.z + 0.85;
  /* turned toward the way people come from - the office's north door - not into
   * the room, because he is meeting them, not guarding the table */
  const facing = 1.12;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  return {
    x,
    z,
    facing,
    /* standing this close is standing in front of him */
    near: 2.6,
    /* where the briefing is read from: in front of him, at a standing eye
       height, looking at the hood rather than at his feet */
    camera: { x: x + fx * 2.85, y: 1.68, z: z + fz * 2.85 },
    lookAt: { x, y: 1.36, z },
  };
})();

/* Is this body at the house? Two tests, because a member can arrive two ways:
 * walking up to the door, which puts them beside him, or clicking the way in,
 * which lands them several metres inside the room. The second one is the one
 * that used to miss - the offer only fired within a radius of the doorway and
 * the walk put people past it. */
export function atGreeter(x, z, radius = GREETER.near) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.hypot(x - GREETER.x, z - GREETER.z) <= radius) return true;
  return Math.abs(x - DUEL_SPOT.x) < DUEL_ROOM.w / 2 - 0.4
    && Math.abs(z - DUEL_SPOT.z) < DUEL_ROOM.d / 2 - 0.4;
}
