/*
 * World.jsx — everything around the office.
 *
 * The office room (26 x 20, centred on the origin) stays where it is. The
 * ground around it is laid out as zones, each a flat coloured plate with a
 * label: lounge, meeting rooms, gym, pool and a reserved block for padel
 * courts and other activities. Plots marked "free" are empty on purpose, so a
 * new activity is one more component placed on a plot.
 */
import { createContext, useContext } from 'react';
import { Html } from '@react-three/drei';
import { ROOMS, roomChairs } from '../lib/meeting.js';
import DuelRoom from '../components/office/DuelRoom.jsx';

/* The dressing room shows the same world, but without the zone labels. */
export const WorldLabels = createContext(true);
export const WorldFoliage = createContext(true);

export const WORLD = { x0: -60, x1: 60, z0: -24, z1: 50 };

// zone plates: centre x/z and size
// The office building is 34 x 28, centred on the origin, so every plate below
// keeps a gap from it and from its neighbours: a member has to be able to walk
// to a door, not squeeze between two things that touch.
export const ZONES = {
  lounge: { x: 38, z: 0, w: 28, d: 26, color: '#f0dfc6', label: 'CAFE / LOUNGE' },
  meeting: { x: -9, z: 32, w: 30, d: 20, color: '#dfe4ef', label: 'MEETINGS' },
  gym: { x: -38, z: 0, w: 24, d: 22, color: '#3f4550', label: 'GYM' },
  pool: { x: -40, z: 32, w: 20, d: 18, color: '#dbe7ec', label: 'POOL' },
  padel: { x: 32, z: 36, w: 24, d: 20, color: '#d5e2cc', label: 'PADEL' },
};

const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

function Plate({ x, z, w, d, color, y = 0.02, border }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, y, z]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshLambertMaterial color={color} />
      </mesh>
      {border && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, y - 0.005, z]}>
          <planeGeometry args={[w + 0.5, d + 0.5]} />
          <meshLambertMaterial color={border} />
        </mesh>
      )}
    </group>
  );
}

function Label({ x, z, text, color = '#6f6a5e', size = 13, y = 0.1 }) {
  const show = useContext(WorldLabels);
  if (!show) return null;
  return (
    <Html position={[x, y, z]} center zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
      <div style={{ color, fontSize: size, letterSpacing: 2.6, fontWeight: 700, whiteSpace: 'nowrap', fontFamily: FONT, textShadow: '0 1px 0 rgba(255,255,255,0.35)' }}>
        {text}
      </div>
    </Html>
  );
}

function Box({ p, s, c, shadow = true }) {
  return (
    <mesh position={p} castShadow={shadow} receiveShadow>
      <boxGeometry args={s} />
      <meshLambertMaterial color={c} flatShading />
    </mesh>
  );
}

function Chair({ x, z, back = -1 }) {
  // a meeting chair: the seat sits at the height a seated person's hips fall to
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 0.42, 0]} s={[0.84, 0.1, 0.84]} c="#6a707c" />
      {[[-0.33, -0.33], [0.33, -0.33], [-0.33, 0.33], [0.33, 0.33]].map(([lx, lz], i) => (
        <Box key={i} p={[lx, 0.19, lz]} s={[0.07, 0.38, 0.07]} c="#3b414c" />
      ))}
      <Box p={[0, 0.74, back * 0.4]} s={[0.84, 0.6, 0.09]} c="#6a707c" />
    </group>
  );
}

function Tree({ x, z, s = 1, tone = 0 }) {
  const greens = ['#5c8a5a', '#6d9a63', '#4e7a55'];
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.28, 1.8, 6]} />
        <meshLambertMaterial color="#6b4a2f" flatShading />
      </mesh>
      <mesh position={[0, 2.5, 0]} castShadow>
        <icosahedronGeometry args={[1.25, 0]} />
        <meshLambertMaterial color={greens[tone % 3]} flatShading />
      </mesh>
      <mesh position={[0.5, 3.3, 0.2]} castShadow>
        <icosahedronGeometry args={[0.85, 0]} />
        <meshLambertMaterial color={greens[(tone + 1) % 3]} flatShading />
      </mesh>
    </group>
  );
}

