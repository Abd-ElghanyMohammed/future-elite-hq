/*
 * DuelTable.jsx — the table itself, and the chairs round it.
 *
 * Split out of the room so the rail, the felt and the legs can be worked on
 * without scrolling past the room's walls: this is the one object both seats
 * look at for a whole match, and it carries the clip's look.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import { drawFelt, FELT_COLOURS } from '../../office/duelFelt.js';
import { DUEL_TABLE } from '../../office/duelPlan.js';

/* The table: a felt playing surface with painted markings, a thick wooden rail
 * round it with a bevel, an apron and four legs. The felt is a canvas texture
 * drawn in code (office/duelFelt.js), so the wear is ours and not an image. */
export function DuelTable({ x = 0, z = 0 }) {
  const { w, d, h } = DUEL_TABLE;
  const felt = useMemo(() => {
    /* 2048, not 1024: the felt is about 1.7 by 0.9 m and the seated eye is
     * close enough to see the paint, so the extra resolution is what stops the
     * markings looking soft where it matters most. */
    const canvas = drawFelt(2048);
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  const rail = 0.1;      // the rail's thickness, all the way round
  const railH = 0.07;
  const bevel = 0.018;

  return (
    <group position={[x, 0, z]}>
      {/* the felt, inset inside the rail */}
      <mesh position={[0, h, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w - rail * 2, d - rail * 2]} />
        {felt ? (
          <meshStandardMaterial map={felt} roughness={0.96} metalness={0} />
        ) : (
          <meshStandardMaterial color={FELT_COLOURS.base} roughness={0.96} metalness={0} />
        )}
      </mesh>

      {/* the bed the felt sits on, so the surface has depth from the side */}
      <mesh position={[0, h - 0.035, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.06, d]} />
        <meshStandardMaterial color="#241a13" roughness={0.85} metalness={0.05} />
      </mesh>

      {/* the rail: four pieces of dark red-brown wood with a flat top, a
          chamfer down the outer edge and a bright line along the inner top edge
          running the full length. That line is what separates rail from felt at
          a glance, which is the job the clip's rail does. */}
      {[
        { p: [0, h + railH / 2, -d / 2 + rail / 2], s: [w, railH, rail], out: [0, -1], ax: 'x' },
        { p: [0, h + railH / 2, d / 2 - rail / 2], s: [w, railH, rail], out: [0, 1], ax: 'x' },
        { p: [-w / 2 + rail / 2, h + railH / 2, 0], s: [rail, railH, d - rail * 2], out: [-1, 0], ax: 'z' },
        { p: [w / 2 - rail / 2, h + railH / 2, 0], s: [rail, railH, d - rail * 2], out: [1, 0], ax: 'z' },
      ].map((piece, i) => {
        const top = h + railH;
        const along = piece.ax === 'x';
        const len = along ? piece.s[0] : piece.s[2];
        const edge = rail / 2 - 0.007;
        return (
          <group key={`rail${i}`}>
            <mesh position={piece.p} castShadow receiveShadow>
              <boxGeometry args={piece.s} />
              <meshStandardMaterial color="#3a2417" roughness={0.62} metalness={0.12} />
            </mesh>
            {/* the flat top, a shade lighter than the sides */}
            <mesh position={[piece.p[0], top - 0.002, piece.p[2]]}>
              <boxGeometry args={[piece.s[0] * 0.998, 0.004, piece.s[2] * 0.998]} />
              <meshStandardMaterial color="#4c2f1d" roughness={0.55} metalness={0.1} />
            </mesh>
            {/* the chamfer: a 45-degree face down the outer edge */}
            <mesh
              position={[
                piece.p[0] + (along ? 0 : piece.out[0] * edge),
                top - 0.007,
                piece.p[2] + (along ? piece.out[1] * edge : 0),
              ]}
              rotation={along ? [(piece.out[1] * Math.PI) / 4, 0, 0] : [0, 0, (-piece.out[0] * Math.PI) / 4]}
            >
              <boxGeometry args={[along ? len : 0.02, 0.02, along ? 0.02 : len]} />
              <meshStandardMaterial color="#54341f" roughness={0.5} metalness={0.14} />
            </mesh>
            {/* the bright line along the inner top edge */}
            <mesh
              position={[
                piece.p[0] - (along ? 0 : piece.out[0] * edge),
                top + 0.001,
                piece.p[2] - (along ? piece.out[1] * edge : 0),
              ]}
            >
              <boxGeometry args={[along ? len : 0.012, 0.005, along ? 0.012 : len]} />
              <meshStandardMaterial color="#b98d5c" roughness={0.35} metalness={0.2} />
            </mesh>
          </group>
        );
      })}

      {/* apron and legs */}
      <mesh position={[0, h - 0.11, 0]}>
        <boxGeometry args={[w - 0.12, 0.09, d - 0.12]} />
        <meshStandardMaterial color="#2c1c12" roughness={0.8} />
      </mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} position={[sx * (w / 2 - 0.12), (h - 0.14) / 2, sz * (d / 2 - 0.12)]} castShadow>
          <boxGeometry args={[0.075, h - 0.14, 0.075]} />
          <meshStandardMaterial color="#241610" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

/* A chair facing the table. The back is on the side away from the other seat,
 * so the two of them are looking at each other's face. */
export function DuelChair({ x, z, facing = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.09, 0.66]} />
        <meshStandardMaterial color="#4b4139" roughness={0.8} />
      </mesh>
      {/* a cushion, so the seat has a top face rather than one flat plane */}
      <mesh position={[0, 0.5, 0.01]} castShadow>
        <boxGeometry args={[0.62, 0.05, 0.58]} />
        <meshStandardMaterial color="#57493f" roughness={0.9} />
      </mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={i} position={[sx * 0.3, 0.2, sz * 0.28]} castShadow>
          <boxGeometry args={[0.06, 0.4, 0.06]} />
          <meshStandardMaterial color="#241f1c" roughness={0.85} />
        </mesh>
      ))}
      {/* the back: a slatted panel between two posts, with a top rail. A single
          box read as a slab behind the table from across the room; the posts and
          the rail are what make it a chair at that distance, and the back stops
          at 1.09 so the seated eye at 1.24 looks over it. */}
      {[-1, 1].map((sx) => (
        <mesh key={`post${sx}`} position={[sx * 0.33, 0.78, -0.3]} castShadow>
          <boxGeometry args={[0.06, 0.62, 0.07]} />
          <meshStandardMaterial color="#3b322c" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 0.82, -0.3]} castShadow receiveShadow>
        <boxGeometry args={[0.62, 0.4, 0.045]} />
        <meshStandardMaterial color="#4b4139" roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.055, -0.3]} castShadow>
        <boxGeometry args={[0.76, 0.075, 0.1]} />
        <meshStandardMaterial color="#5b4d42" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.52, -0.3]} castShadow>
        <boxGeometry args={[0.7, 0.06, 0.08]} />
        <meshStandardMaterial color="#3b322c" roughness={0.8} />
      </mesh>
    </group>
  );
}

