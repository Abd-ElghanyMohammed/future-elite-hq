/*
 * DuelRoom.jsx — the dark room on the map, the table in it, and the two chairs.
 *
 * This is the shell only: the space, the furniture and the anchors the rest
 * plugs into. The invite panel, the atmosphere, the masked faces, the first
 * person camera and the match overlay are somebody else's pieces, and this
 * file gives them their coordinates rather than drawing them.
 *
 * Where the room stands and what it measures lives in ../../office/duelPlan.js,
 * in plain numbers, so the collision walk and a test can read the same figures
 * without pulling in a renderer. This file draws them.
 *
 * What it exports, and who takes what:
 *   DUEL_SPOT, DUEL_ROOM, DUEL_SEATS, DUEL_WALLS, seatAnchor
 *                            re-exported from duelPlan.js, for a piece that
 *                            wants the room and the scene from one import
 *   DuelRoom                 the room as a world object, with a children slot
 *                            inside it for anything a match wants in 3D
 *   DuelNear                 "is this member standing at the table", sampled
 *                            the way the table tennis prompt is
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { drawFelt, FELT_COLOURS } from '../../office/duelFelt.js';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { musicEnter, musicLeave } from '../../lib/sound.js';
import DuelTableProps from './DuelProps.jsx';
import { preloadModels } from '../../office/duelModels.js';
import {
  DUEL_DOOR,
  DUEL_ROOM,
  DUEL_SEATS,
  DUEL_SPOT,
  DUEL_TABLE,
  DUEL_WALLS,
  seatAnchor,
} from '../../office/duelPlan.js';

export { DUEL_ROOM, DUEL_SEATS, DUEL_SPOT, DUEL_TABLE, DUEL_WALLS, seatAnchor };

const HALF_W = DUEL_ROOM.w / 2;
const HALF_D = DUEL_ROOM.d / 2;

function Slab({ p, s, c }) {
  return (
    <mesh position={p} receiveShadow>
      <boxGeometry args={s} />
      <meshLambertMaterial color={c} />
    </mesh>
  );
}

/* The room itself: floor, four walls with one doorway, a lamp, the table and
 * the two chairs. The dark comes from the floor and wall colours and from the
 * fact that the only light in here hangs over the table. */