function Plant({ x, z, s = 1 }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, 0.3, 0]} castShadow>
        <cylinderGeometry args={[0.3, 0.24, 0.6, 8]} />
        <meshLambertMaterial color="#b0704a" flatShading />
      </mesh>
      <mesh position={[0, 0.95, 0]} castShadow>
        <icosahedronGeometry args={[0.5, 0]} />
        <meshLambertMaterial color="#5d8f57" flatShading />
      </mesh>
    </group>
  );
}

function Sofa({ x, z, rotY = 0, color = '#c4685a' }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <Box p={[0, 0.35, 0]} s={[3.2, 0.7, 1.3]} c={color} />
      <Box p={[0, 0.95, -0.5]} s={[3.2, 0.9, 0.3]} c={color} />
      <Box p={[-1.55, 0.6, 0]} s={[0.3, 0.9, 1.3]} c={color} />
      <Box p={[1.55, 0.6, 0]} s={[0.3, 0.9, 1.3]} c={color} />
    </group>
  );
}

function RoundTable({ x, z, r = 0.9, c = '#d8cbb6', h = 0.9 }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, h, 0]} castShadow>
        <cylinderGeometry args={[r, r, 0.1, 14]} />
        <meshLambertMaterial color={c} flatShading />
      </mesh>
      <mesh position={[0, h / 2, 0]}>
        <cylinderGeometry args={[0.08, 0.08, h, 6]} />
        <meshLambertMaterial color="#6e737c" />
      </mesh>
    </group>
  );
}

function Stool({ x, z }) {
  return (
    <mesh position={[x, 0.35, z]} castShadow>
      <cylinderGeometry args={[0.28, 0.2, 0.7, 8]} />
      <meshLambertMaterial color="#8a5a3c" flatShading />
    </mesh>
  );
}

function Lounge({ z: zc }) {
  const { x, z, w, d } = ZONES.lounge;
  return (
    <group>
      <Plate x={x} z={z} w={w} d={d} color={ZONES.lounge.color} border="#c8b48e" />
      {/* checker accent */}
      {Array.from({ length: 6 }).map((_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x - 6 + i * 2.4, 0.03, z + 5]}>
          <planeGeometry args={[1.2, 5]} />
          <meshLambertMaterial color="#dcc59d" />
        </mesh>
      ))}
      <Sofa x={x - 6} z={z - 6} rotY={0} />
      <Sofa x={x + 1} z={z - 6} rotY={0} color="#5f7fb0" />
      <Sofa x={x - 9.5} z={z - 2} rotY={Math.PI / 2} color="#6a9a7c" />
      <RoundTable x={x - 3} z={z - 3} />
      <Plant x={x - 10.5} z={z - 8.5} />
      <Plant x={x + 10.5} z={z - 8.5} s={1.2} />
      {/* cafe counter */}
      <Box p={[x + 6, 0.55, z + 8]} s={[7, 1.1, 1.2]} c="#7a5638" />
      <Box p={[x + 6, 1.15, z + 8]} s={[7.2, 0.14, 1.4]} c="#d9cdb8" />
      {[-2.6, -0.9, 0.8, 2.6].map((o, i) => (
        <Stool key={i} x={x + 6 + o} z={z + 6.6} />
      ))}
      <Box p={[x + 10, 1.1, z + 8.4]} s={[1.4, 2.2, 0.9]} c="#3d4a63" />
      {/* two cafe tables */}
      <RoundTable x={x + 3} z={z + 1} r={0.8} />
      <RoundTable x={x + 8} z={z + 1} r={0.8} />
      {[[2.2, 1], [3.8, 1], [7.2, 1], [8.8, 1]].map(([o, q], i) => (
        <Stool key={i} x={x + o} z={z + q + (i % 2 ? 0.6 : -0.6)} />
      ))}
      <Label x={x} z={z + d / 2 - 1.2} text={ZONES.lounge.label} />
    </group>
  );
}

