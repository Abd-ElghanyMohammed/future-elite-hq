/*
 * DuelShack.jsx — the house the duel room is in, seen from outside.
 *
 * Not the room's whole shell: a narrow timber shack standing over the room's
 * doorway, with the room's own dark walls behind it out of the way. What the map
 * shows is a house at a door, which is what it is meant to be.
 *
 * Everything is boxes and flat shading, like the rest of the map. The weathering
 * is wide boards in four tones, a roof that has sagged, posts that lean, and a
 * window boarded over. The porch lamp is the only light on it, and it is aimed
 * at the boards and the step so the front has a lit face rather than reading as
 * a black wedge from the office.
 *
 * The door is the room's door. `SHACK_OUTSIDE` is the point in front of it,
 * derived from DUEL_DOOR rather than chosen here, because somebody else stands
 * there.
 */
import { Html } from '@react-three/drei';
import { DUEL_DOOR, DUEL_ROOM, DUEL_SPOT } from '../../office/duelPlan.js';

/* the front of the house: a few metres wide, not the room's thirteen */
const WIDE = 2.9;
const FRONT = DUEL_SPOT.z + DUEL_ROOM.d / 2 + 0.1;   // the room's own door plane
const BACK = FRONT - 4.0;
const EAVE = 2.25;
const RIDGE = 3.25;
const DOOR_W = DUEL_ROOM.door + 0.1;

/* The point in front of the door, on the porch: where a figure waiting outside
 * stands, and where the sign and the doorway leave you. */
export const SHACK_OUTSIDE = {
  x: DUEL_DOOR.x,
  z: DUEL_DOOR.z + 0.9,
  y: 0,
};

/* four tones of old timber, wide enough to read at the office camera's distance */
const TIMBER = ['#6a4c2c', '#5a4126', '#4a3520', '#73532f', '#3f2d1b'];
const ROOF = ['#33251a', '#3b2b1e', '#2a1e15'];
const TRIM = '#7a5836';

function Board({ p, s, c, r }) {
  return (
    <mesh position={p} rotation={r} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshLambertMaterial color={c} />
    </mesh>
  );
}

/* A run of wide boards, each a little taller, a little darker, and a little out
 * of true than its neighbour. */
function Boards({ from, to, height, seed = 1, axis = 'x', z = 0 }) {
  const out = [];
  const length = Math.abs(to - from);
  const count = Math.max(3, Math.round(length / 0.62));
  const step = length / count;
  let at = Math.min(from, to);
  for (let i = 0; i < count; i += 1) {
    const top = height * (0.93 + (((seed * 3 + i) % 4) - 1) / 40);
    const mid = at + step / 2;
    const colour = TIMBER[(seed + i) % TIMBER.length];
    out.push(
      <Board
        key={`${seed}-${i}`}
        p={axis === 'x' ? [mid, top / 2, z] : [z, top / 2, mid]}
        s={axis === 'x' ? [step * 1.02, top, 0.14] : [0.14, top, step * 1.02]}
        c={colour}
        r={axis === 'x' ? [0, 0, (((seed + i) % 5) - 2) * 0.004] : [0, 0, 0]}
      />,
    );
    at += step;
  }
  return <group>{out}</group>;
}

/* The gable over the door, in courses that narrow as the roof closes. */
function Gable() {
  const rows = [];
  for (let i = 0; i < 4; i += 1) {
    const y = EAVE + 0.14 + i * 0.24;
    const half = WIDE * (1 - (y - EAVE) / (RIDGE - EAVE)) * 0.96;
    rows.push(
      <Board key={`g${i}`} p={[0, y, 0]} s={[half * 2, 0.24, 0.13]} c={TIMBER[(i + 2) % TIMBER.length]} />,
    );
  }
  return <group>{rows}</group>;
}