export function DuelRoom({
  children = null,
  items = ['beer', 'cigarettes', 'glass', 'saw', 'pills', 'adrenaline'],
}) {
  /* The props are files now. They are fetched a moment after the office has
   * drawn, not during first paint, so the room is furnished by the time anyone
   * has walked over to it - and the code props cover the table until they land,
   * so there is never a hole in it. */
  useEffect(() => {
    const timer = setTimeout(() => preloadModels(), 1200);
    return () => clearTimeout(timer);
  }, []);
  const t = DUEL_ROOM.wall;
  const h = DUEL_ROOM.h;
  return (
    <group position={[DUEL_SPOT.x, 0, DUEL_SPOT.z]}>
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} receiveShadow>
        <planeGeometry args={[DUEL_ROOM.w, DUEL_ROOM.d]} />
        <meshLambertMaterial color="#33373f" />
      </mesh>
      {/* a rug under the table, so the eye has somewhere to land */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
        <planeGeometry args={[4.6, 3.4]} />
        <meshLambertMaterial color="#3a2f2c" />
      </mesh>

      {/* walls: north, west, east, and the south wall split by the doorway */}
      <Slab p={[0, h / 2, -HALF_D]} s={[DUEL_ROOM.w + t, h, t]} c="#3b4048" />
      <Slab p={[-HALF_W, h / 2, 0]} s={[t, h, DUEL_ROOM.d]} c="#3a3f47" />
      <Slab p={[HALF_W, h / 2, 0]} s={[t, h, DUEL_ROOM.d]} c="#3a3f47" />
      <Slab
        p={[-(HALF_W + DUEL_ROOM.door / 2) / 2, h / 2, HALF_D]}
        s={[HALF_W - DUEL_ROOM.door / 2, h, t]}
        c="#2a2e35"
      />
      <Slab
        p={[(HALF_W + DUEL_ROOM.door / 2) / 2, h / 2, HALF_D]}
        s={[HALF_W - DUEL_ROOM.door / 2, h, t]}
        c="#2a2e35"
      />

      {/* the outside of the room is the building's, not the room's: the office
          camera looks straight at this wall, and a dark slab there reads as a
          hole in the building. Same wall colour and same grey frame the glass
          rooms use, so the entrance belongs to the office it is off. */}
      {[-1, 1].map((side) => (
        <mesh key={`skin${side}`} position={[side * (HALF_W + DUEL_ROOM.door / 2) / 2, h / 2, HALF_D + t / 2 + 0.02]}>
          <boxGeometry args={[HALF_W - DUEL_ROOM.door / 2, h, 0.04]} />
          <meshLambertMaterial color="#e3e6ea" />
        </mesh>
      ))}
      <mesh position={[0, 2.7, HALF_D + t / 2 + 0.02]}>
        <boxGeometry args={[DUEL_ROOM.door + 0.24, 1, 0.04]} />
        <meshLambertMaterial color="#e3e6ea" />
      </mesh>

      {/* the lamp over the table: the only light in the room */}
      <mesh position={[0, h - 0.5, 0]}>
        <cylinderGeometry args={[0.06, 0.06, 0.5, 8]} />
        <meshLambertMaterial color="#2b2d33" />
      </mesh>
      <mesh position={[0, h - 0.78, 0]}>
        <coneGeometry args={[0.42, 0.34, 12, 1, true]} />
        <meshLambertMaterial color="#3b3f47" side={2} />
      </mesh>
      <mesh position={[0, h - 0.86, 0]}>
        <sphereGeometry args={[0.1, 10, 8]} />
        <meshBasicMaterial color="#ffe4b0" />
      </mesh>
      {/* the pool of light the room is built around: a narrow spot on the
          table, so the walls fall away and the props are the only lit thing */}
      <spotLight
        position={[0, h - 0.9, 0]}
        angle={0.7}
        penumbra={0.5}
        intensity={22}
        distance={8}
        decay={2}
        color="#ffd9a8"
        target-position={[0, 0, 0]}
      />
      <pointLight position={[0, h - 0.9, 0]} intensity={2.2} distance={7} decay={2} color="#ffcf94" />
      {/* a close fill over the table: the props are small and dark, and the
          lamp alone leaves them as shapes. This is what makes the gun, the
          coin and the items read at the distance the clip is shot from. */}
      <pointLight
        position={[0, DUEL_TABLE.h + 0.5, 0]}
        intensity={3.2}
        distance={2.4}
        decay={2}
        color="#ffe4bd"
      />
      {/* a cold rim from behind the far chair, so the opponent is a silhouette
          with an edge rather than a shape lost in the dark */}
      <pointLight position={[0, 1.5, -HALF_D + 0.5]} intensity={2.0} distance={4.5} decay={2} color="#8fa9d0" />
      {/* a wall wash on the far side. Without it the seat view across the table
          is a dark chair against a dark wall, which photographs as flat black:
          the room is dark, but the far wall has to be a surface, not a void. */}
      <pointLight position={[0, 2.5, -HALF_D + 1.1]} intensity={2.6} distance={5.5} decay={2} color="#ffcf9c" />
      {/* the cable the lamp hangs from, and the door frame the walk comes
          through: both are what make it read as a room and not a box */}
      <mesh position={[0, h - 0.18, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.36, 6]} />
        <meshLambertMaterial color="#14161a" />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={`jamb${side}`} position={[side * (DUEL_ROOM.door / 2), 1.1, HALF_D]} castShadow>
          <boxGeometry args={[0.12, 2.2, 0.36]} />
          <meshLambertMaterial color="#59606b" />
        </mesh>
      ))}
      <mesh position={[0, 2.26, HALF_D]}>
        <boxGeometry args={[DUEL_ROOM.door + 0.12, 0.14, 0.36]} />
        <meshLambertMaterial color="#59606b" />
      </mesh>
      {/* the room is dark and stays dark, but the doorway is where its light
          shows: a warm panel across the opening, so from the office you look
          into somewhere lit rather than at a black rectangle */}
      <mesh position={[0, 1.05, HALF_D + 0.02]}>
        <planeGeometry args={[DUEL_ROOM.door - 0.1, 2.1]} />
        <meshBasicMaterial color="#4a3722" />
      </mesh>
      <mesh position={[0, 0.95, HALF_D + 0.03]}>
        <planeGeometry args={[DUEL_ROOM.door - 0.5, 1.6]} />
        <meshBasicMaterial color="#ffca85" transparent opacity={0.22} />
      </mesh>
      {/* and the light it throws on the path outside */}
      <pointLight position={[0, 1.5, HALF_D + 1.1]} intensity={1.6} distance={4.5} decay={2} color="#ffc98a" />

      {/* the dollhouse view has no roof, so the office camera looks straight
          down into this room. Without a fill the floor and walls are a black
          volume; with one they are a dark room you can see into. */}
      <pointLight position={[0, 2.3, 0]} intensity={1.6} distance={11} decay={2} color="#b9c6dc" />

      <DuelTable />
      {/* the tools laid out on the felt: the gun, the coin and the items. The
          room without these is an empty table in a dark room, which is what the
          first clip showed. */}
      <DuelTableProps items={items} top={DUEL_TABLE.h} />
      {DUEL_SEATS.map((s) => (
        <DuelChair key={s.seat} x={s.x - DUEL_SPOT.x} z={s.z - DUEL_SPOT.z} facing={s.facing} />
      ))}

      {/* anything a match wants inside the room: figures, props, a shell on the
          table. Local coordinates, with the room's centre at the origin. */}
      {children}
    </group>
  );
}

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

      {/* the rail: four pieces, each with a lighter worn edge on top */}
      {[
        { p: [0, h + railH / 2, -d / 2 + rail / 2], s: [w, railH, rail] },
        { p: [0, h + railH / 2, d / 2 - rail / 2], s: [w, railH, rail] },
        { p: [-w / 2 + rail / 2, h + railH / 2, 0], s: [rail, railH, d - rail * 2] },
        { p: [w / 2 - rail / 2, h + railH / 2, 0], s: [rail, railH, d - rail * 2] },
      ].map((piece, i) => (
        <group key={`rail${i}`}>
          <mesh position={piece.p} castShadow receiveShadow>
            <boxGeometry args={piece.s} />
            <meshStandardMaterial color="#3a2417" roughness={0.6} metalness={0.12} />
          </mesh>
          {/* the worn top edge: a thin lighter strip, which is what reads as a
              bevel at the distance the table is seen from */}
          <mesh position={[piece.p[0], piece.p[1] + railH / 2, piece.p[2]]}>
            <boxGeometry args={[piece.s[0] * 0.995, bevel, piece.s[2] * 0.995]} />
            <meshStandardMaterial color="#6b4a30" roughness={0.45} metalness={0.15} />
          </mesh>
        </group>
      ))}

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