function GlassRoom({ x, z, room, label, open = false }) {
  const { w, d } = room;
  const chairs = roomChairs(room);
  const t = 0.12;
  const h = 3.6;
  // solid walls with one opening. The door is on the side that faces the
  // office, so a member walks to it, not through the wall.
  const wall = <meshLambertMaterial color="#e3e6ea" />;
  const DOOR = 2.4;
  return (
    <group position={[x, 0, z]}>
      <Plate x={0} z={0} w={w} d={d} color="#e9e6df" y={0.03} />
      {[
        // the wall facing the office is split round one doorway; the other
        // three are solid
        [-(w / 4 + DOOR / 4), h / 2, -d / 2, (w - DOOR) / 2, h, t],
        [w / 4 + DOOR / 4, h / 2, -d / 2, (w - DOOR) / 2, h, t],
        [0, h / 2 + 0.9, -d / 2, DOOR, h - 1.8, t],
        [0, h / 2, d / 2, w, h, t],
        [-w / 2, h / 2, 0, t, h, d],
        [w / 2, h / 2, 0, t, h, d],
      ].map(([px, py, pz, sx, sy, sz], i) => (i === 5 && open ? null : (
        <mesh key={i} position={[px, py, pz]}>
          <boxGeometry args={[sx, sy, sz]} />
          {wall}
        </mesh>
      )))}
      {/* the door frame: two posts and a lintel, so the opening reads as a door */}
      {[-DOOR / 2, DOOR / 2].map((px, i) => (
        <Box key={`dp${i}`} p={[px, 1.1, -d / 2]} s={[0.12, 2.2, 0.2]} c="#59606b" />
      ))}
      <Box p={[0, 2.26, -d / 2]} s={[DOOR + 0.12, 0.14, 0.2]} c="#59606b" />
      {[
        [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2],
      ].map(([px, pz], i) => (
        <Box key={i} p={[px, h / 2, pz]} s={[0.22, h, 0.22]} c="#59606b" />
      ))}
      <Box p={[0, 0.95, 0]} s={[room.table[0], 0.14, room.table[1]]} c="#a9764b" />
      {chairs.map((c, i) => (
        <Chair key={i} x={c.dx} z={c.dz} back={c.dz > 0 ? 1 : -1} />
      ))}
      {/* the whiteboard hangs on the solid back wall: the front wall is the door */}
      <Box p={[0, 1.6, d / 2 - 0.2]} s={[3.2, 1.8, 0.1]} c="#f2f4f3" shadow={false} />
      <Label x={-w / 2 + 1.9} z={d / 2 - 0.4} text={label} size={10} />
    </group>
  );
}

function Meeting({ meetOpen = false }) {
  const { x, z, w, d } = ZONES.meeting;
  return (
    <group>
      <Plate x={x} z={z} w={w} d={d} color={ZONES.meeting.color} border="#b9c2cf" />
      <GlassRoom x={x + ROOMS[0].x} z={z + ROOMS[0].z} room={ROOMS[0]} label="ROOM A" open={meetOpen} />
      {/* the other room is empty while this one is in use, and it stands
          between the camera and the meeting: it would cut the shot in half */}
      {!meetOpen && <GlassRoom x={x + ROOMS[1].x} z={z + ROOMS[1].z} room={ROOMS[1]} label="ROOM B" />}
      <Plant x={x - 9.5} z={z + 7.5} />
      <Plant x={x + 9.5} z={z + 7.5} />
      <Label x={x} z={z + d / 2 - 1.2} text={ZONES.meeting.label} />
    </group>
  );
}

function Treadmill({ x, z }) {
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 0.3, 0]} s={[1.1, 0.4, 2.4]} c="#2a2d33" />
      <Box p={[0, 1.4, -1.0]} s={[1.0, 0.9, 0.15]} c="#6e737c" />
      <Box p={[0, 0.55, 0.05]} s={[0.9, 0.06, 2.0]} c="#16181c" shadow={false} />
    </group>
  );
}

