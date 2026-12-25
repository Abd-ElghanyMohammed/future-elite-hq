/*
 * DuelProps.jsx — the things on the duel table, built the way the members are.
 *
 * Procedural geometry from primitives, in code, in the office's own materials:
 * no Blender, no imported files, nothing downloaded. Every prop is a handful of
 * boxes, cylinders and cones at the size a hand would hold, and each one is
 * built to read from the far side of a dark table - a chunky silhouette, one
 * bright edge, and a colour that survives a single warm lamp. A shotgun that
 * only looks like a shotgun from ten centimetres away is a failure at the only
 * distance the game is played at.
 *
 * The props sit on the table by kind, at PROP_SPOTS, so the match layer places
 * them once and never has to think about where the gun goes.
 *
 * Since the models arrived these are the fallback, not the room: PropFor asks
 * ../../office/duelModels.js for the GLB first and draws one of these until it
 * lands (or if it never does). Nothing here is deleted, because a table with a
 * hole in it is worse than a table with a box on it.
 */
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useDuelModel } from '../../office/duelModels.js';
import { PROP_SPOTS, MODEL_OF, LAY_ON_SIDE, RAIL_TOP } from '../../office/duelSpots.js';
import { CodeProp } from './DuelCodeProps.jsx';

/* The office's own materials, plus the three the props need: gunmetal, brass
 * and shell red. Kept here rather than in palette.js because nothing else in
 * the office is made of them. */
/* A prop resting on the felt.
 *
 * The outer group carries the yaw and the spot; the inner one carries the roll,
 * so the roll is always about the prop's own axis whatever the yaw is. Then the
 * whole thing is measured and lifted until its lowest point is the felt.
 *
 * The lift has to be relative to the prop's parent, not to the world: the table
 * group already sits at the felt's height, and Box3.setFromObject reports world
 * coordinates, so a naive "-box.min.y" drives every prop a table's height below
 * the table. That is the bug that emptied the felt once already.
 */
function Resting({ object, x, z, ry, flip = 0, spin = 0, lay = null, y = 0 }) {
  const outer = useRef(null);
  const inner = useRef(null);
  useLayoutEffect(() => {
    const node = outer.current;
    if (!node) return;
    node.position.set(x, 0, z);
    node.rotation.set(flip, ry + spin, 0);
    if (inner.current) {
      const roll = { x: 0, y: 0, z: 0 };
      if (lay) roll[lay.axis] = lay.angle;
      inner.current.rotation.set(roll.x, roll.y, roll.z);
    }
    node.updateMatrixWorld(true);
    const parentY = new THREE.Vector3();
    if (node.parent) node.parent.getWorldPosition(parentY);
    const box = new THREE.Box3().setFromObject(node);
    if (Number.isFinite(box.min.y)) node.position.y = parentY.y + y - box.min.y;
  }, [object, x, z, ry, flip, spin, lay, y]);
  return (
    <group ref={outer}>
      <group ref={inner}>
        <primitive object={object} />
      </group>
    </group>
  );
}

/* What the table asks for. The model when it has loaded - its origin is the
 * centre of its base, so position is the spot and nothing else - and the
 * code-built prop until then. The coin keeps its spin and flip, which the match
 * layer drives; both are rotations about its own base. */
export function PropFor({ kind, x = 0, z = 0, ry = 0, ...rest }) {
  const file = MODEL_OF[kind] === null ? null : MODEL_OF[kind] || kind;
  const model = file ? useDuelModel(file) : null;
  if (model) {
    return (
      <Resting
        object={model}
        x={x}
        z={z}
        ry={ry}
        flip={rest.flip || 0}
        spin={rest.spin || 0}
        lay={LAY_ON_SIDE[kind] || null}
        y={rest.y || 0}
      />
    );
  }
  return <CodeProp kind={kind} x={x} z={z} ry={ry} {...rest} />;
}

/* The table as the game starts: the gun, the coin, and one of each item in its
 * spot. Everything is lifted to the table's top, which is the one thing that
 * cannot be left to the caller - a prop at y = 0 is a prop on the floor, and a
 * gun on the floor is the whole room reading wrong. */
export function DuelTableProps({ items = [], top = 0.75, hide = null }) {
  /* Everything the clip puts on the table, in its own order, plus whatever the
   * round has dealt. Two of them stand on the rail rather than on the felt. */
  const fixed = [
    'shotgun', 'coin', 'beer', 'beer2', 'beer3', 'cuffs', 'cuffs2', 'cigarettes',
    'shells', 'saw', 'counter', 'itemcase', 'glass', 'pills', 'jammer', 'inverter',
    'phone', 'adrenaline',
  ];
  const drawn = new Set();
  /* the weapon in a player's hands is off the table while they hold it, so the
     table's own copy has to go with it: two shotguns in one frame is the first
     thing the eye finds. Everything else stays where the round put it. */
  const gone = hide ? new Set(hide) : null;
  const put = (id) => {
    const spot = PROP_SPOTS[id];
    if (!spot || drawn.has(id) || (gone && gone.has(id))) return null;
    drawn.add(id);
    return <PropFor key={id} kind={id} {...spot} y={spot.railY ? RAIL_TOP : 0} />;
  };
  return (
    <group position={[0, top, 0]}>
      {fixed.map(put)}
      {items.map(put)}
    </group>
  );
}

export default DuelTableProps;