/* The way in, drawn where a member can actually see it.
 *
 * The room sits north of the office, and from the office camera its floor is
 * behind the building's own north wall: in the frame and still invisible, which
 * is why nobody could click their way to the table. The corridor floor at that
 * door is hidden too - the corridor's own parapets are 2.1 m and the camera
 * looks along it at 32 degrees, so a threshold painted on the floor is behind a
 * wall. What is visible from the default view is the space above the door, so
 * the marker is a hanging sign there: a warm panel with the room's name, its
 * own light, and the panel itself as the click target.
 *
 * Clicking it walks the member through the office, out of the north door and
 * into the room, where the standing view takes over. */
export function DuelEntrance({ onEnter, label = 'DUEL ROOM' }) {
  return (
    <group position={[DUEL_DOOR.mark.x, 0, DUEL_DOOR.mark.z]}>
      <group position={[0, DUEL_DOOR.sign.y, 0]}>
        <mesh
          onPointerUp={(e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            if (onEnter) onEnter();
          }}
        >
          <boxGeometry args={[2.7, 0.66, 0.07]} />
          <meshStandardMaterial color="#241a12" emissive="#e8c07a" emissiveIntensity={0.35} roughness={0.5} metalness={0.1} />
        </mesh>
        <mesh position={[0, 0, 0.045]}>
          <planeGeometry args={[2.5, 0.5]} />
          <meshBasicMaterial color="#f3d9a6" transparent opacity={0.22} />
        </mesh>
        <Html position={[0, 0, 0.06]} center zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
          <div
            style={{
              color: '#f6e3bd',
              fontSize: 13,
              letterSpacing: 2.8,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
              textShadow: '0 1px 6px rgba(0,0,0,0.85)',
            }}
          >
            {label}
          </div>
        </Html>
      </group>
      {/* a warm spill on the floor under it, so the eye is drawn up the
          corridor even though the floor itself is behind the parapet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.022, 0.3]}>
        <planeGeometry args={[3.2, 2.0]} />
        <meshBasicMaterial color="#8a6a3c" transparent opacity={0.3} />
      </mesh>
    </group>
  );
}

/* The duel room's theme: it plays while a member is inside the room and not
 * anywhere else, so the office keeps its own ambience. Inside is the room's own
 * footprint less a margin, not a radius, because a circle either cuts the
 * corners off or leaks out into the corridor.
 *
 * Entering starts it from the beginning; leaving stops it. Nothing is shown and
 * nothing is decided here - the sound library owns the audio, and the header's
 * Sound button owns whether there is any at all. */
export function DuelMusic({ me, posRef }) {
  const inside = useRef(false);
  const tick = useRef(0);
  useEffect(() => () => musicLeave(), []);
  useFrame(() => {
    tick.current = (tick.current + 1) % 6;
    if (tick.current) return;
    const p = me && posRef && posRef.current ? posRef.current[me.id] : null;
    const inRoom = !!p
      && Math.abs(p.x - DUEL_SPOT.x) < DUEL_ROOM.w / 2 - 0.4
      && Math.abs(p.z - DUEL_SPOT.z) < DUEL_ROOM.d / 2 - 0.4;
    if (inRoom !== inside.current) {
      inside.current = inRoom;
      if (inRoom) musicEnter();
      else musicLeave();
    }
  });
  return null;
}

/* Is this member standing at the table? Sampled every few frames, the same way
 * the table tennis and desk prompts are, because this only drives one button.
 * The invite piece owns the button: it renders it when onNear(true) arrives. */
export function DuelNear({ me, posRef, onNear, radius = 4.5 }) {
  const tick = useRef(0);
  const last = useRef(null);
  const lastIn = useRef(null);
  useFrame(() => {
    tick.current = (tick.current + 1) % 6;
    if (tick.current) return;
    const p = me && posRef && posRef.current ? posRef.current[me.id] : null;
    /* Standing anywhere inside the room counts, not only on one spot near the
     * table: a member eight units off the seat was still standing in the room
     * and was offered nothing. The radius stays for the strip just outside the
     * door, where the seat is still a few steps away. */
    const inRoom = !!p
      && Math.abs(p.x - DUEL_SPOT.x) < DUEL_ROOM.w / 2 - 0.4
      && Math.abs(p.z - DUEL_SPOT.z) < DUEL_ROOM.d / 2 - 0.4;
    const d = p ? Math.hypot(p.x - DUEL_SPOT.x, p.z - DUEL_SPOT.z) : 99;
    const near = inRoom || d < radius;
    if (near !== last.current || inRoom !== lastIn.current) {
      last.current = near;
      lastIn.current = inRoom;
      onNear && onNear(near, inRoom);
    }
  });
  return null;
}

export default DuelRoom;