function Bench({ x, z }) {
  return (
    <group position={[x, 0, z]}>
      <Box p={[0, 0.5, 0]} s={[0.8, 0.2, 2.0]} c="#c0392b" />
      <Box p={[0, 0.25, 0]} s={[0.3, 0.5, 1.6]} c="#2a2d33" />
      <Box p={[-1.0, 1.4, -0.9]} s={[0.12, 1.6, 0.12]} c="#8a8f98" />
      <Box p={[1.0, 1.4, -0.9]} s={[0.12, 1.6, 0.12]} c="#8a8f98" />
      <Box p={[0, 2.1, -0.9]} s={[2.6, 0.12, 0.12]} c="#8a8f98" />
    </group>
  );
}

function Gym() {
  const { x, z, w, d } = ZONES.gym;
  return (
    <group>
      <Plate x={x} z={z} w={w} d={d} color={ZONES.gym.color} border="#2d3138" />
      {[-8, -4.5, -1, 2.5].map((o, i) => (
        <Treadmill key={i} x={x + o} z={z - 6.5} />
      ))}
      {[-8, -4, 0].map((o, i) => (
        <Bench key={i} x={x + o} z={z + 0.5} />
      ))}
      {/* mats and dumbbell rack */}
      {['#d14b6a', '#4bb3a4', '#e0b13b'].map((c, i) => (
        <mesh key={c} rotation={[-Math.PI / 2, 0, 0]} position={[x + 6, 0.04, z - 6 + i * 2.2]}>
          <planeGeometry args={[3.4, 1.6]} />
          <meshLambertMaterial color={c} />
        </mesh>
      ))}
      <Box p={[x + 9.5, 0.7, z + 6]} s={[4, 1.4, 0.8]} c="#5a606b" />
      {[-1.4, -0.4, 0.6, 1.5].map((o, i) => (
        <mesh key={i} position={[x + 9.5 + o, 1.55, z + 6]} castShadow>
          <sphereGeometry args={[0.28, 8, 6]} />
          <meshLambertMaterial color={['#c0392b', '#2f6db5', '#e0b13b', '#3f8a72'][i]} flatShading />
        </mesh>
      ))}
      <Label x={x} z={z + d / 2 - 1.2} text={ZONES.gym.label} color="#d9d3c6" />
    </group>
  );
}

function Pool() {
  const { x, z, w, d } = ZONES.pool;
  return (
    <group>
      <Plate x={x} z={z} w={w} d={d} color={ZONES.pool.color} border="#aeb9bd" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.05, z - 1]}>
        <planeGeometry args={[w - 5, d - 8]} />
        <meshLambertMaterial color="#58b6d8" />
      </mesh>
      {[-3, -1, 1, 3].map((o, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x + o * 1.5, 0.07, z - 1]}>
          <planeGeometry args={[0.1, d - 8]} />
          <meshBasicMaterial color="#e8f6fb" />
        </mesh>
      ))}
      {/* loungers */}
      {[-6, -3, 0, 3, 6].map((o, i) => (
        <Box key={i} p={[x + o, 0.3, z + d / 2 - 2.2]} s={[1.0, 0.3, 2.2]} c={i % 2 ? '#e8a23a' : '#f2f2f2'} />
      ))}
      <Label x={x} z={z + d / 2 - 0.5} text={ZONES.pool.label} />
    </group>
  );
}

function Court({ x, z, w, d }) {
  const line = '#f4f6f2';
  return (
    <group>
      <Plate x={x} z={z} w={w} d={d} color="#2f7fb0" y={0.04} border="#2a5f84" />
      {[
        [0, 0, w - 0.4, 0.12],
        [0, -d / 2 + 0.3, w - 0.4, 0.12],
        [0, d / 2 - 0.3, w - 0.4, 0.12],
        [-w / 2 + 0.3, 0, 0.12, d - 0.4],
        [w / 2 - 0.3, 0, 0.12, d - 0.4],
        [0, -d / 4 + 0.1, w - 0.4, 0.1],
        [0, d / 4 - 0.1, w - 0.4, 0.1],
        [0, -d / 4 + 0.1, 0.1, d / 2 - 0.4],
      ].map(([px, pz, sx, sz], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x + px, 0.06, z + pz]}>
          <planeGeometry args={[sx, sz]} />
          <meshBasicMaterial color={line} />
        </mesh>
      ))}
      {/* net across the middle */}
      <Box p={[x, 0.55, z]} s={[w - 0.4, 0.8, 0.05]} c="#e8eef2" shadow={false} />
      {/* low glass at both ends */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[x, 1.2, z + s * (d / 2)]}>
          <boxGeometry args={[w, 2.4, 0.08]} />
          <meshLambertMaterial color="#bfe0ee" transparent opacity={0.25} />
        </mesh>
      ))}
    </group>
  );
}