export default function DuelShack({ onEnter = null, label = 'DUEL ROOM' }) {
  const midZ = (FRONT + BACK) / 2;
  const click = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (onEnter) onEnter();
  };
  const roofRun = Math.hypot((FRONT - BACK) / 2, RIDGE - EAVE) * 1.04;
  const pitch = Math.atan2(RIDGE - EAVE, (FRONT - BACK) / 2);

  return (
    <group>
      {/* the front wall: boards either side of the door, and the gable above */}
      <group position={[0, 0, FRONT]}>
        <Boards from={-WIDE} to={-DOOR_W / 2} height={EAVE} seed={2} />
        <Boards from={DOOR_W / 2} to={WIDE} height={EAVE} seed={4} />
        <Gable />
        {/* the doorframe: heavier than the wall, and lit, so the way in reads */}
        {[-1, 1].map((sx) => (
          <Board key={sx} p={[sx * (DOOR_W / 2 + 0.05), 1.02, 0.08]} s={[0.16, 2.04, 0.2]} c={TRIM} />
        ))}
        <Board p={[0, 2.06, 0.08]} s={[DOOR_W + 0.36, 0.18, 0.22]} c={TRIM} />
        {/* a door standing open, and the dark room behind it */}
        <Board p={[-DOOR_W / 2 + 0.16, 0.98, 0.22]} s={[0.1, 1.9, 0.86]} c="#4e3820" r={[0, -0.5, 0]} />
        <mesh position={[0, 1.0, -0.3]}>
          <boxGeometry args={[DOOR_W - 0.02, 2.0, 0.1]} />
          <meshBasicMaterial color="#08090b" />
        </mesh>
      </group>

      {/* the window, boarded over: a dark pane, a frame, and three boards nailed
          across it at different angles */}
      <group position={[1.62, 1.42, FRONT + 0.09]}>
        <mesh>
          <boxGeometry args={[1.0, 0.82, 0.06]} />
          <meshBasicMaterial color="#0a0b0d" />
        </mesh>
        <Board p={[0, 0.42, 0.02]} s={[1.14, 0.09, 0.1]} c={TRIM} />
        <Board p={[0, -0.42, 0.02]} s={[1.14, 0.09, 0.1]} c={TRIM} />
        <Board p={[-0.53, 0, 0.02]} s={[0.09, 0.86, 0.1]} c={TRIM} />
        <Board p={[0.53, 0, 0.02]} s={[0.09, 0.86, 0.1]} c={TRIM} />
        <Board p={[0, 0.16, 0.08]} s={[1.24, 0.16, 0.05]} c={TIMBER[1]} r={[0, 0, 0.12]} />
        <Board p={[0, -0.08, 0.1]} s={[1.24, 0.15, 0.05]} c={TIMBER[4]} r={[0, 0, -0.2]} />
        <Board p={[0.1, 0.34, 0.12]} s={[1.1, 0.13, 0.05]} c={TIMBER[0]} r={[0, 0, 0.32]} />
      </group>

      {/* the sides and the back, kept short so the house reads as one gable */}
      <group position={[-WIDE, 0, midZ]}>
        <Boards from={-2.0} to={2.0} height={EAVE} seed={7} axis="z" z={0} />
      </group>
      <group position={[WIDE, 0, midZ]}>
        <Boards from={-2.0} to={2.0} height={EAVE} seed={9} axis="z" z={0} />
      </group>
      <group position={[0, 0, BACK]}>
        <Boards from={-WIDE} to={WIDE} height={EAVE} seed={11} />
      </group>

      {/* the roof: two slabs from the eaves to the ridge, with the sag showing
          as a ridge board that is not quite straight and a patch of tin */}
      <mesh position={[0, (EAVE + RIDGE) / 2, (FRONT + midZ) / 2]} rotation={[pitch, 0, 0]} castShadow>
        <boxGeometry args={[WIDE * 2 + 0.7, 0.12, roofRun]} />
        <meshLambertMaterial color={ROOF[1]} />
      </mesh>
      <mesh position={[0, (EAVE + RIDGE) / 2, (BACK + midZ) / 2]} rotation={[-pitch, 0, 0]} castShadow>
        <boxGeometry args={[WIDE * 2 + 0.7, 0.12, roofRun]} />
        <meshLambertMaterial color={ROOF[0]} />
      </mesh>
      <Board p={[0, RIDGE - 0.01, midZ]} s={[WIDE * 2 + 0.8, 0.11, 0.2]} c={ROOF[2]} r={[0, 0, 0.01]} />
      <Board p={[-0.9, RIDGE - 0.07, midZ + 0.6]} s={[1.1, 0.05, 0.9]} c="#54544e" r={[-0.3, 0.06, 0]} />

      {/* the porch: a roof held up on two leaning posts, above the doorway so the
          boards and the frame stay visible from above */}
      <group position={[0, 0, FRONT + 0.75]}>
        <mesh position={[0, 2.86, -0.25]} rotation={[0.1, 0, 0.02]} castShadow>
          <boxGeometry args={[WIDE * 2 + 0.5, 0.09, 1.15]} />
          <meshLambertMaterial color={ROOF[2]} />
        </mesh>
        {[-1, 1].map((sx) => (
          <Board
            key={`post${sx}`}
            p={[sx * (WIDE - 0.25), 1.33, 0.6]}
            s={[0.13, 2.66, 0.13]}
            c={TRIM}
            r={[0, 0, sx * 0.03]}
          />
        ))}
        <Board p={[0, 0.05, 0.15]} s={[3.4, 0.1, 1.4]} c="#43301f" />
      </group>

      {/* the lamp: a shade under the porch roof, and the light it throws on the
          boards, the frame and the step */}
      <group position={[0, 2.5, FRONT + 0.42]}>
        <Board p={[0, 0.24, 0]} s={[0.04, 0.48, 0.04]} c="#1b1b1b" />
        <mesh>
          <coneGeometry args={[0.2, 0.18, 10]} />
          <meshLambertMaterial color="#33291f" />
        </mesh>
        <mesh position={[0, -0.09, 0]}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshBasicMaterial color="#ffe0a8" />
        </mesh>
      </group>
      <pointLight position={[0, 2.05, FRONT + 0.5]} intensity={9} distance={6.5} decay={2} color="#ffbe74" />
      {/* a second, weaker one out in front, so the boards and the step have a
          face rather than a silhouette */}
      <pointLight position={[0, 1.5, FRONT + 2.4]} intensity={2.6} distance={6} decay={2} color="#ffd7a0" />

      {/* the sign on the gable, and the click that walks you in */}
      <group position={[0, 2.98, FRONT + 0.12]}>
        <mesh onPointerUp={click} castShadow>
          <boxGeometry args={[2.5, 0.5, 0.09]} />
          <meshLambertMaterial color="#241a11" />
        </mesh>
        <mesh position={[0, 0, 0.055]}>
          <planeGeometry args={[2.34, 0.38]} />
          <meshBasicMaterial color="#f4d9a8" transparent opacity={0.2} />
        </mesh>
        {/* the label is a click target itself, and where it does not catch the
            pointer the board behind it does: either way a click on the sign is
            the way in, and it never falls through to the floor */}
        <Html position={[0, 0, 0.08]} center zIndexRange={[12, 0]}>
          <div
            onClick={click}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') click(e);
            }}
            style={{
              cursor: 'pointer',
              pointerEvents: 'auto',
              color: '#f7e4c2',
              fontSize: 12,
              letterSpacing: 3,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
              textShadow: '0 1px 6px rgba(0,0,0,0.9)',
            }}
          >
            {label}
          </div>
        </Html>
      </group>

      {/* the step, and the worn ground in front of the porch */}
      <Board p={[0, 0.05, FRONT + 1.62]} s={[2.2, 0.1, 0.55]} c="#3a2a1b" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.021, FRONT + 1.5]}>
        <planeGeometry args={[5.0, 2.6]} />
        <meshBasicMaterial color="#7a5c34" transparent opacity={0.24} />
      </mesh>
    </group>
  );
}
