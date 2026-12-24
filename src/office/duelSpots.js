/*
 * duelSpots.js — where each prop lies on the felt.
 *
 * Plain numbers, out of the component, because two things have to agree about
 * them: the room that draws the props, and a test that checks no two of them
 * overlap now that they are real geometry at real sizes rather than boxes whose
 * corners could be fudged.
 *
 * Table coordinates: x across the table, z toward the near seat, the felt 2.30
 * by 1.05 with the rail outside it. The table is 2.5 by 1.25 - two to one, as
 * the reference clip reads - so the felt is the table less the rail.
 *
 * The layout follows the clip's frame at 0:37, read from the near end: the gun
 * across the middle, a standing can in each near corner, a third can at the far
 * end left of centre, the cuffs one pair left of the middle and one larger pair
 * right of the gun, the pack far left, the coin right beside the barred panel,
 * one loose shell right of the barrel, and the saw bottom-right with its blade
 * pointing away. The items the clip could not identify keep their own places in
 * the rows either side of the gun.
 */
export const PROP_SPOTS = {
  /* across the table, not down it: seen from the near end a gun pointing at the
   * lens reads as a wedge, and its length has to be visible */
  shotgun: { x: 0, z: 0.02, ry: Math.PI / 2 - 0.15 },

  /* the two near corners, inside the near box, a fifth of the width in */
  beer: { x: -0.72, z: 0.34, ry: 0.2 },
  beer2: { x: 0.88, z: 0.3, ry: -0.3 },
  /* the third can, far end, left of centre */
  beer3: { x: -0.3, z: -0.42, ry: 0.1 },

  /* the cuffs: one pair left of the middle, a third down from the far end, and
   * a second, larger pair right of the gun. Both lie flat. */
  cuffs: { x: -0.78, z: -0.12, ry: 0.25 },
  cuffs2: { x: 0.66, z: -0.16, ry: -0.2 },

  /* far left, just above the cuffs */
  cigarettes: { x: -0.9, z: -0.34, ry: 0.15 },

  /* right, beside the barred panel */
  coin: { x: 0.86, z: 0.12, ry: 0 },

  /* one loose shell, right of the barrel, near the centre */
  shells: { x: 0.34, z: -0.06, ry: 0.3 },

  /* bottom right, blade pointing toward the far end */
  saw: { x: 0.42, z: 0.34, ry: Math.PI },

  /* the counter is a 33 by 37 cm display and sits on the RIGHT RAIL, as the
   * clip has it, not on the felt: railY lifts it to the rail's top */
  counter: { x: 1.2, z: 0.0, ry: -Math.PI / 2, railY: true },

  /* the item case: a crate at the far-right corner, on the rail line, holding
   * rows of small models */
  itemcase: { x: 1.0, z: -0.42, ry: -0.35, railY: true },

  /* the items the clip could not identify, kept in the rows either side */
  glass: { x: -0.98, z: 0.12, ry: 0.3 },
  pills: { x: 0.45, z: -0.36, ry: 0.6 },
  jammer: { x: 0.02, z: -0.42, ry: 0.2 },
  inverter: { x: -0.52, z: -0.38, ry: -0.25 },
  phone: { x: 0.12, z: 0.4, ry: 0.15 },
  adrenaline: { x: -0.42, z: 0.4, ry: Math.PI / 2 },
};

/* The felt, as the props see it: the table less the rail. */
export const FELT = { halfX: 1.15, halfZ: 0.525 };

/* The rail's top, for the two props that stand on it rather than on the felt. */
export const RAIL_TOP = 0.07;

/* Which file each prop's model comes from, where the id and the file differ.
 * A prop with no entry of its own uses its own id; a prop set to null here is
 * built in code because there is no model for it. */
export const MODEL_OF = {
  glass: 'magnifier',
  beer2: 'beer',
  beer3: 'beer',
  cuffs2: 'cuffs',
  itemcase: null,
};

/* The props that do not sit flat as they were modelled: a quarter turn about
 * the prop's own long axis. The gun is 5 cm wide and 10 cm tall, the cuffs 24
 * by 9, so both roll onto a face rather than stand on an edge. */
export const LAY_ON_SIDE = {
  shotgun: { axis: 'z', angle: Math.PI / 2 },
  cuffs: { axis: 'x', angle: Math.PI / 2 },
  cuffs2: { axis: 'x', angle: Math.PI / 2 },
};