function Padel() {
  const { x, z, w, d } = ZONES.padel;
  return (
    <group>
      <Plate x={x} z={z} w={w} d={d} color={ZONES.padel.color} border="#a9bba2" />
      <Court x={x - 5.2} z={z - 1} w={9} d={16} />
      {/* free plots: kept empty for more courts and activities */}
      <Plate x={x + 5.2} z={z - 1} w={9} d={16} color="#d7e4d1" y={0.03} />
      {[
        [0, -8, 9, 0.18],
        [0, 8, 9, 0.18],
        [-4.5, 0, 0.18, 16],
        [4.5, 0, 0.18, 16],
      ].map(([px, pz, sx, sz], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[x + 5.2 + px, 0.06, z - 1 + pz]}>
          <planeGeometry args={[sx, sz]} />
          <meshBasicMaterial color="#8fa887" />
        </mesh>
      ))}
      <Label x={x + 5.2} z={z - 1} text="FREE PLOT" size={11} color="#78906f" />
      <Label x={x} z={z + d / 2 - 1.2} text={ZONES.padel.label} />
    </group>
  );
}

function Paths() {
  // plaza paths linking the zones
  const c = '#cdbfa5';
  return (
    <group>
      <Plate x={0} z={13} w={80} d={3} color={c} y={0.015} />
      <Plate x={13.5} z={10} w={3} d={50} color={c} y={0.016} />
      <Plate x={-13.5} z={10} w={3} d={50} color={c} y={0.016} />
    </group>
  );
}

function Grounds() {
  const foliage = useContext(WorldFoliage);
  const trees = [];
  const spots = [
    [-38, -12], [-33, -12], [-20, -13], [-8, -14], [8, -14], [20, -13], [33, -12], [38, -9],
    [38, 6], [38, 14], [37, 30], [-38, 8], [-38, 20], [-39, 32], [-20, 34], [0, 33], [0, 28],
    [8, 32], [30, 34], [-18, 30], [-16, 12], [16, 12], [-2, 12],
  ];
  spots.forEach(([tx, tz], i) => trees.push(<Tree key={i} x={tx} z={tz} s={0.9 + (i % 3) * 0.15} tone={i} />));
  return (
    <group>
      {/* the campus is an island: a round lawn that ends, on the dark page */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 10]} receiveShadow>
        <circleGeometry args={[150, 96]} />
        <meshLambertMaterial color="#7fa25e" />
      </mesh>
      {/* lighter grass patches */}
      {[[-30, -8, 10, 6], [30, -9, 12, 5], [5, 31, 14, 5], [-20, 33, 10, 4]].map(([px, pz, sx, sz], i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[px, -0.02, pz]}>
          <planeGeometry args={[sx, sz]} />
          <meshLambertMaterial color="#8fb56b" />
        </mesh>
      ))}
      <Paths />
      {foliage && trees}
    </group>
  );
}

export default function World({ meetOpen = false }) {
  return (
    <group>
      <Grounds />
      <Lounge />
      <Meeting meetOpen={meetOpen} />
      <Gym />
      <Pool />
      <Padel />
      {/* the duel room: north of the office, out of its north door. The shell
          only - the invite panel, the atmosphere and the match are their own
          pieces, and they plug into what DuelRoom exports. */}
      <DuelRoom />
    </group>
  );
}
