/*
 * DuelShack.jsx — the building the duel room is in, seen from outside.
 *
 * The room has always been a dark box with a doorway in it, and from the office
 * the doorway was a sign floating over the floor with nothing behind it. This is
 * the house: an abandoned timber shack built round the room's own shell, so the
 * thing on the map is a building with a porch, a sagging roof, a lamp over the
 * door and its name on a board.
 *
 * Everything is boxes and flat shading, like the rest of the map: no textures,
 * no imported model. The weathering is uneven boards, a roof that has given up
 * in the middle, and posts that lean.
 *
 * The door is the room's door. `SHACK_OUTSIDE` is the point in front of it,
 * derived from DUEL_DOOR rather than chosen here, because somebody else stands
 * there.
 */
import { Html } from '@react-three/drei';
import { DUEL_DOOR, DUEL_ROOM, DUEL_SPOT } from '../../office/duelPlan.js';

const HALF_W = DUEL_ROOM.w / 2;
const HALF_D = DUEL_ROOM.d / 2;
const FRONT = DUEL_SPOT.z + HALF_D + 0.6;   // the shack's south wall
const BACK = DUEL_SPOT.z - HALF_D - 0.6;
const SIDE = HALF_W + 0.6;
const WALL_H = 2.8;
const RIDGE_H = 3.9;
const DOOR_W = DUEL_ROOM.door + 0.2;

/* The point in front of the door, on the porch: where a figure waiting outside
 * stands, and where a click on the sign leaves you. */
export const SHACK_OUTSIDE = {
  x: DUEL_DOOR.x,
  z: DUEL_DOOR.z + 0.9,
  y: 0,
};

const TIMBER = ['#3a2a1c', '#453020', '#2f2318', '#4a3423', '#33251a'];
const ROOF = ['#241a13', '#2b1f16', '#1e1610'];
const TRIM = '#5a4130';
/* the pitch runs from the eaves at the wall top to the ridge, and the slab has to
 * be as long as that slope, or the roof floats above the building */
const ROOF_RUN = Math.hypot((FRONT - BACK) / 2, RIDGE_H - WALL_H) * 1.02;
const ROOF_PITCH = Math.atan2(RIDGE_H - WALL_H, (FRONT - BACK) / 2);

function Board({ p, s, c, r }) {
  return (
    <mesh position={p} rotation={r} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshLambertMaterial color={c} />
    </mesh>
  );
}

/* One wall, in boards: the planks vary in width, shade and height, which is what
 * reads as old timber at the distance the office camera sits at. */
function Wall({ from, to, height = WALL_H, seed = 1, axis = 'x', y = 0 }) {
  const boards = [];
  const length = Math.abs(to - from);
  const count = Math.max(6, Math.round(length / 0.42));
  let at = Math.min(from, to);
  for (let i = 0; i < count; i += 1) {
    const width = (length / count) * 1.02;
    const lean = (((seed * 3 + i * 5) % 7) - 3) * 0.006;
    const top = height * (0.94 + (((seed + i) % 5) - 2) / 60);
    const mid = at + width / 2;
    const colour = TIMBER[(seed + i) % TIMBER.length];
    boards.push(
      <Board
        key={`b${i}`}
        p={axis === 'x' ? [mid, y + top / 2, 0] : [0, y + top / 2, mid]}
        s={axis === 'x' ? [width * 0.94, top, 0.16] : [0.16, top, width * 0.94]}
        c={colour}
        r={axis === 'x' ? [0, 0, lean] : [lean, 0, 0]}
      />,
    );
    at += width * 0.97;
  }
  return <group>{boards}</group>;
}

