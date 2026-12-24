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
   * the lens reads as a wedge, and its length has to be visible from the only
   * camera that films it */
  shotgun: { x: -0.02, z: 0.02, ry: Math.PI / 2 - 0.2 },

  /* the far side: the glass, the pack, the pills, the jammer, the coin, the
   * inverter, and the counter at the end where it can be read */
  glass: { x: -0.78, z: 0.4, ry: 0.3 },
  cigarettes: { x: -0.52, z: 0.4, ry: 0.4 },
  pills: { x: -0.3, z: 0.42, ry: 0.9 },
  jammer: { x: -0.05, z: 0.42, ry: 0.6 },
  coin: { x: 0.2, z: 0.4, ry: 0.4 },
  inverter: { x: 0.48, z: 0.42, ry: -0.25 },
  /* the counter is a 33 by 37 cm display: it stands at the end of the far
   * row, angled in toward the seats, where it can be read and occludes nothing */
  counter: { x: 0.78, z: 0.3, ry: -0.4 },

  /* the shells sit between the gun and the far row, where a handful would be
   * put down after loading */
  shells: { x: 0.5, z: 0.22, ry: 0.2 },

  /* the cuffs lie between the gun and the far row on the other side */
  cuffs: { x: -0.6, z: 0.2, ry: 0.35 },

  /* the camera side: the saw, the two cans, the phone and the syringe */
  saw: { x: -0.7, z: -0.4, ry: 0 },
  beer: { x: -0.3, z: -0.42, ry: 0.35 },
  beer2: { x: -0.05, z: -0.45, ry: -0.6 },
  phone: { x: 0.25, z: -0.42, ry: 0.15 },
  adrenaline: { x: 0.55, z: -0.42, ry: Math.PI / 2 },
};

/* The felt, as the props see it: the table less the rail. */
export const FELT = { halfX: 1.075, halfZ: 0.575 };
