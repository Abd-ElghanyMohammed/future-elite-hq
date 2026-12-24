/*
 * duelSpots.js — where each prop lies on the felt.
 *
 * Plain numbers, out of the component, because two things have to agree about
 * them: the room that draws the props, and a test that checks no two of them
 * overlap now that they are real geometry at real sizes rather than boxes whose
 * corners could be fudged.
 *
 * Table coordinates: x across the table, z toward the near seat, the felt 2.15
 * by 1.15 with the rail outside it. The gun lies across the middle and takes the
 * band |z| < 0.12; everything else is laid out in two rows either side of it,
 * because a prop overlapping the gun reads as a prop growing out of a gun.
 */
export const PROP_SPOTS = {
  /* across the table, not down it: seen from the film camera a gun pointing at
   * the lens reads as a wedge with a block on top, and its length has to be
   * visible from the only camera that films it */
  shotgun: { x: -0.02, z: 0.02, ry: Math.PI / 2 - 0.2 },

  /* the far side, from the camera's left: the glass, the cigarettes, the pills,
   * the jammer, the inverter and the coin */
  glass: { x: -0.78, z: 0.4, ry: 0.3 },
  cigarettes: { x: -0.45, z: 0.44, ry: 0.5 },
  pills: { x: -0.15, z: 0.42, ry: 0.9 },
  jammer: { x: 0.15, z: 0.42, ry: 0.6 },
  inverter: { x: 0.48, z: 0.42, ry: -0.25 },
  coin: { x: 0.8, z: 0.36, ry: 0.4 },

  /* the camera side: the saw lying along the table, the two cans, the phone and
   * the syringe */
  saw: { x: -0.62, z: -0.44, ry: Math.PI / 2 + 0.15 },
  beer: { x: -0.25, z: -0.42, ry: 0.35 },
  beer2: { x: 0.02, z: -0.45, ry: -0.6 },
  phone: { x: 0.34, z: -0.42, ry: 0.15 },
  adrenaline: { x: 0.62, z: -0.42, ry: Math.PI / 2 },
};

/* The felt, as the props see it: the table less the rail. */
export const FELT = { halfX: 1.075, halfZ: 0.575 };