export default function DuelShack({ onEnter = null, label = 'DUEL ROOM' }) {
  const midZ = (FRONT + BACK) / 2;
  const click = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (onEnter) onEnter();
  };

  return (
    <group>
      {/* the front: two runs of boards with the doorway between them */}
      <group position={[0, 0, FRONT]}>
        <Wall from={-SIDE} to={-DOOR_W / 2} height={WALL_H} seed={2} />
        <Wall from={DOOR_W / 2} to={SIDE} height={WALL_H} seed={5} />
        {/* the boards over the door, up to the eaves */}
        <Board p={[0, WALL_H - 0.35, 0]} s={[DOOR_W + 0.5, 0.7, 0.17]} c={TIMBER[1]} />
        {/* the door frame: two posts and a lintel, dark and heavier than the wall */}
        {[-1, 1].map((sx) => (
          <Board key={sx} p={[sx * (DOOR_W / 2), 1.05, 0.06]} s={[0.14, 2.1, 0.22]} c={TRIM} />
        ))}
        <Board p={[0, 2.14, 0.06]} s={[DOOR_W + 0.3, 0.16, 0.24]} c={TRIM} />
        {/* the dark inside, so the doorway is a hole and not a wall */}
        <mesh position={[0, 1.0, -0.35]}>
          <boxGeometry args={[DOOR_W - 0.05, 2.0, 0.1]} />
          <meshBasicMaterial color="#07080a" />
        </mesh>
      </group>

      {/* the sides and the back */}
      <group position={[-SIDE, 0, midZ]}>
        <Wall from={-HALF_D - 0.6} to={HALF_D + 0.6} height={WALL_H} seed={7} axis="z" />
      </group>
      <group position={[SIDE, 0, midZ]}>
        <Wall from={-HALF_D - 0.6} to={HALF_D + 0.6} height={WALL_H} seed={9} axis="z" />
      </group>
      <group position={[0, 0, BACK]}>
        <Wall from={-SIDE} to={SIDE} height={WALL_H} seed={11} />
      </group>

      {/* the roof: two slabs meeting at a ridge that has sagged, with the eaves
          hanging out past the walls */}
      <mesh position={[0, (WALL_H + RIDGE_H) / 2, (FRONT + midZ) / 2]} rotation={[ROOF_PITCH, 0, 0]} castShadow>
        <boxGeometry args={[SIDE * 2 + 0.9, 0.14, ROOF_RUN]} />
        <meshLambertMaterial color={ROOF[1]} />
      </mesh>
      <mesh position={[0, (WALL_H + RIDGE_H) / 2, (BACK + midZ) / 2]} rotation={[-ROOF_PITCH, 0, 0]} castShadow>
        <boxGeometry args={[SIDE * 2 + 0.9, 0.14, ROOF_RUN]} />
        <meshLambertMaterial color={ROOF[0]} />
      </mesh>
      {/* the ridge board, and two patches of tin over the sag */}
      <Board p={[0, RIDGE_H - 0.02, midZ]} s={[SIDE * 2 + 1.0, 0.12, 0.24]} c={ROOF[2]} />
      <Board p={[SIDE * 0.42, RIDGE_H - 0.1, midZ + 0.5]} s={[1.5, 0.06, 1.2]} c="#4a4a46" r={[-0.22, 0.1, 0]} />

      {/* the porch: a roof that has given up on one side, two posts leaning, a step */}
      <group position={[0, 0, FRONT + 0.62]}>
        <mesh position={[0, 2.52, 0]} rotation={[0.13, 0, 0.03]} castShadow>
          <boxGeometry args={[7.4, 0.1, 1.5]} />
          <meshLambertMaterial color={ROOF[2]} />
        </mesh>
        {[-1, 1].map((sx) => (
          <Board
            key={`post${sx}`}
            p={[sx * 3.1, 1.2, 0.5]}
            s={[0.13, 2.46, 0.13]}
            c={TRIM}
            r={[0, 0, sx * 0.035]}
          />
        ))}
        <Board p={[0, 0.06, 0.1]} s={[4.2, 0.12, 1.3]} c="#3a2c20" />
      </group>

      {/* the lamp over the door: a shade, a bulb, and the light it throws */}
      <group position={[0, 2.62, FRONT + 0.2]}>
        <Board p={[0, 0.3, 0]} s={[0.05, 0.6, 0.05]} c="#1b1b1b" />
        <mesh position={[0, 0, 0]}>
          <coneGeometry args={[0.24, 0.2, 10]} />
          <meshLambertMaterial color="#2a241d" />
        </mesh>
        <mesh position={[0, -0.1, 0]}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <meshBasicMaterial color="#ffd79a" />
        </mesh>
        <pointLight position={[0, -0.2, 0.2]} intensity={1.5} distance={5} decay={2} color="#ffc07a" />
      </group>

      {/* the sign: a board on the building, and the click that walks you in */}
      <group position={[0, 3.16, FRONT + 0.12]}>
        <mesh onPointerUp={click} castShadow>
          <boxGeometry args={[3.0, 0.62, 0.1]} />
          <meshLambertMaterial color="#20170f" />
        </mesh>
        <mesh position={[0, 0, 0.06]}>
          <planeGeometry args={[2.8, 0.46]} />
          <meshBasicMaterial color="#f0d5a2" transparent opacity={0.16} />
        </mesh>
        <Html position={[0, 0, 0.09]} center zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              color: '#f3ddb6',
              fontSize: 13,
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
        {/* the two brackets that hold it off the wall */}
        {[-1, 1].map((sx) => (
          <Board key={`br${sx}`} p={[sx * 1.1, -0.34, -0.06]} s={[0.06, 0.3, 0.08]} c={TRIM} />
        ))}
      </group>

      {/* the step up to the door, and the worn ground in front of it */}
      <Board p={[0, 0.04, FRONT + 1.32]} s={[2.4, 0.08, 0.5]} c="#2e241a" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.021, FRONT + 1.1]}>
        <planeGeometry args={[5.2, 2.2]} />
        <meshBasicMaterial color="#6a5230" transparent opacity={0.22} />
      </mesh>
    </group>
  );
}
