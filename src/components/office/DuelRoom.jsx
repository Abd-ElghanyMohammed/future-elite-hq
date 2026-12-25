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
import { Greeter } from './Greeter.jsx';
import { CashCase } from './DuelCodeProps.jsx';
import DuelShack from './DuelShack.jsx';
import { DuelTable, DuelChair } from './DuelTable.jsx';
import { preloadModels } from '../../office/duelModels.js';
import {
  DUEL_DOOR,
  DUEL_ROOM,
  DUEL_SEATS,
  DUEL_SPOT,
  DUEL_TABLE,
  DUEL_TABLES,
  DUEL_WALLS,
  seatAnchor,
  seatsAt,
} from '../../office/duelPlan.js';

export { DUEL_ROOM, DUEL_SEATS, DUEL_SPOT, DUEL_TABLE, DUEL_WALLS, seatAnchor };

const HALF_W = DUEL_ROOM.w / 2;
const HALF_D = DUEL_ROOM.d / 2;

/* What one table is doing: open, or held by whoever is sitting there. */
function tableState(index, slots) {
  const found = (slots || []).find((s) => s.table === index);
  return found || { table: index, open: true, holder: '', playing: false };
}

function plateFor(state) {
  if (!state.open) return state.holder ? `${state.holder}` : 'TAKEN';
  return state.holder ? `OPEN \u00b7 ${state.holder}` : 'OPEN';
}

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
  onGreet = null,
  over = false,
  slots = [],
  items = ['beer', 'cigarettes', 'glass', 'saw', 'pills', 'adrenaline'],
  /* the seat whose chair not to draw: from inside a seat the player is sitting
     in their own chair, and its back and posts fill the bottom of the frame as
     unlit slabs. The other chair stays, because it is the other player's. */
  hideSeat = null,
  /* the greeter at the door, and the plate over his head: from inside a seat he
     is behind the player, and his name is a screen-space label that draws over
     whatever is in front of it, so the swing to a counter had it floating over
     the board. ?nogreeter=1 in the preview proves what he is drawing. */
  hideGreeter = false,
  /* props to leave off the table for the frame, by id: a weapon that is in a
     player's hands must not still be lying on the felt */
  hideProps = null,
}) {
  /* The props are files now. They are fetched a moment after the office has
   * drawn, not during first paint, so the room is furnished by the time anyone
   * has walked over to it - and the code props cover the table until they land,
   * so there is never a hole in it. */
  useEffect(() => {
    /* the room's props are only fetched once somebody is near it - the office
     * turns that on as the member approaches - and this timer is what actually
     * asks for them once it is on. Until then the code props furnish the
     * table, so there is never a hole in it. */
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
      {/* the doorway is cut the full height of the wall, and the skin above it
          was what showed from inside: a bright pale slab over the door, in the
          frame whenever a camera turned back towards it. The wall above the
          door was simply missing, so it is put back at the door's own height. */}
      <Slab p={[0, 2.7, HALF_D]} s={[DUEL_ROOM.door, 1, t]} c="#2a2e35" />
      <mesh position={[0, 2.7, HALF_D + t / 2 + 0.02]}>
        <boxGeometry args={[DUEL_ROOM.door + 0.24, 1, 0.04]} />
        <meshLambertMaterial color="#e3e6ea" />
      </mesh>

      {/* a lamp over every table, the same lamp: three tables under one light
          read as a room with one table and two dark ones */}
      {DUEL_TABLES.map((table) => (
        <group key={`lamp${table.index}`} position={[table.x - DUEL_SPOT.x, 0, table.z - DUEL_SPOT.z]}>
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
          <pointLight
            position={[0, DUEL_TABLE.h + 0.5, 0]}
            intensity={3.2}
            distance={2.4}
            decay={2}
            color="#ffe6c2"
          />
          {/* the plate: open, or taken and by whom */}
          <Html position={[0, 1.62, 0]} center zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
            <div
              style={{
                color: tableState(table.index, slots).open ? '#cfe6c6' : '#f3d9a6',
                fontSize: 11,
                letterSpacing: 2.4,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
                textShadow: '0 1px 6px rgba(0,0,0,0.9)',
              }}
            >
              {plateFor(tableState(table.index, slots))}
            </div>
          </Html>
        </group>
      ))}
      {/* the pool of light the room is built around: a narrow spot on the
          table, so the walls fall away and the props are the only lit thing */}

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

      {/* three tables in a row: two pairs can be playing at once, each pair at
          its own table, and a member walking in can see which are free */}
      {DUEL_TABLES.map((table) => (
        <group key={`table${table.index}`}>
          <DuelTable x={table.x - DUEL_SPOT.x} z={table.z - DUEL_SPOT.z} />
          <group position={[table.x - DUEL_SPOT.x, 0, table.z - DUEL_SPOT.z]}>
            <DuelTableProps items={items} top={DUEL_TABLE.h} hide={hideProps} />
            {over && <CashCase x={DUEL_TABLE.w / 2 + 0.62} z={-0.1} ry={-0.85} />}
          </group>
          {seatsAt(table.index).filter((s) => s.seat !== hideSeat).map((s) => (
            <DuelChair
              key={`${table.index}-${s.seat}`}
              x={s.x - DUEL_SPOT.x}
              z={s.z - DUEL_SPOT.z}
              facing={s.facing}
            />
          ))}
        </group>
      ))}

      {/* the man at the door. Not a member and not a prop of the match: he is
          part of the room, so he is drawn with it in every view of it. */}
      {hideGreeter ? null : <Greeter onOpen={onGreet} />}

      {/* anything a match wants inside the room: figures, props, a shell on the
          table. Local coordinates, with the room's centre at the origin. */}
      {/* the man on the porch: the room draws him, so a briefing that opens
          from the room always has him in it */}
      {children}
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
  /* The building is the way in now: its sign and its porch are the click, and
   * the walk itself is the same one it always was. */
  return <DuelShack onEnter={onEnter} label={label} />;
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
    /* The room's footprint, plus the doorway itself. The way in walks a member
     * to a point just inside the wall, but the walk stops on the door frame
     * before it gets there, and with the footprint alone a member stood at the
     * door of a room that never opened - a dead end with nothing on screen to
     * explain it. Standing in the doorway is standing in the room, so the
     * doorway counts as inside. */
    const inDoorway = !!p
      && Math.abs(p.x - DUEL_SPOT.x) < DUEL_ROOM.door / 2
      && Math.abs(p.z - DUEL_SPOT.z) < DUEL_ROOM.d / 2 + 0.8;
    const inRoom = !!p
      && (inDoorway
        || (Math.abs(p.x - DUEL_SPOT.x) < DUEL_ROOM.w / 2 - 0.4
          && Math.abs(p.z - DUEL_SPOT.z) < DUEL_ROOM.d / 2 - 0.4));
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

export { DuelTable, DuelChair } from './DuelTable.jsx';
