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
import { DUEL_DOOR, DUEL_ROOM } from './duelPlan.js';

const HALF_DOOR = DUEL_ROOM.door / 2;

export const GREETER = (() => {
  /* One step inside the room and clear of the opening: standing in the doorway
   * itself would put him in the way of the walk to the table, and against the
   * wall he is the first thing beside you as you come in. */
  const x = DUEL_DOOR.x - (HALF_DOOR + 0.45);
  const z = DUEL_DOOR.z - 0.8;
  /* turned off the door and into the room, so a member standing on the way in
   * is in front of his face rather than at his shoulder */
  const facing = 1.45;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  return {
    x,
    z,
    facing,
    /* standing this close is standing in front of him */
    near: 2.4,
    /* where the briefing is read from: in front of him, at a standing eye
       height, looking at the hood rather than at his feet */
    camera: { x: x + fx * 3.3, y: 1.72, z: z + fz * 3.3 },
    lookAt: { x, y: 1.18, z },
  };
})();

/* Is this body standing in front of him? */
export function atGreeter(x, z, radius = GREETER.near) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  return Math.hypot(x - GREETER.x, z - GREETER.z) <= radius;
}
