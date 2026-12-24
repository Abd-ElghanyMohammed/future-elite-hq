/*
 * Furniture.jsx — the things in the office that are only things.
 *
 * Shelves, a side table, a lamp, a rug and the label over a department: no
 * state, no behaviour, nothing to click. They take a position and draw
 * themselves. Keeping them here means the office file is about the office and
 * not about what stands in it.
 */
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { ROOM_W, ROOM_D } from '../../office/plan.js';

const RUG = '#eae5da';
const BOOK_COLORS = ['#7c5c46', '#3f5d7a', '#6d7f5a', '#8a4b46', '#4d4a6b', '#a8763f', '#2f4f4f'];

export function Bookshelf({ x, z, rotY = 0 }) {
  const shelves = [0.55, 1.35, 2.15, 2.95];
  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      {/* carcass */}
      <mesh position={[0, 1.6, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.6, 3.2, 0.72]} />
        <meshLambertMaterial color="#7a5636" />
      </mesh>
      {/* shelf faces */}
      {shelves.map((y, i) => (
        <mesh key={i} position={[0, y, 0.38]}>
          <boxGeometry args={[2.42, 0.08, 0.04]} />
          <meshLambertMaterial color="#5d4029" />
        </mesh>
      ))}
      {/* books, deterministic so they do not jump between renders */}
      {shelves.map((y, si) =>
        Array.from({ length: 9 }).map((_, bi) => {
          const seed = si * 9 + bi;
          const h = 0.42 + ((seed * 37) % 7) * 0.03;
          return (
            <mesh key={`b${seed}`} position={[-1.05 + bi * 0.26, y + h / 2 + 0.05, 0.22]} castShadow>
              <boxGeometry args={[0.17, h, 0.3]} />
              <meshLambertMaterial color={BOOK_COLORS[seed % BOOK_COLORS.length]} />
            </mesh>
          );
        }),
      )}
    </group>
  );
}

export function SideTable({ x, z }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.44, 0.44, 0.07, 14]} />
        <meshLambertMaterial color="#b98b52" />
      </mesh>
      <mesh position={[0, 0.26, 0]}>
        <cylinderGeometry args={[0.06, 0.06, 0.5, 8]} />
        <meshLambertMaterial color="#6b5335" />
      </mesh>
      <mesh position={[0, 0.02, 0]}>
        <cylinderGeometry args={[0.24, 0.26, 0.04, 12]} />
        <meshLambertMaterial color="#6b5335" />
      </mesh>
      {/* potted plant */}
      <mesh position={[0, 0.68, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.13, 0.26, 10]} />
        <meshLambertMaterial color="#b0704a" />
      </mesh>
      <mesh position={[0, 0.98, 0]} castShadow>
        <icosahedronGeometry args={[0.3, 0]} />
        <meshLambertMaterial color="#5d8f57" flatShading />
      </mesh>
      <mesh position={[0.12, 1.16, 0.06]} castShadow>
        <icosahedronGeometry args={[0.19, 0]} />
        <meshLambertMaterial color="#6ba05f" flatShading />
      </mesh>
    </group>
  );
}

export function FloorLamp({ x, z }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.04, 0]} castShadow>
        <cylinderGeometry args={[0.32, 0.34, 0.08, 12]} />
        <meshLambertMaterial color="#3c3a36" />
      </mesh>
      <mesh position={[0, 1.35, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.045, 2.6, 8]} />
        <meshLambertMaterial color="#4a4844" />
      </mesh>
      <mesh position={[0, 2.72, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.5, 0.5, 12, 1, true]} />
        <meshLambertMaterial color="#e8dfc8" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 2.5, 0]}>
        <sphereGeometry args={[0.12, 10, 8]} />
        <meshBasicMaterial color="#ffe9b8" />
      </mesh>
    </group>
  );
}

export function RoomRug({ room }) {
  const w = ROOM_W - 2.6;
  const d = ROOM_D - 2.4;
  return (
    <group position={[room.x, 0, room.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshLambertMaterial color={RUG} />
      </mesh>
      {/* border: four thin bands, so the rug reads as a rug */}
      {[
        [0, d / 2 - 0.22, w, 0.14],
        [0, -d / 2 + 0.22, w, 0.14],
        [-w / 2 + 0.22, 0, 0.14, d],
        [w / 2 - 0.22, 0, 0.14, d],
      ].map(([bx, bz, bw, bd], i) => (
        <mesh key={`border${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[bx, 0.014, bz]}>
          <planeGeometry args={[bw, bd]} />
          <meshBasicMaterial color="#c3bcae" />
        </mesh>
      ))}
    </group>
  );
}

export function DepartmentLabel({ department, tagScale }) {
  return (
    <Html position={[0, 0.02, 1.1]} center zIndexRange={[15, 0]} style={{ pointerEvents: 'none' }}>
      <div
        style={{
          transform: `scale(${tagScale}) rotate(-1deg)`,
          color: '#6f6a5e',
          fontSize: 12,
          letterSpacing: 2.4,
          fontWeight: 700,
          whiteSpace: 'nowrap',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        }}
      >
        {(department || 'TEAM').toUpperCase()}
      </div>
    </Html>
  );
}
