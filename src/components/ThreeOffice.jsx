/*
 * ThreeOffice.jsx — the room.
 *
 * One desk and one character per member, name tags above every head, a rug at
 * the front of the room carrying the department name, and a camera that frames
 * the whole room from the room's own corners rather than from guessed numbers.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Html } from '@react-three/drei';
import * as THREE from 'three';
import Figure from './Figure.jsx';
import { play } from '../lib/sound.js';
import { summonPlaces } from '../lib/summons.js';
import { lookOf } from '../office/look.js';
import { postText, postTitle, postAuthorName } from '../lib/posts.js';
import { toneOf } from '../lib/notes.js';
import LookPanel from './LookPanel.jsx';
import TableTennis, { TtTable, TtLobby, TtBoard, TtWinners, TT_SPOT } from './TableTennis.jsx';
import DeskComputer from './DeskComputer.jsx';
import { sendTt, onTtMessage } from '../lib/ttLink.js';
import { api } from '../lib/api.js';
import { layOut, frameBox, cameraOffset, azimuthFor, DESK_W, DESK_D } from '../office/layout.js';
import {
  BUILDING, CORRIDOR, FLOORS, HALF_D, HALF_W, ROOM_D, ROOM_W, ROOMS as PLAN_ROOMS, WALLS, aisleOf,
} from '../office/plan.js';
import { blocked, route as planRoute, setSeats as setCollisionSeats, step as collideStep } from '../office/collide.js';
import World, { WORLD, ZONES, WorldFoliage, WorldLabels } from '../office/World.jsx';
import { meetingSeats, meetingRoomCentre, ROOMS } from '../lib/meeting.js';
import { uidForMember } from '../lib/voice.js';

const WALL_H = 8.5;
const ELEV = 35 * (Math.PI / 180);
const CAM_R = 34;

// The meeting shot: a three-quarter view from the room's open corner, low
// enough that the seated figures read as people at a table rather than as
// plan-view blobs.
const MEET_AZ = (86 * Math.PI) / 180;
const MEET_EL = (25 * Math.PI) / 180;

// the shortest way round from one heading to another
function shortArc(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const WOOD_A = '#e0c9a6';
const WOOD_B = '#d6bd97';
const WALL = '#f1ece2';
const WALL_BAND = '#e2dbcd';
const SKIRT = '#4a4640';
const CEIL = '#efeae0';
const RUG = '#eae5da';

// Where a member steps out to when their look is being edited: forward of
// their desk into open floor, far enough from every other seat that no desk
// or colleague stands between the camera and the whole figure.
function stageSpot(seat, seats, meId) {
  // The open floor of the member's own room, in front of their desk: far
  // enough from every other chair that no colleague and no desk stands
  // between the camera and the whole figure.
  const room = PLAN_ROOMS[seat && seat.room] || PLAN_ROOMS[0];
  const aisle = aisleOf(room);
  const clear = (x, z) => {
    for (const id in seats) {
      const s = seats[id];
      if (id === meId || !s) continue;
      if (Math.abs(s.x - x) < 1.9 && Math.abs(s.z - z) < 2.7) return false;
    }
    return !blocked(x, z, 0.8);
  };
  const tries = [
    aisle,
    { x: room.x, z: room.z },
    { x: room.x, z: aisle.z + (room.in === 'south' ? -1.4 : 1.4) },
  ];
  for (const spot of tries) {
    if (clear(spot.x, spot.z)) return spot;
  }
  return aisle;
}


// Where the meeting rooms stand, and where their glass has an opening. The
// numbers match the GlassRoom in World.jsx: the opening is centred on the
// room's front and back walls, DOOR_W wide.
const ROOM_DOOR = 2.4;
const MEET_ROOMS = ROOMS.map((r) => ({ x: ZONES.meeting.x + r.x, z: ZONES.meeting.z + r.z, w: r.w, d: r.d }));

function insideRect(x, z, r) {
  return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
}

// does the straight line from a to b pass through the rectangle?
function crosses(a, b, r) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(2, Math.ceil(d / 0.2));
  for (let i = 1; i < n; i += 1) {
    const t = i / n;
    if (insideRect(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, r)) return true;
  }
  return false;
}

// A walk across the office goes out of the door, down the corridor and in
// through the other door; a meeting room is entered through its opening,
// never through the glass.
function routeFor(from, to) {
  const legs = planRoute(from, to);
  for (const r of MEET_ROOMS) {
    const box = { x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.z - r.d / 2, z1: r.z + r.d / 2 };
    const a = insideRect(from.x, from.z, box);
    const b = insideRect(to.x, to.z, box);
    if (a === b) continue;
    const door = { x: r.x, z: r.z - r.d / 2 - 0.35 };
    if (b) legs.splice(Math.max(0, legs.length - 1), 0, door);
    else legs.unshift(door);
  }
  return legs;
}

// Where a member may ask to walk: campus floor outside the building, open
// floor inside it. Walls, desks and chairs are not a destination, and the
// meeting rooms are booked through the meeting flow, so a walk cannot end
// inside one.
function walkable(x, z) {
  if (x < WORLD.x0 + 1.5 || x > WORLD.x1 - 1.5 || z < WORLD.z0 + 1.5 || z > WORLD.z1 - 1.5) return false;
  const m = ZONES.meeting;
  if (Math.abs(x - m.x) < m.w / 2 + 0.8 && Math.abs(z - m.z) < m.d / 2 + 0.8) return false;
  return !blocked(x, z);
}

const SKIN = ['#e8c39e', '#d9a97c', '#b9825a', '#8d5f3f', '#f0d3b6'];
const HAIR = ['#2b2320', '#4a3327', '#171314', '#6b4a2f', '#8a8a8a'];
const SHIRT = ['#4f6fa8', '#7a5c9e', '#3f8a72', '#b4685a', '#546a8c', '#a8823f'];

function pick(list, seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 9973;
  return list[h % list.length];
}

function Floor() {
  const planks = useMemo(() => {
    const out = [];
    const n = 14;
    const d = ROOM_D / n;
    for (let i = 0; i < n; i += 1) {
      out.push({ z: -ROOM_D / 2 + d / 2 + i * d, tone: i % 2 === 0 ? WOOD_A : WOOD_B, d });
    }
    return out;
  }, []);
  return (
    <group>
      {FLOORS.map((f, fi) => (
        <group key={`floor${fi}`} position={[f.x, 0, f.z]}>
          {f.room === null ? (
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[f.w, f.d]} />
              <meshLambertMaterial color={WOOD_B} />
            </mesh>
          ) : (
            planks.map((p, i) => (
              <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, p.z]} receiveShadow>
                <planeGeometry args={[ROOM_W, p.d]} />
                <meshLambertMaterial color={p.tone} />
              </mesh>
            ))
          )}
        </group>
      ))}
      {/* No seam strips: two coplanar layers a hair apart z-fight once the
          camera pulls back, and the fight shows up as long thin lines running
          across the floor. The alternating plank tones already read as boards. */}
    </group>
  );
}

function Walls() {
  return (
    <group>
      {/* Every wall of the building, from the plan: the outer shell, the four
          walls onto the corridor and the door gaps between them. */}
      {WALLS.map((w, i) => {
        // A dollhouse: the walls on the camera's own side are cut down to a
        // parapet, so the rooms behind them can be seen and walked in. The two
        // far sides stay full height, which is what keeps it reading as a room.
        // only the two far outer walls of the building stand full height; every
        // wall nearer the camera is a parapet, so no room is walled off from
        // the view
        const far = w.z1 <= BUILDING.z0 + 0.5 || w.x1 <= BUILDING.x0 + 0.5;
        const mx = (w.x0 + w.x1) / 2;
        const mz = (w.z0 + w.z1) / 2;
        const h = far ? WALL_H : 2.1;
        const near = !far;
        return (
          <mesh key={`w${i}`} position={[mx, h / 2, mz]} castShadow receiveShadow>
            <boxGeometry args={[w.x1 - w.x0, h, w.z1 - w.z0]} />
            <meshLambertMaterial color={near ? WALL_BAND : WALL} />
          </mesh>
        );
      })}
      {/* skirting at the foot of every wall and a crown at the top */}
      {WALLS.map((w, i) => {
        const mx = (w.x0 + w.x1) / 2;
        const mz = (w.z0 + w.z1) / 2;
        if (!(w.z1 <= BUILDING.z0 + 0.5 || w.x1 <= BUILDING.x0 + 0.5)) return null;
        return (
          <mesh key={`s${i}`} position={[mx, 0.28, mz]}>
            <boxGeometry args={[w.x1 - w.x0 + 0.05, 0.56, w.z1 - w.z0 + 0.05]} />
            <meshLambertMaterial color={SKIRT} />
          </mesh>
        );
      })}
      {WALLS.map((w, i) => {
        const mx = (w.x0 + w.x1) / 2;
        const mz = (w.z0 + w.z1) / 2;
        if (!(w.z1 <= BUILDING.z0 + 0.5 || w.x1 <= BUILDING.x0 + 0.5)) return null;
        return (
          <mesh key={`c${i}`} position={[mx, WALL_H - 0.12, mz]}>
            <boxGeometry args={[w.x1 - w.x0 + 0.05, 0.24, w.z1 - w.z0 + 0.05]} />
            <meshLambertMaterial color="#cfc7b5" />
          </mesh>
        );
      })}
      {/* the ceiling faces down: out of the way from above, a ceiling from
          inside the room */}
      <mesh position={[0, WALL_H, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[HALF_W * 2, HALF_D * 2]} />
        <meshLambertMaterial color={CEIL} />
      </mesh>
    </group>
  );
}

function Window({ x }) {
  return (
    <group position={[x, 5.4, -HALF_D + 0.14]}>
      <mesh>
        <planeGeometry args={[4.2, 2.6]} />
        <meshLambertMaterial color="#cfe3ea" />
      </mesh>
      {[
        [0, 1.36, 4.5, 0.14],
        [0, -1.36, 4.5, 0.14],
        [-2.18, 0, 0.14, 2.86],
        [2.18, 0, 0.14, 2.86],
        [0, 0, 0.1, 2.72],
        [0, 0, 4.34, 0.1],
      ].map(([bx, by, bw, bh], i) => (
        <mesh key={i} position={[bx, by, 0.03]}>
          <planeGeometry args={[bw, bh]} />
          <meshBasicMaterial color="#b9b2a2" />
        </mesh>
      ))}
      <group position={[-1.5, -1.62, 0.24]}>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.24, 0.18, 0.4, 8]} />
          <meshLambertMaterial color="#b0704a" />
        </mesh>
        <mesh position={[0, 0.56, 0]}>
          <icosahedronGeometry args={[0.38, 0]} />
          <meshLambertMaterial color="#5d8f57" flatShading />
        </mesh>
      </group>
    </group>
  );
}


/* A prop that is supposed to stand still, checked a few times a second.
 *
 * A mesh whose scale or position picks up a NaN, an infinity or a wild number
 * is not skipped by the renderer: it is drawn as a spike running off the top
 * of the screen. The figures are guarded where they are animated; the decor -
 * the floor lamp posts, the glass mullions, the bookshelves - is not animated
 * at all, so nothing heals it if a transform is ever written badly. This walks
 * the scene four times a second and puts any mesh that has left its real range
 * back inside it.
 */
// every prop in this scene is authored at a scale between 0.05 and 1.25, so
// anything outside this band is a bad value, not a design
const SCALE_MAX = 2;
const SCALE_MIN = 0.05;
const POS_Y_MAX = 20;

function SceneGuard() {
  const { scene } = useThree();
  const last = useRef(-1);
  // instrumentation for the test harness, only when the page is opened with
  // ?trace=1: it lets a test break a prop on purpose and watch it heal
  if (TRACE && typeof window !== 'undefined') window.__scene = scene;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (!(t - last.current > 0.25)) return;
    last.current = t;
    scene.traverse((o) => {
      // groups matter as much as meshes: a prop group scaled up twenty times
      // stretches every part inside it from one point, which reads on screen as
      // a fan of long thin lines running off the top of the frame, and no mesh
      // inside it ever has a bad scale of its own
      if (!o.isMesh && !o.isGroup) return;
      const s = o.scale;
      if (
        !Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.z) ||
        s.x > SCALE_MAX || s.y > SCALE_MAX || s.z > SCALE_MAX ||
        s.x < SCALE_MIN || s.y < SCALE_MIN || s.z < SCALE_MIN
      ) {
        // back to the authored size rather than merely capped: a lamp post
        // stretched twenty times should be a lamp post again, not a shorter spike
        s.set(1, 1, 1);
      }
      const p = o.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || Math.abs(p.y) > POS_Y_MAX) {
        p.set(
          Number.isFinite(p.x) ? p.x : 0,
          Number.isFinite(p.y) ? Math.min(POS_Y_MAX, Math.max(-POS_Y_MAX, p.y)) : 0,
          Number.isFinite(p.z) ? p.z : 0,
        );
      }
    });
  });
  return null;
}


/* The board inside the meeting room: a canvas texture on the wall at the head
 * of the table, beside where the leader stands. Entries arrive from the hidden
 * notes in the team room, so every client draws the same board. */
function MeetingBoard({ entries, room }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 576;
    const g = c.getContext('2d');
    g.fillStyle = '#f7f5ee';
    g.fillRect(0, 0, 1024, 576);
    g.fillStyle = '#1f2a37';
    g.font = 'bold 44px system-ui, -apple-system, Segoe UI, sans-serif';
    g.fillText('MEETING BOARD', 44, 76);
    g.strokeStyle = '#c9c2b0';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(44, 98);
    g.lineTo(980, 98);
    g.stroke();
    const shown = (entries || []).slice(-7);
    if (!shown.length) {
      g.fillStyle = '#9aa3b0';
      g.font = 'italic 34px system-ui, -apple-system, Segoe UI, sans-serif';
      g.fillText('Nothing on the board yet', 44, 164);
    }
    g.font = '34px system-ui, -apple-system, Segoe UI, sans-serif';
    shown.forEach((e, i) => {
      g.fillStyle = '#33404f';
      g.fillText(String(e.text || '').slice(0, 44), 44, 164 + i * 56);
    });
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }, [entries]);
  if (!room) return null;
  return (
    <group position={[room.x - room.w / 2 + 0.14, 0, room.z + 1.9]} rotation={[0, Math.PI / 2, 0]}>
      <mesh position={[0, 2.0, -0.02]}>
        <planeGeometry args={[3.9, 2.25]} />
        <meshLambertMaterial color="#3a4250" />
      </mesh>
      <mesh position={[0, 2.0, 0]}>
        <planeGeometry args={[3.6, 2.0]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Desk({ x, z }) {
  // One cubicle per member: low panels on the back and both sides, open
  // toward the aisle, so sixteen bays read as sixteen bays from above
  // instead of one clump of desks.
  const PART_H = 1.34;
  const PART_T = 0.08;
  const part = (px, pz, sx, sz) => (
    <group key={`p${px}-${pz}`} position={[px, 0, pz]}>
      <mesh position={[0, PART_H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[sx, PART_H, sz]} />
        <meshLambertMaterial color="#cdd7e2" />
      </mesh>
      <mesh position={[0, PART_H + 0.03, 0]}>
        <boxGeometry args={[sx + 0.04, 0.06, sz + 0.04]} />
        <meshLambertMaterial color="#aebac8" />
      </mesh>
    </group>
  );
  return (
    <group position={[x, 0, z]}>
      {part(0, -DESK_D / 2 - 0.34, DESK_W + 0.5, PART_T)}
      {part(-(DESK_W / 2 + 0.29), -0.06, PART_T, DESK_D + 0.62)}
      {part(DESK_W / 2 + 0.29, -0.06, PART_T, DESK_D + 0.62)}
      {/* top */}
      <mesh position={[0, 1.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[DESK_W, 0.12, DESK_D]} />
        <meshLambertMaterial color="#d8cbb6" />
      </mesh>
      {/* legs */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (DESK_W / 2 - 0.16), 0.5, sz * (DESK_D / 2 - 0.16)]} castShadow>
            <boxGeometry args={[0.12, 1.0, 0.12]} />
            <meshLambertMaterial color="#8a8f98" />
          </mesh>
        )),
      )}
      {/* monitor */}
      <group position={[0, 1.08, -0.28]}>
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.5, 0.06, 0.3]} />
          <meshLambertMaterial color="#4a4f58" />
        </mesh>
        <mesh position={[0, 0.62, 0]}>
          <boxGeometry args={[1.5, 0.9, 0.06]} />
          <meshLambertMaterial color="#3b3f47" />
        </mesh>
        <mesh position={[0, 0.62, 0.04]}>
          <planeGeometry args={[1.38, 0.78]} />
          <meshBasicMaterial color="#8fb6d6" />
        </mesh>
      </group>
      {/* keyboard */}
      <mesh position={[0, 1.09, 0.32]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.0, 0.36]} />
        <meshLambertMaterial color="#e9e6df" />
      </mesh>
      {/* chair */}
      <group position={[0, 0, 1.15]}>
        <mesh position={[0, 0.52, 0]} castShadow>
          <boxGeometry args={[1.0, 0.12, 0.9]} />
          <meshLambertMaterial color="#5d6470" />
        </mesh>
        <mesh position={[0, 0.95, 0.42]} castShadow>
          <boxGeometry args={[1.0, 1.0, 0.12]} />
          <meshLambertMaterial color="#5d6470" />
        </mesh>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.5, 6]} />
          <meshLambertMaterial color="#3f434a" />
        </mesh>
      </group>
    </group>
  );
}

/* An invisible sheet over the floor: a click or a tap on the ground is where
 * the member walks to. A drag is the camera moving, so it is not a walk. */
function WalkSurface({ onPick, enabled }) {
  const down = useRef(null);
  useEffect(() => {
    const start = (e) => { down.current = { x: e.clientX, y: e.clientY }; };
    window.addEventListener('pointerdown', start, true);
    return () => window.removeEventListener('pointerdown', start, true);
  }, []);
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.004, 10]}
      onPointerUp={(e) => {
        const d = down.current;
        down.current = null;
        if (typeof window !== 'undefined') {
          window.__fe = window.__fe || {};
          window.__fe.up = (window.__fe.up || 0) + 1;
          window.__fe.upEnabled = enabled;
          window.__fe.upDown = !!d;
          window.__fe.upPoint = { x: e.point && e.point.x, z: e.point && e.point.z };
        }
        if (!enabled || !d) return;
        if (Math.hypot((e.clientX || 0) - d.x, (e.clientY || 0) - d.y) > 9) return;
        onPick({ x: e.point.x, z: e.point.z });
      }}
    >
      <planeGeometry args={[420, 420]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

/* A soft ring where the member is headed, gone once they arrive. */
function WalkMarker({ target }) {
  const ref = useRef();
  useEffect(() => {
    if (!target) return;
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) / 1000;
      if (ref.current) {
        const pulse = 1 + Math.sin(t * 6) * 0.08;
        ref.current.scale.set(pulse, pulse, pulse);
        ref.current.children.forEach((c) => {
          if (c.material) c.material.opacity = Math.max(0, 0.85 - t * 0.5);
        });
      }
      if (t < 1.8) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!target) return null;
  return (
    <group ref={ref} position={[target.x, 0.03, target.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.72, 32]} />
        <meshBasicMaterial color="#60a5fa" transparent opacity={0.85} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.5, 24]} />
        <meshBasicMaterial color="#60a5fa" transparent opacity={0.25} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Character({
  member,
  seat,
  showTag,
  tagScale,
  lift = 0,
  shortTag = false,
  overrideLook,
  onClick,
  offset,
  place,
  faceCamera = false,
  dim = false,
  mic = null,
  level = null,
  posRef = null,
  eyeRef = null,
  lookAt = null,
  hide = false,
  netPos = null,
  netKnown = false,
  netFallback = false,
  netOffline = false,
  seated = true,
  snapNonce = 0,
  onSelfPos = null,
  isSelf = false,
}) {
  const look = useMemo(() => overrideLook || lookOf(member), [member, overrideLook]);
  const ref = useRef();
  const rootRef = useRef();
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);
  const home = useRef({ x: seat.x + (offset ? offset[0] : 0), z: seat.z + 1.15 + (offset ? offset[1] : 0) });
  const walk = useRef({ x: home.current.x, z: home.current.z, yaw: 0, moving: 0, cycle: 0, lastSide: 0, attend: 0 });
  // the spot of whoever is talking right now; kept in a ref so a new object
  // every render does not restart the walk loop
  const lookRef = useRef(null);
  lookRef.current = lookAt;
  const camera = useThree((s) => s.camera);
  const tagRef = useRef();
  const tagElRef = useRef(null);
  const netRef = useRef(null);
  netRef.current = netPos;
  // a member who has been called into a meeting room walks there on their own
  // feet: the room's reported position must not hold them at their desk
  const placeRef = useRef(null);
  placeRef.current = place || null;
  // the tick loop is created once, so anything it reads has to come through a
  // ref: a prop captured at mount would never change again
  const knownRef = useRef(false);
  knownRef.current = netKnown;
  const fallbackRef = useRef(false);
  fallbackRef.current = netFallback;
  const offlineRef = useRef(false);
  offlineRef.current = netOffline;
  const seatedRef = useRef(true);
  seatedRef.current = seated;
  const snapRef = useRef(0);
  snapRef.current = snapNonce;
  const selfSent = useRef(null);

  // the figure and its label live in this group, and the tick moves it: the
  // starting spot is set once here, never re-applied by a render, so a
  // re-render cannot snap the body and its name apart
  useEffect(() => {
    if (rootRef.current) rootRef.current.position.set(home.current.x, 0, home.current.z);
  }, []);

  useEffect(() => {
    let raf;
    let snapped = snapRef.current;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const t = (now - 0) / 1000;
      const st = walk.current;
      // Nothing non-finite may reach a transform. A mesh whose matrix picks up
      // a NaN or an infinity is not skipped by the renderer: it is drawn as a
      // spike running off the screen, which is exactly what a broken frame
      // looks like. One bad value from anywhere upstream would also stick for
      // ever, so each field is repaired here before it is used.
      if (!Number.isFinite(st.x) || !Number.isFinite(st.z)) {
        st.x = home.current.x;
        st.z = home.current.z;
        st.route = null;
        st.destKey = '';
      }
      if (!Number.isFinite(st.yaw)) st.yaw = 0;
      if (!Number.isFinite(st.cycle)) st.cycle = 0;
      if (!Number.isFinite(st.moving)) st.moving = 0;
      if (!Number.isFinite(st.sit)) st.sit = 0;
      if (!Number.isFinite(st.talk)) st.talk = 0;
      if (!Number.isFinite(st.attend)) st.attend = 0;
      // where this member is standing right now, for the look editor: it has to
      // frame them where they are, not where their desk is
      if (posRef) posRef.current[member.id] = { x: st.x, z: st.z };
      // another member's real position, as the room last reported it: glide to
      // it rather than teleport, and never let a stale one erase them
      let net = !isSelf && !placeRef.current ? netRef.current : null;
      // A spot the room reports near the member's own chair is them at their
      // desk, and the figure goes onto the chair itself: the room's coordinates
      // are rounded, and two members on different screen widths get different
      // desk coordinates, so the reported spot is never exactly the chair here.
      // Only a position that has stopped changing counts, so a member walking
      // past their own desk is not pulled back onto it.
      if (net && Number.isFinite(net.x) && Number.isFinite(net.z)) {
        const key = `${net.x}:${net.z}`;
        if (key !== st.netKey) {
          st.netKey = key;
          st.netAt = performance.now();
        }
        const held = performance.now() - (st.netAt || 0);
        const off = Math.hypot(net.x - home.current.x, net.z - home.current.z);
        if (off < 0.9 || (held > 900 && off < 2.2)) {
          net = { x: home.current.x, z: home.current.z, yaw: net.yaw };
        }
      }
      // one place decides whether this figure is on screen: a member whose
      // row has not arrived yet is not drawn at a desk first, and anyone
      // standing in the first-person lens is culled
      const applyVisible = () => {
        if (!ref.current) return;
        const eye = eyeRef && eyeRef.current;
        const near = eye ? Math.hypot(st.x - eye.x, st.z - eye.z) : 99;
        // anyone inside a metre of the lens is culled: a hip or a shoulder
        // filling the screen is the one thing that must never happen
        if (hide || near <= 1.9) { ref.current.visible = false; return; }
        // a remote member is on the floor only while the room reports them;
        // the desk fallback is for a room we cannot read at all
        // three states: live where the room says, not drawn at all while we
        // wait for that first read, and dimmed at their own desk when they are
        // away, so nobody stands frozen where they left
        ref.current.visible = isSelf ? true : !!(knownRef.current || (offlineRef.current && seatedRef.current) || fallbackRef.current);
        // the name tag belongs to the figure: a desk with nobody standing at it
        // must not keep a floating label with their name on it
        if (tagRef.current) tagRef.current.visible = ref.current.visible;
        // the name tag is a DOM overlay, so hiding its group does nothing to
        // it: it has to be hidden on the element itself
        if (tagElRef.current) tagElRef.current.style.visibility = ref.current.visible ? 'visible' : 'hidden';
      };
      if (net && Number.isFinite(net.x) && Number.isFinite(net.z)) {
        st.hadNet = true;
        // A member driven by the room never also runs the local walk: the two
        // fighting for the same character is what shakes a figure on screen.
        // The correction is time-based and stops dead on the target, so it can
        // never overshoot and swing back.
        // first frame back from a hidden tab: land on the target instead of
        // replaying the movement that happened while nothing was animating
        if (snapRef.current !== snapped) {
          snapped = snapRef.current;
          st.x = net.x;
          st.z = net.z;
        }
        const d = Math.hypot(net.x - st.x, net.z - st.z);
        // A centimetre of movement is rounding, not a step. Without this the
        // jitter in a sitting member's reported position kept their figure
        // walking on the spot for ever.
        const STEP_MIN = 0.045;
        let moved = 0;
        if (d > STEP_MIN) {
          // Glide on the frame clock with a fixed time constant, not at a fixed
          // walking speed: two members whose targets land in the same frame
          // reach them at the same moment, instead of the one further away
          // arriving seconds after the other. A long stall closes the gap in a
          // single frame rather than replaying the movement.
          const k = 1 - Math.exp(-dt / 0.11);
          const nx = st.x + (net.x - st.x) * k;
          const nz = st.z + (net.z - st.z) * k;
          moved = Math.hypot(nx - st.x, nz - st.z);
          st.x = nx;
          st.z = nz;
          st.cycle += moved * 11;
        } else {
          st.x = net.x;
          st.z = net.z;
        }
        // The walk is decided by how far the body actually travelled this
        // frame, never by how far it still has to go: a figure that is not
        // moving has to stop walking, whatever the target says.
        const rate = dt > 0.001 ? moved / dt : 0;
        const wantMove = Math.min(1, rate / 2.2);
        st.moving += (wantMove - st.moving) * Math.min(1, dt * 14);
        if (st.moving < 0.02) st.moving = 0;
        if (Number.isFinite(net.yaw)) {
          let dy = net.yaw - st.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          const turn = Math.min(Math.abs(dy), 6 * dt);
          st.yaw += Math.sign(dy) * turn;
        }
        if (posRef) posRef.current[member.id] = { x: st.x, z: st.z };
        if (rootRef.current) {
          rootRef.current.position.x = st.x;
          rootRef.current.position.z = st.z;
          rootRef.current.rotation.y = st.yaw;
        }
        if (tagRef.current) tagRef.current.position.y = -0.5 * st.sit;
        applyVisible();
        if (TRACE) window.__posLog.push({ id: member.id, t: Math.round(performance.now()), x: +st.x.toFixed(3), z: +st.z.toFixed(3), vis: !!ref.current && ref.current.visible, net: 1, mv: +st.moving.toFixed(3), sit: +st.sit.toFixed(2) });
        raf = requestAnimationFrame(tick);
        return;
      }
      // A member the room has stopped reporting must not walk home on screen:
      // everyone else would watch someone who is not there cross the room. Put
      // them on their desk in a single frame and let them stand there.
      if (!isSelf && st.hadNet && !place) {
        st.x = home.current.x;
        st.z = home.current.z;
        st.route = null;
        st.destKey = '';
        st.moving = 0;
      }
      st.hadNet = false;
      const tx = place ? place.x : home.current.x;
      const tz = place ? place.z : home.current.z;
      if (isSelf && typeof window !== 'undefined') {
        window.__fe = window.__fe || {};
        window.__fe.loop = (window.__fe.loop || 0) + 1;
        window.__fe.loopTarget = { x: tx, z: tz };
        window.__fe.loopAt = { x: st.x, z: st.z };
        window.__fe.loopLegs = st.route ? st.route.length : 0;
      }
      // plan the walk once per destination, around the tables and in through
      // the door of a meeting room
      const key = `${tx}:${tz}`;
      if (st.destKey !== key) {
        st.destKey = key;
        st.route = routeFor({ x: st.x, z: st.z }, { x: tx, z: tz });
        st.leg = 0;
      }
      // pace from the trip length, held for the whole walk so a figure never
      // changes speed halfway; the run blend follows the pace, and the stride
      // frequency follows the ground speed, so the legs are never out of step

      let goal = st.route && st.route[st.leg] ? st.route[st.leg] : { x: tx, z: tz };
      const toGoal = Math.hypot(goal.x - st.x, goal.z - st.z);
      if (st.route && st.leg < st.route.length - 1 && toGoal < 0.25) {
        st.leg += 1;
        goal = st.route[st.leg];
      }
      const dx = goal.x - st.x;
      const dz = goal.z - st.z;
      const dist = Math.hypot(dx, dz);
      // a walk that stops making progress - a route pinned behind furniture, a
      // destination that cannot be reached - must not leave the figure walking
      // on the spot for ever: after most of a second with no ground covered it
      // is put on its destination and the route is dropped
      if (st.moving > 0.05 && Math.hypot(st.x - (st.watchX || 0), st.z - (st.watchZ || 0)) > 0.02) {
        st.watchX = st.x;
        st.watchZ = st.z;
        st.watchAt = performance.now();
      }
      if (st.moving > 0.05 && st.watchAt && performance.now() - st.watchAt > 1400) {
        // stuck: drop the route and let it be planned again from where the body
        // actually is. Only a destination on open floor is snapped to, so a
        // figure is never put inside a desk or a wall.
        st.route = null;
        st.leg = 0;
        st.destKey = '';
        st.watchAt = 0;
        if (!blocked(tx, tz)) {
          st.x = tx;
          st.z = tz;
        }
      }
      // a walking pace rather than a slide: ~3 units a second
      if (dist > 0.05) {
        const stepLen = Math.min(dist, 3.1 * dt);
        // a step is tested before it is taken: the body slides along a desk or
        // a wall instead of walking into it, and never leaves the floor
        const taken = collideStep(st.x, st.z, st.x + (dx / dist) * stepLen, st.z + (dz / dist) * stepLen);
        st.x = taken.x;
        st.z = taken.z;
        st.moving = Math.min(1, st.moving + dt * 6);
        st.cycle += dt * 9.5;
        const side = Math.sin(st.cycle) >= 0 ? 1 : -1;
        if (side !== st.lastSide) { if (st.lastSide !== 0) play.step(); st.lastSide = side; }
        if (!faceCamera) st.yaw = Math.atan2(dx, dz);
      } else {
        // stand exactly on the spot: a figure left a few centimetres short keeps
        // "walking" for ever, and a figure that never stops never sits down
        st.x = goal.x;
        st.z = goal.z;
        st.moving = Math.max(0, st.moving - dt * 6);
      }
      // a meeting chair: sit down and face the table once you are close
      // their own desk with nothing else on: sit on the chair and face the desk,
      // so the room never paints anyone standing in front of their seat
      // seated means hips on the chair, so a person has to be settled at their
      // own seat rather than merely standing next to it: the walk is over, and
      // they are on the seat point (their chair) or their home spot
      // standing on the spot is the test, not the walk's own easing: a figure
      // that has arrived is on the chair whether or not the walk has settled
      const onSpot = (p, r) => !!p && Math.hypot(st.x - p.x, st.z - p.z) < r;
      const atHome = !faceCamera && onSpot(home.current, 0.45);
      const atSeat = !faceCamera && place && place.sit && onSpot(place, 0.6);
      const atDesk = atHome && !place;
      const seated = atSeat || atHome;
      const sitWant = seated ? 1 : 0;
      st.sit = (st.sit || 0) + (sitWant - (st.sit || 0)) * Math.min(1, dt * 5);
      if (atDesk) {
        const turn = ((Math.PI - st.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        st.yaw += turn * Math.min(1, dt * 6);
      }
      // in a meeting everyone turns to whoever has the floor; the person
      // talking keeps facing the table
      const spot = lookRef.current;
      const attendWant = spot && seated && st.moving < 0.06 && mic !== 'open' ? 1 : 0;
      st.attend = (st.attend || 0) + (attendWant - (st.attend || 0)) * Math.min(1, dt * 4);
      let wantYaw = seated && place && place.yaw !== undefined ? place.yaw : null;
      if (spot && st.attend > 0.02) {
        const toSpeaker = Math.atan2(spot.x - st.x, spot.z - st.z);
        wantYaw = wantYaw === null ? toSpeaker : wantYaw + shortArc(toSpeaker - wantYaw) * st.attend;
      }
      if (wantYaw !== null) {
        st.yaw += shortArc(wantYaw - st.yaw) * Math.min(1, dt * 6);
      }
      if (faceCamera) {
        const want = Math.atan2(camera.position.x - st.x, camera.position.z - st.z);
        let d = want - st.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        st.yaw += d * Math.min(1, dt * 9);
      }
      if (rootRef.current) {
        rootRef.current.position.x = st.x;
        rootRef.current.position.z = st.z;
        rootRef.current.rotation.y = st.yaw;
      }
      if (isSelf && onSelfPos) {
        const nowMs = performance.now();
        if (!selfSent.current) selfSent.current = { t: 0, x: 0, z: 0, yaw: 0, moving: 0 };
        const S = selfSent.current;
        const moved = Math.hypot(st.x - S.x, st.z - S.z) > 0.06 || Math.abs(st.yaw - S.yaw) > 0.12;
        const wasMoving = S.moving > 0.05;
        const moving = st.moving > 0.05;
        // the first tick always reports: a member who opens the app and does
        // not move is still somewhere, and everyone else has to find him there
        if (S.t === 0 || (moved && nowMs - S.t > 450) || (wasMoving && !moving)) {
          selfSent.current = { t: nowMs, x: st.x, z: st.z, yaw: st.yaw, moving: st.moving };
          onSelfPos({ x: +st.x.toFixed(2), z: +st.z.toFixed(2), yaw: +st.yaw.toFixed(3) });
        }
      }
      // a seated person is half a metre lower, so their tag comes down with them
      if (tagRef.current) tagRef.current.position.y = -0.5 * st.sit;
      // an open microphone shows as a moving mouth and bars over the head
      // with live audio the mouth follows the real volume; without it the
      // mouth is an indicator, and the panel says so
      const talkWant = mic !== 'open'
        ? 0
        : level !== null
          ? Math.min(1, level / 45)
          : Math.max(0, Math.sin(t * 6.4 + phase)) * (0.55 + 0.45 * Math.sin(t * 1.7 + phase));
      st.talk = (st.talk || 0) + (talkWant - (st.talk || 0)) * Math.min(1, dt * 10);
      // anyone standing inside the first-person lens is culled: a hood or a
      // shoulder across the camera is the one thing that must never happen
      applyVisible();
      if (ref.current) {
        // breathing at rest, a brisker step while walking
        const bob = st.moving > 0.05 ? Math.abs(Math.sin(st.cycle)) * 0.07 * st.moving : Math.abs(Math.sin(t * 1.6 + phase)) * 0.012;
        ref.current.position.y = bob;
        ref.current.rotation.z = Math.sin(t * 1.1 + phase) * 0.012 * (1 - st.moving);
        ref.current.rotation.x = st.moving * 0.045;
      }
      if (TRACE) window.__posLog.push({ id: member.id, t: Math.round(performance.now()), x: +st.x.toFixed(3), z: +st.z.toFixed(3), vis: !!ref.current && ref.current.visible, net: 0, });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, place && place.x, place && place.z, faceCamera, camera, mic, level]);

  // in first person the member's own body must not be in the shot at all
  if (hide) return null;

  return (
    <group
      ref={rootRef}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}
      onPointerOver={onClick ? () => { document.body.style.cursor = 'pointer'; } : undefined}
      onPointerOut={onClick ? () => { document.body.style.cursor = ''; } : undefined}
    >
      <group ref={ref} visible={!hide}>
        <Figure look={look} anim={walk} dim={dim} explain={!!(place && place.explain)} />
      </group>
      <group ref={tagRef}>
        {/* the tag rides with the figure: a desk with nobody standing at it
            must not keep a floating label with their name on it */}
        {/* a figure on the floor always carries its name: the label used to wait
            for the room's position read, so a member who was online but not yet
            reported stood there nameless */}
        {showTag && <NameTag member={member} scale={tagScale} lift={lift} short={shortTag} innerRef={tagElRef} />}
        {mic === 'open' && (isSelf || netKnown || netOffline || netFallback) && <MicBadge state={mic} level={level} />}
      </group>
    </group>
  );
}

// Name tags are fixed-size DOM pills laid over a 3D scene: at a zoomed-out
// camera two neighbours' pills land on top of each other and one name becomes
// unreadable, and a pill near the edge is cut mid-word. A few times a second
// every pill is measured, lifted clear of the ones already placed, and slid
// back inside the viewport. The text is never shortened or scaled down.
const TAG_EDGE = 8;
function spreadTags() {
  if (typeof document === 'undefined') return;
  const els = Array.from(document.querySelectorAll('.name-tag'));
  if (!els.length) return;
  const vw = window.innerWidth || 0;
  if (!vw) return;
  els.forEach((el) => { el.style.translate = ''; });
  const boxes = els.map((el) => ({ el, r: el.getBoundingClientRect() }));
  boxes.sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
  const placed = [];
  boxes.forEach(({ el, r }) => {
    let dx = 0;
    if (r.left < TAG_EDGE) dx = TAG_EDGE - r.left;
    else if (r.right > vw - TAG_EDGE) dx = vw - TAG_EDGE - r.right;
    let dy = 0;
    // lift clear of every pill already placed, not just the first one it
    // touches: on a phone all sixteen sit inside a few hundred pixels and the
    // old single-hit pass left rows of four stacked on each other
    for (let guard = 0; guard < els.length + 6; guard += 1) {
      // a two-pixel margin: pills that merely touch still read as one run of
      // text, so they are separated the same way as pills that overlap
      const box = { l: r.left + dx - 3, r: r.right + dx + 3, t: r.top + dy - 3, b: r.bottom + dy + 3 };
      let top = null;
      for (const p of placed) {
        if (box.l < p.r && p.l < box.r && box.t < p.b && p.t < box.b && (top === null || p.t < top)) top = p.t;
      }
      if (top === null) break;
      dy -= box.b - top + 4;
    }
    placed.push({ l: r.left + dx, r: r.right + dx, t: r.top + dy, b: r.bottom + dy });
    if (dx || dy) el.style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
  });
}

/* only an open microphone carries a marker. A muted member has no badge and no
 * name tag, by the owner's rule, so a room of fifteen muted people reads as
 * people and not as fifteen red crosses. */
function MicBadge({ state, level = null }) {
  return (
    <Html position={[0, 3.02, 0]} center zIndexRange={[21, 0]} style={{ pointerEvents: 'none' }}>
      <div className={`mic-badge${state === 'open' ? ' on' : ''}`}>
        {state === 'open' ? (
          <span className={`mic-bars${state === 'open' && level !== null ? ' live' : ''}`}>
            {(() => {
              const live = state === 'open' && level !== null;
              const h = live ? Math.max(0.08, Math.min(1, level / 60)) : 1;
              const hs = [0.6, 1, 0.8, 0.5];
              return hs.map((k, i) => <i key={i} style={live ? { height: 10 * h * k + 2 } : undefined} />);
            })()}
          </span>
        ) : (
          <span className="mic-off" aria-label="muted">
            ✕
          </span>
        )}
      </div>
    </Html>
  );
}

function NameTag({ member, scale, lift = 0, short = false, innerRef = null }) {
  return (
    <Html position={[0, 2.5 + lift, 0]} center distanceFactor={undefined} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div
        ref={innerRef}
        className="name-tag"
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'center bottom',
          background: 'rgba(255,255,255,0.96)',
          color: '#20242c',
          borderRadius: 999,
          padding: '3px 10px',
          fontSize: 13,
          fontWeight: 600,
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
          boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
          border: '1px solid rgba(0,0,0,0.06)',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        }}
      >
        {short ? String(member.display_name).split(' ')[0] : member.display_name}
      </div>
    </Html>
  );
}

function RoomRug({ room }) {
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

/* The department name on the corridor floor: the one spot every room walks
 * past, so it belongs to the whole team rather than to one room. */
function DepartmentLabel({ department, tagScale }) {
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


const BOOK_COLORS = ['#7c5c46', '#3f5d7a', '#6d7f5a', '#8a4b46', '#4d4a6b', '#a8763f', '#2f4f4f'];

function Bookshelf({ x, z, rotY = 0 }) {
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

function FloorLamp({ x, z }) {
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

function SideTable({ x, z }) {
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

/*
 * BoardWall — the team board on the back wall.
 *
 * It is the way into the posts now, so it has to read as a board and not as
 * scenery: a framed panel with real text on it, the newest post when there is
 * one, and the unread count sitting on the board itself.
 */
const BOARD_W = 8.6;
const BOARD_H = 4.4;
const BOARD_Y = 2.9;
/* The board stands in the plaza between the office and the cafe, facing the
 * building: open floor in front of it, no walkway behind it, and the lounge
 * next to it. It used to hang on the corridor wall, where it was in everybody's
 * way and nobody could stand back far enough to read it. */
const BOARD_X = 24.5;
const BOARD_Z = 0;
const BOARD_STAND = { x: 21.2, z: 0 };
const BOARD_READ_FROM = { x: 20.5, z: 0 };
const BOARD_LOOK = { x: BOARD_X - 0.1, y: BOARD_Y - 0.1, z: BOARD_Z };
const BOARD_CW = 1024;
const BOARD_CH = 524;

/* Where the pinned notes sit on the board, in canvas pixels. The same maths
   draws them and answers which note a tap landed on, so they cannot drift
   apart. A phone shows the two newest and says how many more there are; a
   wide frame shows six. */
const NOTE_PAPER = ['#fffdf4', '#f6fbf4', '#fff7ec', '#f7f9ff', '#fdf6f9', '#f5fbfb'];
function boardNoteLayout(count, w, h, small) {
  const max = small ? 1 : 6;
  const n = Math.max(0, Math.min(count, max));
  if (!n) return [];
  const cols = small ? 1 : 3;
  const rows = Math.max(1, Math.ceil(n / cols));
  const pad = small ? 34 : 40;
  const top = small ? 120 : 112;
  // notes overlap: a board of pinned paper, not a table of rows
  const gapX = small ? 0 : -16;
  const gapY = small ? 0 : -14;
  const cw = (w - pad * 2 - gapX * (cols - 1)) / cols;
  const ch = (h - top - pad - gapY * (rows - 1)) / rows;
  const TILT = [-0.045, 0.035, -0.028, 0.05, -0.038, 0.022];
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    out.push({ i, x: pad + c * (cw + gapX), y: top + r * (ch + gapY), w: cw, h: ch, rot: TILT[i % TILT.length] });
  }
  return out;
}

function drawBoard(ctx, w, h, { unread, posts, reading, index, wide, small }) {
  ctx.clearRect(0, 0, w, h);
  // frame, then paper
  ctx.fillStyle = '#c9ced0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fbfcfb';
  ctx.fillRect(10, 10, w - 20, h - 20);
  const list = posts || [];
  const post = reading && list[index] ? list[index] : list[0];
  if (reading) {
    // reading up close: one post on a card, big enough to read from where the
    // member stands on a phone, with the rest of the board left plain
    // a wide frame shows the whole board, so the card has to be bigger to stay
    // the same size on screen
    const cardW = wide ? 700 : 356;
    const k = Math.min(cardW / 356, 1.3);
    const cardX = (w - cardW) / 2;
    const rtone = toneOf(post);
    ctx.fillStyle = rtone.edge;
    ctx.fillRect(cardX, 40, cardW, h - 80);
    ctx.fillStyle = rtone.paper;
    ctx.fillRect(cardX + 10, 52, cardW - 20, h - 104);
    // the tone, spelled out: the colour is never the only thing carrying it
    ctx.fillStyle = rtone.chip;
    ctx.fillRect(cardX + 22, 64, 132 * k, 30 * k);
    ctx.fillStyle = rtone.chipText;
    ctx.font = `700 ${Math.round(17 * k)}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(rtone.label, cardX + 22 + (132 * k) / 2, 64 + 21 * k);
    ctx.textAlign = 'left';
    const inner = cardX + 34 * k;
    const wrap = cardW - 68 * k;
    const lines = (postText(post) || 'Nothing on the board yet.').split('\n');
    const draw = (text, x, y, width, font, color, step) => {
      ctx.font = font;
      ctx.fillStyle = color;
      let ly = y;
      let line = '';
      for (const word of String(text).split(/\s+/)) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > width) {
          ctx.fillText(line, x, ly);
          ly += step;
          line = word;
        } else line = test;
      }
      if (line) { ctx.fillText(line, x, ly); ly += step; }
      return ly;
    };
    let ty = draw(lines[0] || '', inner, 132 + 18 * k, wrap, `bold ${Math.round(30 * k)}px system-ui, -apple-system, Segoe UI, sans-serif`, rtone.ink, 40 * k);
    ty += 6;
    if (lines.length > 1) {
      draw(lines.slice(1).join(' '), inner, ty + 22 * k, wrap, `${Math.round(25 * k)}px system-ui, -apple-system, Segoe UI, sans-serif`, '#3b4757', 34 * k);
    }
    ctx.fillStyle = '#8b95a7';
    ctx.font = '600 20px system-ui, -apple-system, Segoe UI, sans-serif';
    const who = postAuthorName(post);
    ctx.fillText([who, list.length > 1 ? `${index + 1} / ${list.length}` : ''].filter(Boolean).join('  ·  '), inner, h - 96);
    if (unread > 0) {
      ctx.beginPath();
      ctx.arc(w - 92, 92, 46, 0, Math.PI * 2);
      ctx.fillStyle = '#e5484d';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 52px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(unread > 9 ? '9+' : String(unread), w - 92, 94);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    return;
  }
  // The room view: the posts hang on the board as pinned notes. On a phone the
  // whole office is on screen and the board is only about 185px wide, so the
  // notes are few and their type is sized for that; a laptop shows six.
  const T = small
    ? { pad: 34, head: 42, count: 24, title: 78, who: 26, badgeR: 40, badgeN: 46, pin: 10, line: 88 }
    : { pad: 44, head: 40, count: 20, title: 32, who: 19, badgeR: 40, badgeN: 44, pin: 7, line: 38 };
  const wrapText = (text, x, y, width, font, color, step, maxLines, bottom) => {
    ctx.font = font;
    ctx.fillStyle = color;
    let line = '';
    let ly = y;
    let used = 0;
    for (const word of String(text).split(/\s+/)) {
      if (!word) continue;
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > width) {
        ctx.fillText(line, x, ly);
        used += 1;
        ly += step;
        line = word;
        if (used >= maxLines || ly > bottom) return ly;
      } else line = test;
    }
    if (line) { ctx.fillText(line, x, ly); ly += step; }
    return ly;
  };
  ctx.fillStyle = '#111827';
  ctx.font = `bold ${T.head}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.fillText('TEAM BOARD', T.pad, T.pad + T.head);
  const notes = boardNoteLayout(list.length, w, h, small);
  const extra = Math.max(0, list.length - notes.length);
  ctx.fillStyle = '#8b95a7';
  ctx.font = `600 ${T.count}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(
    [list.length === 1 ? '1 POST' : `${list.length} POSTS`, extra > 0 ? `+${extra} MORE` : ''].filter(Boolean).join('  ·  '),
    w - T.pad - T.badgeR * 2 - 12,
    T.pad + T.head,
  );
  ctx.textAlign = 'left';
  if (!notes.length) {
    // The empty state is one line, so it is measured against the board's inner
    // width and shrunk until it fits, then centred: on a narrow phone board it
    // used to run into the frame with no margin at all on the right.
    const msg = 'Nothing on the board yet.';
    const room = Math.max(40, w - T.pad * 2);
    let size = T.title;
    const font = (px) => `${px}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.font = font(size);
    while (size > 11 && ctx.measureText(msg).width > room) {
      size -= 1;
      ctx.font = font(size);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText(msg, w / 2, h * 0.55);
    ctx.textAlign = 'left';
  }
  notes.forEach((n) => {
    const post = list[n.i] || {};
    const tone = toneOf(post);
    // A sticky note: a square of paper, pinned, turned a degree or two off
    // square, overlapping its neighbour the way notes really sit on a board.
    // The colour is the message, so it is a band right across the top where it
    // reads at a glance from the map, and the word is there as well so the
    // colour is never the only thing carrying it.
    ctx.save();
    ctx.translate(n.x + n.w / 2, n.y + n.h / 2);
    ctx.rotate(n.rot || 0);
    const left = -n.w / 2;
    const top = -n.h / 2;
    const bandH = small ? 40 : 26;
    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 7;
    // the note itself is the colour: green, yellow or red paper, so the board
    // reads at a glance from the far side of the map
    ctx.fillStyle = tone.edge;
    ctx.fillRect(left, top, n.w, n.h);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(left, top + bandH, n.w, 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${small ? 21 : 13}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(tone.label, 0, top + bandH - (small ? 13 : 8));
    ctx.textAlign = 'left';
    // the pin, just under the band
    ctx.beginPath();
    ctx.arc(0, top + bandH + (small ? 20 : 15), T.pin, 0, Math.PI * 2);
    ctx.fillStyle = n.i === 0 && unread > 0 ? '#e5484d' : '#9aa4b2';
    ctx.fill();
    const title = postTitle(post) || 'Untitled note';
    const who = postAuthorName(post);
    const footY = top + n.h - (small ? 18 : 14);
    const titleBottom = small ? footY : footY - T.who * 1.7;
    wrapText(
      title,
      left + (small ? 22 : 18),
      top + bandH + (small ? 56 : 42),
      n.w - (small ? 44 : 36),
      `bold ${T.title}px system-ui, -apple-system, Segoe UI, sans-serif`,
      tone.ink,
      T.line,
      small ? 3 : 3,
      titleBottom,
    );
    if (who) {
      ctx.fillStyle = tone.ink;
      ctx.globalAlpha = 0.75;
      ctx.font = `600 ${T.who}px system-ui, -apple-system, Segoe UI, sans-serif`;
      ctx.fillText(String(who).slice(0, 26), left + (small ? 22 : 18), footY);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  });

  if (unread > 0) {
    const cx = w - T.pad - T.badgeR;
    const cy = T.pad + T.badgeR;
    ctx.beginPath();
    ctx.arc(cx, cy, T.badgeR, 0, Math.PI * 2);
    ctx.fillStyle = '#e5484d';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${T.badgeN}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unread > 9 ? '9+' : String(unread), cx, cy + 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
}

function Whiteboard({ x, z, rotY, unread = 0, posts = [], reading = false, index = 0, wide = false, small = false, onPick, pickable = false }) {
  const canvas = useMemo(() => (typeof document === 'undefined' ? null : document.createElement('canvas')), []);
  const tex = useMemo(() => (canvas ? new THREE.CanvasTexture(canvas) : null), [canvas]);
  useMemo(() => {
    if (!canvas || !tex) return;
    canvas.width = BOARD_CW;
    canvas.height = BOARD_CH;
    drawBoard(canvas.getContext('2d'), BOARD_CW, BOARD_CH, { unread, posts, reading, index, wide, small });
    tex.needsUpdate = true;
  }, [canvas, tex, unread, posts, reading, index, wide, small]);
  return (
    <group position={[x, BOARD_Y, z]} rotation={[0, rotY, 0]}>
      {/* double sided: the board stands free in the plaza, so the map camera
          is behind it half the time and a one-sided panel would show as a
          blank grey rectangle from the default view */}
      <mesh>
        <planeGeometry args={[BOARD_W + 0.24, BOARD_H + 0.24]} />
        <meshLambertMaterial color="#3d4657" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.03]}>
        <planeGeometry args={[BOARD_W, BOARD_H]} />
        {tex ? <meshBasicMaterial map={tex} toneMapped={false} /> : <meshBasicMaterial color="#f2f4f3" />}
      </mesh>
      {/* the same notes on the back of the board: it stands free, so the map
          camera looks at either face depending on where the member is */}
      <mesh position={[0, 0, -0.03]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[BOARD_W, BOARD_H]} />
        {tex ? <meshBasicMaterial map={tex} toneMapped={false} /> : <meshBasicMaterial color="#f2f4f3" />}
      </mesh>
      {/* The notes are real buttons laid over the board's face, not a raycast
          against the panel: a tap on paper has to be a tap on a button. Only
          while he is at the wall, so it never eats a tap meant for walking. */}
      {pickable && onPick && !reading && (posts || []).length > 0 ? (
        <Html
          position={[-BOARD_W / 2, BOARD_H / 2, 0.07]}
          transform
          scale={BOARD_W / BOARD_CW}
          zIndexRange={[24, 24]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="board-note-layer" style={{ width: BOARD_CW, height: BOARD_CH }}>
            {boardNoteLayout((posts || []).length, BOARD_CW, BOARD_CH, small).map((n) => (
              <button
                key={n.i}
                type="button"
                className="board-note-hit"
                style={{ left: n.x, top: n.y, width: n.w, height: n.h }}
                onClick={() => onPick(n.i)}
                aria-label={`Open note ${n.i + 1}`}
              />
            ))}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

/*
 * FirstPerson — the member's own eyes.
 *
 * In a meeting the office view can only ever show backs. This puts a
 * perspective camera at the member's head, turns it towards whoever has the
 * floor, and lets a drag look around. The office camera is kept aside and put
 * back untouched when the view closes, so nothing about the normal room changes.
 */
function FirstPerson({ active, me, posRef, seat, place, spot, seated, controlsRef, from, lookAtPoint, eyeRef }) {
  const set = useThree((s) => s.set);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const ortho = useRef(null);
  const cam = useRef(null);
  const look = useRef({ yaw: 0, pitch: -0.1, drag: false, lx: 0, ly: 0, init: false });

  const parked = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    if (camera && camera.isOrthographicCamera) {
      ortho.current = camera;
      // remember exactly where the office camera was standing, so the way back
      // is the same frame it left: no travelling through the room
      parked.current = {
        pos: camera.position.clone(),
        zoom: camera.zoom,
        target: controlsRef && controlsRef.current ? controlsRef.current.target.clone() : null,
      };
    }
    // a near plane of 18cm: nothing of a body can smear across the lens
    const c = new THREE.PerspectiveCamera(62, (size.width || 1) / (size.height || 1), 0.18, 400);
    cam.current = c;
    look.current.init = false;
    set({ camera: c });
    const el = gl.domElement;
    const down = (e) => {
      look.current.drag = true;
      look.current.lx = e.clientX;
      look.current.ly = e.clientY;
    };
    const up = () => {
      look.current.drag = false;
    };
    const move = (e) => {
      if (!look.current.drag) return;
      look.current.yaw -= (e.clientX - look.current.lx) * 0.005;
      look.current.pitch = Math.max(-0.75, Math.min(0.55, look.current.pitch - (e.clientY - look.current.ly) * 0.004));
      look.current.lx = e.clientX;
      look.current.ly = e.clientY;
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointermove', move);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointermove', move);
      cam.current = null;
      if (eyeRef) eyeRef.current = null;
      const back = parked.current;
      parked.current = null;
      if (ortho.current) {
        if (back) {
          ortho.current.position.copy(back.pos);
          ortho.current.zoom = back.zoom;
          ortho.current.updateProjectionMatrix();
          ortho.current.updateMatrixWorld();
          const c = controlsRef && controlsRef.current;
          if (c && back.target) { c.target.copy(back.target); c.update(); }
        }
        set({ camera: ortho.current });
      }
    };
  }, [active, gl, set, camera, size.width, size.height]);

  useFrame(() => {
    const c = cam.current;
    if (!c) return;
    const here = from || (me && posRef.current[me.id]) || place || seat;
    if (!here) return;
    const L = look.current;
    // sit up at the table edge rather than back in the chair: the person with
    // the floor should read as someone across the table, not a speck
    let ex = here.x;
    let ez = here.z;
    if (spot) {
      const dx = spot.x - here.x;
      const dz = spot.z - here.z;
      const d = Math.hypot(dx, dz) || 1;
      const step = Math.min(0.3, Math.max(0, d - 1.9));
      ex += (dx / d) * step;
      ez += (dz / d) * step;
    }
    // in a meeting chair the eyes sit lower; standing at a desk they are at
    // standing height, which is what makes the view read as first person
    const eyeY = from ? from.y : spot ? 1.42 : 1.58;
    // a chair sits inside the desk furniture: step the eyes clear of it so the
    // view is not a grey panel a hand's width from the lens
    if (!from && seated) {
      const dx = 0 - ex;
      const dz = 0 - ez;
      const dd = Math.hypot(dx, dz) || 1;
      // far enough back that the whole screen is in frame with some desk around
      // it: he is reading tasks on it, not inspecting one pixel
      ex += (dx / dd) * 0.85;
      ez += (dz / dd) * 0.85;
    }
    c.position.set(ex, eyeY, ez);
    // tell the figures where the lens is, so whoever is closer than a shoulder
    // width steps out of the shot instead of filling it with a hood
    if (eyeRef) eyeRef.current = { x: ex, y: eyeY, z: ez };
    if (TRACE) window.__cam = { x: +ex.toFixed(2), y: +eyeY.toFixed(2), z: +ez.toFixed(2), yaw: +look.current.yaw.toFixed(2) };
    if (lookAtPoint) {
      // reading the board: stand where the member is and face the panel
      const wantYaw = Math.atan2(lookAtPoint.x - ex, lookAtPoint.z - ez);
      const flat = Math.hypot(lookAtPoint.x - ex, lookAtPoint.z - ez) || 1;
      const wantPitch = Math.atan2(lookAtPoint.y - eyeY, flat);
      if (!L.init) {
        L.yaw = wantYaw;
        L.pitch = wantPitch;
        L.init = true;
      } else if (!L.drag) {
        let d = wantYaw - L.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        L.yaw += d * 0.12;
        L.pitch += (wantPitch - L.pitch) * 0.12;
      }
    } else if (!L.init) {
      if (seated) {
        // sitting at his own desk: the screen in front of him is the point of
        // sitting down, so the eyes open on the desk rather than on the room
        L.yaw = Math.PI;
        L.pitch = -0.12;
      } else {
        // nobody drags to look around at first: face the middle of the room, not
        // whatever wall happens to be in front of the chair
        L.yaw = Math.atan2(0 - ex, 0 - ez);
        L.pitch = -0.04;
      }
      L.init = true;
    }
    if (spot) {
      const wantYaw = Math.atan2(spot.x - ex, spot.z - ez);
      if (!L.init) {
        L.yaw = wantYaw;
        L.pitch = -0.02;
        L.init = true;
      } else if (!L.drag) {
        // keep the speaker in front of the member without snapping the view
        let d = wantYaw - L.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        L.yaw += d * 0.05;
        L.pitch += (-0.02 - L.pitch) * 0.05;
      }
    }
    const cp = Math.cos(L.pitch);
    c.lookAt(
      c.position.x + Math.sin(L.yaw) * cp,
      c.position.y + Math.sin(L.pitch),
      c.position.z + Math.cos(L.yaw) * cp,
    );
    const aspect = (size.width || 1) / (size.height || 1);
    if (Math.abs(c.aspect - aspect) > 0.001) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
  });
  return null;
}

/*
 * BoardNear — is the member standing close enough to read the board? Sampled
 * every few frames rather than every frame: this only drives one button.
 */
function BoardNear({ me, seat, posRef, onNear }) {
  const tick = useRef(0);
  useFrame(() => {
    tick.current = (tick.current + 1) % 6;
    if (tick.current) return;
    const p = me && posRef.current[me.id];
    // The board hangs on the back wall and the last row of desks stands right
    // under it, so a plain radius round the wall reached people sitting at
    // their own desks and showed the button from a seat. Near the board now
    // means: in the strip along the back wall, and not sitting at your own desk.
    const home = seat ? { x: seat.x, z: seat.z + 1.15 } : null;
    const atOwnDesk = p && home ? Math.hypot(p.x - home.x, p.z - home.z) < 0.9 : false;
    const near = !!p && !atOwnDesk && Math.abs(p.x - BOARD_STAND.x) < 3.4 && Math.abs(p.z - BOARD_STAND.z) < 5;
    onNear(near);
  });
  return null;
}

/*
 * DeskNear — the same rule as the board, for the member's own chair: near your
 * desk and not already in the chair, the app offers to sit you down.
 */
/*
 * TtNear — is the member standing at the table? Sampled every few frames, the
 * same way the desk and the board are, because this only drives one button.
 */
function TtNear({ me, posRef, onNear }) {
  const tick = useRef(0);
  useFrame(() => {
    tick.current = (tick.current + 1) % 6;
    if (tick.current) return;
    const p = me && posRef.current[me.id];
    const d = p ? Math.hypot(p.x - TT_SPOT.x, p.z - TT_SPOT.z) : 99;
    onNear(d < 3.4);
  });
  return null;
}

function DeskNear({ me, seat, posRef, onNear, fallback }) {
  const tick = useRef(0);
  useFrame(() => {
    tick.current = (tick.current + 1) % 6;
    if (tick.current) return;
    // his own position comes from the figures when they are running, and from
    // where he has walked to when they are not yet: a member whose socket has
    // not connected is still standing at his desk, and the prompt has to know it
    const p = me && (posRef.current[me.id] || fallback);
    const home = seat ? { x: seat.x, z: seat.z + 1.15 } : null;
    const d = p && home ? Math.hypot(p.x - home.x, p.z - home.z) : 99;
    onNear(d < 2.4);
  });
  return null;
}

function CameraRig({ view, focus, meet, resetToken, controlsRef, span, crowdedRoom, editFocus, posRef, fitToken }) {
  const { camera, size } = useThree();
  const want = useRef({ target: new THREE.Vector3(0, 1.2, 0), zoom: 30, pos: null });
  const animating = useRef(false);
  const lastKey = useRef('');
  const savedCam = useRef(null);
  const meetSaved = useRef(null);
  // true while the office camera is put aside for the member's own eyes
  const wasAway = useRef(false);

  useEffect(() => {
    if (editFocus) return;
    // the office camera is not the one in use while the member is in their own
    // eyes; leave it exactly as it is for the way back
    if (camera && !camera.isOrthographicCamera) { wasAway.current = true; return; }
    // A meeting is running: move in on its table and hold that shot.
    if (meet) {
      if (!meetSaved.current) {
        meetSaved.current = {
          pos: camera.position.clone(),
          target: controlsRef.current ? controlsRef.current.target.clone() : new THREE.Vector3(),
          zoom: camera.zoom,
        };
      }
      // The shot is the whole table, the board at its head and the leader
      // standing in front of it, seen from just outside the room. The roster
      // panel covers the right of the window, so the fit uses the width left
      // of it and the target is nudged that way; otherwise the near end of the
      // table lands under the panel.
      const PANEL = 380;
      const box = {
        x0: meet.x - 6.9, x1: meet.x + 5.7,
        y0: 0.5, y1: 3.2,
        z0: meet.z - 3.4, z1: meet.z + 4.2,
      };
      const fit = frameBox(Math.max(320, size.width - PANEL), size.height, box, 0.4, MEET_AZ, MEET_EL);
      const nudge = PANEL / 2 / fit.zoom;
      want.current.target.set(
        (box.x0 + box.x1) / 2 + Math.cos(MEET_AZ) * nudge,
        (box.y0 + box.y1) / 2,
        (box.z0 + box.z1) / 2 - Math.sin(MEET_AZ) * nudge,
      );
      const o = cameraOffset(70, MEET_AZ, MEET_EL);
      want.current.zoom = fit.zoom;
      want.current.pos = new THREE.Vector3(
        want.current.target.x + o[0],
        want.current.target.y + o[1],
        want.current.target.z + o[2],
      );
      const c1 = controlsRef.current;
      if (wasAway.current && c1) {
        // back from first person: the office camera sat out the whole visit, so
        // put it straight on the shot rather than flying in from where it was
        c1.target.copy(want.current.target);
        camera.position.copy(want.current.pos);
        camera.zoom = want.current.zoom;
        camera.updateProjectionMatrix();
        c1.update();
        animating.current = false;
      } else {
        // fly in over the walls: a straight line from the wide view to the
        // table goes through the building, so the flight lifts over it
        want.current.path = {
          from: camera.position.clone(),
          to: want.current.pos.clone(),
          t0: (typeof performance !== 'undefined' ? performance.now() : Date.now()),
          dur: 1500,
        };
        animating.current = true;
      }
      wasAway.current = false;
      return;
    }
    // the meeting is over: hand the room back the way the member left it
    if (meetSaved.current) {
      const s = meetSaved.current;
      meetSaved.current = null;
      want.current.pos = s.pos.clone();
      want.current.target.copy(s.target);
      want.current.zoom = s.zoom;
      animating.current = true;
      return;
    }
    let box;
    const phone = size.width < 520;
    // a phone frames the room itself in both views: the whole campus shrunk to
    // fit a narrow screen leaves the top of the screen as empty sky
    if (view === 'world') {
      box = { x0: WORLD.x0, x1: WORLD.x1, z0: WORLD.z0, z1: WORLD.z1, y0: 0, y1: 4 };
      if (phone) {
        // The campus captions are painted across the floor and run well past
        // the plates: the longest one is about 56 world units wide, far wider
        // than the court it names. The frame is widened past the paint, not to
        // the slab, so a caption always ends with margin inside the frame.
        const m = 3;
        box = { x0: box.x0 - m, x1: box.x1 + m, z0: box.z0 - m, z1: box.z1 + m, y0: 0, y1: 4 };
      }
    } else if (phone) {
      // A phone frames the occupied desks, not the empty room around them, and
      // it has to hold everyone standing in the room as well: a figure framed
      // out of the picture is a member the team cannot see. The margin carries
      // the name tag, which is wider than the body.
      let x0 = -(span.w / 2 + 2.6);
      let x1 = span.w / 2 + 2.6;
      let z0 = -(span.d / 2 + 3.2);
      let z1 = span.d / 2 + 3.2;
      const here = (posRef && posRef.current) || {};
      Object.keys(here).forEach((id) => {
        const p = here[id];
        if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
        x0 = Math.min(x0, p.x - 2.2);
        x1 = Math.max(x1, p.x + 2.2);
        z0 = Math.min(z0, p.z - 2.2);
        z1 = Math.max(z1, p.z + 2.2);
      });
      box = { x0, x1, z0, z1, y0: 0, y1: 3 };
    } else {
      // the office plus its neighbours: enough of the map to show it is a place
      box = crowdedRoom
        ? { x0: BUILDING.x0 - 2, x1: BUILDING.x1 + 2, z0: BUILDING.z0 - 2, z1: BUILDING.z1 + 2, y0: 0, y1: 4 }
        : { x0: BUILDING.x0 - 5, x1: BUILDING.x1 + 5, z0: BUILDING.z0 - 4, z1: BUILDING.z1 + 8, y0: 0, y1: WALL_H };
    }
    if (phone && view !== 'world') {
      // The box is given the depth a phone screen needs to fill its height:
      // framed on width alone, the extra vertical space is a band of sky above
      // the room and a cut label at the edge.
      const cx = (box.x0 + box.x1) / 2;
      const cz = (box.z0 + box.z1) / 2;
      const halfW = Math.max(box.x1 - cx, cx - box.x0);
      const halfZ = Math.max(box.z1 - cz, cz - box.z0, (size.height / Math.max(1, size.width)) * halfW * 1.4);
      box = { x0: cx - halfW, x1: cx + halfW, z0: cz - halfZ, z1: cz + halfZ, y0: box.y0, y1: box.y1 };
    }
    const az = azimuthFor(phone);
    const fit = frameBox(size.width, size.height, box, phone ? 1.8 : view === 'world' ? 1.5 : 2.6, az);
    if (phone) {
      // the room sat low in the frame with a band of sky above it and the next
      // room's label bleeding in at the edge: a little more zoom and a target
      // pushed toward the front fills the screen with this room, nothing cut
      fit.zoom *= view === 'world' ? 1 : 1.14;
      fit.target[2] += (box.z1 - box.z0) * (view === 'world' ? 0.06 : 0.17);
    }
    // a reset (or a switch between phone and desktop) also restores the angle
    const key = `${resetToken}|${size.width < 520}|${view}`;
    const c0 = controlsRef.current;
    if (c0 && key !== lastKey.current) {
      const o = cameraOffset(70, az);
      camera.position.set(c0.target.x + o[0], c0.target.y + o[1], c0.target.z + o[2]);
      c0.update();
    }
    lastKey.current = key;
    if (focus && focus.x !== undefined && view !== 'world') {
      want.current.zoom = fit.zoom * (focus.zoom || 1.9);
      want.current.target.set(focus.x, 1.6, focus.z);
    } else {
      want.current.zoom = fit.zoom;
      want.current.target.set(fit.target[0], fit.target[1], fit.target[2]);
    }
    animating.current = true;
  }, [view, focus, meet, resetToken, camera, size.width, size.height, span && span.w, span && span.d, crowdedRoom, editFocus, fitToken]);

  // In-map editing: zoom in on this member, framed to one side so the panel
  // has room, then put the camera back exactly where the member left it.
  useEffect(() => {
    if (editFocus) {
      const c = controlsRef.current;
      if (!savedCam.current) {
        savedCam.current = {
          pos: camera.position.clone(),
          target: c ? c.target.clone() : new THREE.Vector3(),
          zoom: camera.zoom,
        };
      }
      const wide = (size.width || 0) >= 560;
      const hpx = size.height || 700;
      // the whole figure, head to feet, with a little air around it. The phone
      // preview is short, so it gets more of the frame and a level camera; the
      // desktop preview can afford the office behind her.
      const zoom = wide
        ? Math.min(320, Math.max(110, (size.height || 700) / 3.6))
        : Math.min(320, Math.max(40, (hpx * 0.78) / 2.05));
      const camOffset = new THREE.Vector3(0, wide ? 2.35 : 1.6, wide ? 3.5 : 4.1);
      want.current.zoom = zoom;
      want.current.target.set(editFocus.x, 0.95, editFocus.z);
      camera.position.copy(want.current.target.clone().add(camOffset));
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      if (controlsRef.current) controlsRef.current.target.copy(want.current.target);
      if (controlsRef.current) controlsRef.current.update();
      animating.current = true;
      return;
    }
    if (savedCam.current) {
      const s = savedCam.current;
      savedCam.current = null;
      if (controlsRef.current) controlsRef.current.target.copy(s.target);
      camera.position.copy(s.pos);
      want.current.zoom = s.zoom;
      want.current.target.copy(s.target);
      camera.zoom = s.zoom;
      camera.updateProjectionMatrix();
      if (controlsRef.current) controlsRef.current.update();
      animating.current = true;
    }
  }, [editFocus, camera, controlsRef, size.width, size.height]);

  // Swapping the render camera rebuilds the orbit controls, and a fresh one
  // starts looking at the origin. Put the target back before the next frame is
  // drawn, so leaving first person never flashes the empty room.
  useLayoutEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    c.target.copy(want.current.target);
    c.update();
  }, [camera, controlsRef]);

  useEffect(() => {
    let raf;
    const tick = () => {
      const c = controlsRef.current;
      if (c && animating.current && camera.isOrthographicCamera) {
        camera.zoom += (want.current.zoom - camera.zoom) * 0.14;
        // move the camera with its target so the viewing angle never changes,
        // or fly it to a pose when one is asked for
        const before = c.target.clone();
        c.target.lerp(want.current.target, 0.14);
        const path = want.current.path;
        let placed = true;
        if (path) {
          const raw = Math.min(1, ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - path.t0) / path.dur);
          const e = raw * raw * (3 - 2 * raw); // ease in and out
          // a hop: rise over the wall height between the two ends, so the
          // camera never passes through a wall on its way in
          const mid = (path.from.y + path.to.y) / 2;
          const lift = Math.max(0, WALL_H + 5 - mid) * Math.sin(Math.PI * e);
          camera.position.set(
            path.from.x + (path.to.x - path.from.x) * e,
            path.from.y + (path.to.y - path.from.y) * e + lift,
            path.from.z + (path.to.z - path.from.z) * e,
          );
          placed = raw >= 1;
          if (placed) want.current.path = null;
        } else if (want.current.pos) camera.position.lerp(want.current.pos, 0.12);
        else camera.position.add(c.target.clone().sub(before));
        camera.updateProjectionMatrix();
        c.update();
        if (Math.abs(want.current.zoom - camera.zoom) < 0.05 && c.target.distanceTo(want.current.target) < 0.02 && placed) {
          animating.current = false;
          want.current.pos = null;
        }
      }
      if (TRACE) window.__posLog.push({ id: member.id, t: Math.round(performance.now()), x: +st.x.toFixed(3), z: +st.z.toFixed(3), vis: !!ref.current && ref.current.visible, net: 0 });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [camera, controlsRef]);

  return null;
}

// a position trace, only when the page is opened with ?trace=1: it is how the
// movement work is measured from a real page, and it costs nothing otherwise
const TRACE = typeof window !== 'undefined' && typeof location !== 'undefined' && /[?&]trace=1/.test(location.search);
// the buffer has to exist before anything pushes to it: an uninitialised log
// throws inside the frame loop and takes the whole animation down with it
if (TRACE && typeof window !== 'undefined') window.__posLog = window.__posLog || [];

export default function ThreeOffice({
  members,
  me,
  department,
  onOpenBoard,
  onOpenTasks = null,
  boardUnread = 0,
  boardPosts = [],
  onBoardRead,
  onBoardWrite,
  peerPos = null,
  peerFallback = false,
  snapNonce = 0,
  onSelfPos = null,
  editing = false,
  editLook,
  onLookChange,
  onSaveLook,
  onCancelLook,
  lookBusy = false,
  lookError = '',
  onStartLookEdit,
  paused = false,
  summons = [],
  meeting = null,
  online = null,
  board = [],
  presenceKnown = false,
  mics = {},
  levels = {},
  myUid = null,
  voiceLive = false,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const controlsRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [focus, setFocus] = useState(null);
  const [resetToken, setResetToken] = useState(0);
  const [view, setView] = useState('office');
  // a member who asks for another view during a meeting gets it, until the
  // next meeting starts
  const [meetOff, setMeetOff] = useState('');
  // the member's own eyes, for seeing the people across the table
  const [fp, setFp] = useState(false);
  // where the first-person lens is, shared with the figures
  const fpEye = useRef(null);
  // the first frame is drawn at the lowest pixel ratio the canvas will take:
  // the office is on screen in a fraction of the time, and the crisp pass
  // follows a moment later when there is nothing else to pay for
  const [sharp, setSharp] = useState(false);
  useEffect(() => {
    if (sharp) return undefined;
    const t = setTimeout(() => setSharp(true), 1400);
    return () => clearTimeout(t);
  }, [sharp]);

  const narrow = size.w > 0 && size.w < 520;
  // one camera description object for the life of the layout: a fresh object
  // on every render would let the canvas rebuild the office camera
  const camProps = useMemo(
    () => ({ position: cameraOffset(70, azimuthFor(narrow)), zoom: 30, near: -300, far: 500 }),
    [narrow],
  );
  const { rows, seats, bounds } = useMemo(() => layOut(members, { narrow }), [members, narrow]);
  // the walk collides with the desks that exist, not with an empty floor plan
  useEffect(() => {
    setCollisionSeats(seats);
  }, [seats]);
  // One label per name. Two roster entries carrying the same display name used
  // to stack two identical pills on the same spot, which read on screen as a
  // single label with the name printed twice. The first member with a name
  // keeps the tag; the duplicate figure still stands at its own desk.
  const tagOwner = useMemo(() => {
    const seen = new Set();
    const out = {};
    rows.forEach((row) => row.members.forEach((m) => {
      const key = String(m.display_name || '').trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      out[m.id] = true;
    }));
    return out;
  }, [rows]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // A crowded room needs smaller tags, not bigger ones: sixteen heads in a
  // phone-sized frame turn two lines of big pills into one unreadable run.
  const crowded = members.length > 8;
  // crowded rooms get a fixed small tag: scaling a readable pill down by a
  // viewport factor is what made sixteen names run together on a phone
  const tagScale = crowded ? (size.w < 520 ? 0.46 : 0.78) : size.w < 520 ? 0.6 : size.w < 900 ? 0.9 : 0.85;

  const mySeat = me ? seats[me.id] : null;
  // a phone frames the member's own room; a wide frame holds the whole building
  const span = useMemo(() => {
    if (!narrow || !mySeat) return bounds;
    const room = PLAN_ROOMS[mySeat.room] || PLAN_ROOMS[0];
    return {
      w: ROOM_W + 2.8,
      d: ROOM_D + 3.2,
      x0: room.x - ROOM_W / 2 - 1.4,
      x1: room.x + ROOM_W / 2 + 1.4,
      z0: room.z - ROOM_D / 2 - 1.6,
      z1: room.z + ROOM_D / 2 + 1.6,
    };
  }, [narrow, mySeat, bounds]);
  // where the member walks to; the look editor takes the spot over when it opens
  const [walkTo, setWalkTo] = useState(null);
  // one line of help on the first look at the floor, then out of the way
  const [walkHint, setWalkHint] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setWalkHint(false), 9000);
    return () => clearTimeout(t);
  }, []);
  // reading the board: the room view steps aside for the member's eyes
  const [nearBoard, setNearBoard] = useState(false);
  const [reading, setReading] = useState(false);
  const [nearDesk, setNearDesk] = useState(false);
  const [nearTable, setNearTable] = useState(false);
  const [ttLobby, setTtLobby] = useState(false);
  const [ttMatch, setTtMatch] = useState(null);
  const [ttWaiting, setTtWaiting] = useState('');
  const [ttInvite, setTtInvite] = useState(null);
  const [ttResults, setTtResults] = useState([]);
  const [ttReading, setTtReading] = useState(false);
  const [ttResultsError, setTtResultsError] = useState(false);

  // A challenge from another member, and the start of a match the server
  // arranged: both sides are told their seat, so neither can invent a match.
  useEffect(() => {
    if (!me) return undefined;
    return onTtMessage((msg) => {
      if (!msg || !msg.type) return;
      if (msg.type === 'tt_challenge' && msg.from && msg.from.id && msg.from.id !== me.id) {
        setTtInvite(msg);
        return;
      }
      if (msg.type === 'tt_start' && Array.isArray(msg.players)) {
        const otherId = msg.players.find((id) => id !== me.id);
        const other = (members || []).find((m) => m.id === otherId) || null;
        setTtInvite(null);
        setTtWaiting('');
        setTtLobby(false);
        setTtMatch({ opponent: other, net: { matchId: msg.match_id, seat: msg.seat } });
      }
    });
  }, [me, members]);

  // The board by the table is read when the lobby opens, so what he sees there
  // is the server's list and not a stale copy from another screen.
  // The board is read when he walks up to the table, again when a match ends,
  // and when the lobby opens: the three moments the rows can have changed while
  // he was standing there.
  const refreshTtResults = useCallback(() => {
    setTtResultsError(false);
    api.ttRecent()
      .then((r) => setTtResults((r && r.results) || []))
      .catch(() => setTtResultsError(true));
  }, []);
  useEffect(() => {
    if (!ttLobby && !nearTable) return undefined;
    refreshTtResults();
    return undefined;
  }, [ttLobby, nearTable, refreshTtResults]);
  const [readIndex, setReadIndex] = useState(0);
  // live position of every character, written by their own walk loop
  const posRef = useRef({});
  // the first frame is framed before any member has reported a position: one
  // re-frame a moment later, once the room has settled, puts everyone in shot
  const [fitToken, setFitToken] = useState(0);
  useEffect(() => {
    // three passes: the room is framed before anyone has moved, then again as
    // the first positions land, then once more when everyone has settled, so a
    // member who arrives late is still inside the phone frame
    const ts = [900, 1800, 4000, 8000].map((ms, i) => setTimeout(() => setFitToken(i + 1), ms));
    return () => ts.forEach(clearTimeout);
  }, []);

  // the pills are laid out against each other a few times a second, so a name
  // is never buried under the pill next to it
  useEffect(() => {
    const t = setInterval(spreadTags, 120);
    return () => clearInterval(t);
  }, []);
  const stage = useMemo(
    () => {
      if (!editing || !me) return null;
      const here = posRef.current[me.id] || walkTo || mySeat;
      return here ? { x: here.x, z: here.z } : null;
    },
    [editing, me, walkTo, mySeat],
  );
  // A summons only moves anyone while a meeting is actually live. A call that
  // was never started, or one whose meeting has ended, must not walk people
  // into an empty meeting room on their own.
  const places = useMemo(
    () => (meeting
      ? { ...summonPlaces(summons, ZONES.meeting), ...meetingSeats(meeting, ZONES.meeting) }
      : {}),
    [summons, meeting],
  );
  const levelOf = useCallback(
    (id) => {
      if (!voiceLive) return null;
      const uid = me && id === me.id && myUid !== null ? myUid : uidForMember(id);
      const v = levels[String(uid)];
      return v === undefined ? null : v;
    },
    [voiceLive, levels, me, myUid],
  );
  const meetFocus = useMemo(() => {
    if (!meeting) return null;
    const room = ROOMS[meeting.room === 1 ? 1 : 0];
    return { ...meetingRoomCentre(meeting, ZONES.meeting), id: meeting.id, w: room.w, d: room.d };
  }, [meeting]);
  const meetShot = meetFocus && meetOff !== meetFocus.id ? meetFocus : null;
  // whoever has the floor: an open microphone, loudest first. Without a meter
  // the first open one holds it, so the room does not flicker between people.
  const speakerId = useMemo(() => {
    if (!meeting) return null;
    const open = (meeting.people || []).filter((id) => mics[id] === 'open');
    if (!open.length) return null;
    let best = null;
    let bestLv = -1;
    for (const id of open) {
      const lv = levelOf(id);
      const v = lv === null ? 1 : lv;
      if (v > bestLv) {
        bestLv = v;
        best = id;
      }
    }
    return best;
  }, [meeting, mics, levelOf]);
  const speakerSpot = speakerId ? places[speakerId] : null;
  // the view the member gets when nobody is talking: their own end of the table
  const fpSpot = speakerSpot || (meetFocus ? { x: meetFocus.x, z: meetFocus.z } : null);
  // First person at his own desk is not a button he toggles: he sits down and he
  // is looking through his own eyes, he stands up and he is back over the
  // office. A meeting owns the view while it runs, because there the eyes are
  // the meeting's.
  const [deskSit, setDeskSit] = useState(false);
  useEffect(() => {
    if (meeting) return;
    setFp(deskSit);
  }, [meeting, deskSit]);
  // walking away from the desk is standing up, with nothing to press
  useEffect(() => {
    if (!nearDesk && deskSit) setDeskSit(false);
  }, [nearDesk, deskSit]);
  useEffect(() => {
    if (!reading) return;
    if (fp) setReading(false);
  }, [fp, reading]);
  useEffect(() => {
    // coming back from the member's eyes, the office camera is put back on the
    // shot it belongs to (the meeting table, or the room)
    setResetToken((t) => t + 1);
  }, [fp, reading]);
  const mine = me ? places[me.id] : null;
  const mineKey = mine ? `${mine.x}:${mine.z}` : '';
  useEffect(() => {
    // a fresh summons beats an earlier click to walk somewhere else
    if (mineKey) setWalkTo(null);
  }, [mineKey]);
  const goTo = useCallback((p) => {
    if (typeof window !== 'undefined') {
      window.__fe = window.__fe || {};
      window.__fe.goto = (window.__fe.goto || 0) + 1;
      window.__fe.gotoPoint = { x: p.x, z: p.z };
      window.__fe.gotoOk = walkable(p.x, p.z);
    }
    if (!walkable(p.x, p.z)) return;
    setWalkTo({ x: p.x, z: p.z });
    // he has walked once: the hint has done its job
    setWalkHint(false);
  }, []);

  return (
    <div className={'office-wrap' + (editing ? ' is-editing' : '')} ref={wrapRef}>
      <div className="office-vignette" aria-hidden="true" />
      <div className="office-canvas" ref={canvasRef}>
      {size.w > 0 && (
        <Canvas
          shadows
          dpr={sharp ? [1, 2] : 1}
          frameloop={paused ? 'never' : 'always'}
          orthographic
          camera={camProps}
          gl={{ antialias: true }}
          onCreated={({ gl }) => {
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
            // filmic tone mapping: the single biggest step from "flat primitives" to
            // "rendered scene", because highlights roll off instead of clipping
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.25;
            // react-three writes touch-action:auto inline; without this a finger
            // drag on the room scrolls the page instead of orbiting it
            gl.domElement.style.setProperty('touch-action', 'none', 'important');
          }}
          style={{ width: '100%', height: '100%', touchAction: 'none' }}
        >
          <color attach="background" args={['#0b1020']} />
          <fog attach="fog" args={['#0b1020', 120, 240]} />
          <SceneGuard />
          <CameraRig view={view} focus={focus} meet={meetShot} resetToken={resetToken} controlsRef={controlsRef} span={span} crowdedRoom={crowded} editFocus={stage} posRef={posRef} fitToken={fitToken} />
          <OrbitControls
            ref={controlsRef}
            makeDefault
            enabled={!editing && !fp}
            enableDamping
            dampingFactor={0.09}
            rotateSpeed={0.55}
            zoomSpeed={0.7}
            panSpeed={0.6}
            minZoom={3}
            maxZoom={260}
            maxPolarAngle={1.35}
            minPolarAngle={0.5}
            enablePan
            touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
          />

          <ambientLight intensity={0.5} />
          <hemisphereLight args={['#dcebff', '#5f7a48', 0.6]} />
          <directionalLight
            position={[-12, 22, 14]}
            color="#fff2dd"
            intensity={1.95}
            castShadow
            shadow-mapSize-width={narrow ? 2048 : 4096}
            shadow-mapSize-height={narrow ? 2048 : 4096}
            shadow-camera-left={-48}
            shadow-camera-right={48}
            shadow-camera-top={48}
            shadow-camera-bottom={-48}
            shadow-camera-far={160}
          />
          <directionalLight position={[10, 12, -8]} color="#cfe0ff" intensity={0.55} />

          <WorldFoliage.Provider value={!stage}>
            {/* reading up close: the floor captions are DOM and would print
                over the board, so they step out while the member reads */}
            <WorldLabels.Provider value={!reading && !(size.w < 520 && view !== 'world')}>
              <World meetOpen={!!meeting} />
            </WorldLabels.Provider>
          </WorldFoliage.Provider>
          <Floor />
          <Walls />
          {PLAN_ROOMS.slice(0, 2).map((r) => (
            <Window key={`win${r.id}`} x={r.x} />
          ))}
          {PLAN_ROOMS.map((r) => (
            <RoomRug key={`rug${r.id}`} room={r} />
          ))}
          <DepartmentLabel department={department} tagScale={Math.min(tagScale, 1.5)} />

          {/* furnishing: what makes it read as an office rather than a diagram,
              the same four pieces in every room */}
          {PLAN_ROOMS.map((r) => (
            <group key={`fur${r.id}`}>
              <Bookshelf x={r.x - 4.4} z={r.z - ROOM_D / 2 + 0.5} />
              <Bookshelf x={r.x + 4.4} z={r.z - ROOM_D / 2 + 0.5} />
              <FloorLamp x={r.x - ROOM_W / 2 + 1.2} z={r.z - ROOM_D / 2 + 2.2} />
              <FloorLamp x={r.x + ROOM_W / 2 - 1.2} z={r.z - ROOM_D / 2 + 2.2} />
            </group>
          ))}
          {/* an easel: the board stands on two legs with a bar between them and
              a foot behind, out in the plaza, so it reads as an object you walk
              up to rather than as a wall or a panel hung on one */}
          {[-1, 1].map((side) => (
            <mesh
              key={`leg${side}`}
              position={[BOARD_X + 0.5, (BOARD_Y + BOARD_H / 2) / 2, BOARD_Z + side * (BOARD_W / 2 - 0.7)]}
              rotation={[0, 0, -0.14]}
              castShadow
            >
              <boxGeometry args={[0.16, BOARD_Y + BOARD_H / 2, 0.16]} />
              <meshLambertMaterial color="#8a6a45" />
            </mesh>
          ))}
          {[-1, 1].map((side) => (
            <mesh
              key={`back${side}`}
              position={[BOARD_X + 1.5, 1.0, BOARD_Z + side * (BOARD_W / 2 - 0.7)]}
              rotation={[0, 0, 0.5]}
              castShadow
            >
              <boxGeometry args={[0.12, 2.2, 0.12]} />
              <meshLambertMaterial color="#8a6a45" />
            </mesh>
          ))}
          <mesh position={[BOARD_X + 0.5, 0.55, BOARD_Z]} castShadow>
            <boxGeometry args={[0.12, 0.12, BOARD_W - 1.2]} />
            <meshLambertMaterial color="#8a6a45" />
          </mesh>
          <TtTable x={TT_SPOT.x} z={TT_SPOT.z} />
          <TtBoard x={TT_SPOT.x + 3.6} z={TT_SPOT.z} results={ttResults} error={ttResultsError} />
          <Whiteboard
            x={BOARD_X}
            z={BOARD_Z}
            rotY={-Math.PI / 2}
            unread={boardUnread}
            posts={boardPosts}
            reading={reading}
            index={readIndex}
            wide={size.w / Math.max(1, size.h) > 1.1}
            small={size.w < 620}
            pickable={nearBoard && !editing && !fp}
            onPick={(i) => {
              setReadIndex(i);
              setReading(true);
              if (onBoardRead) onBoardRead();
            }}
          />

          {!(editing && narrow) &&
            rows.map((row) =>
              row.members.map((m) => {
                const seat = seats[m.id] || { x: 0, z: 0, row: 0, index: 0 };
                if (!seat) return null;
                return <Desk key={`d-${m.id}`} x={seat.x} z={seat.z} />;
              }),
            )}
          {rows.map((row, ri) =>
            row.members.map((m, ci) => {
              const seat = seats[m.id] || { x: 0, z: 0, row: 0, index: 0 };
              if (!seat) return null;
              return (
                <Character
                  key={`c-${m.id}`}
                  member={m}
                  seat={seat}
                  showTag={
                    !reading &&
                    !(editing && me && m.id !== me.id) &&
                    !!tagOwner[m.id] &&
                    // On a phone the map shows the whole world in a few hundred
                    // pixels: sixteen pills cannot sit by their own figures
                    // there, so the map carries only your own name. The office
                    // view keeps every name, and so does the map on a desktop.
                    (view !== 'world' || size.w >= 600 || !!(me && m.id === me.id)) &&
                    // In a meeting only the people who have been unmuted carry a
                    // name: a room of sixteen tags is unreadable, and the leader
                    // opening a microphone is the moment a name matters. Your own
                    // tag stays, so you can always find yourself.
                    (!meeting ||
                      !meeting.people.includes(m.id) ||
                      (me && m.id === me.id) ||
                      mics[m.id] === 'open')
                  }
                  tagScale={tagScale}
                  shortTag={crowded}
                  lift={(ri % 2) * 1.25 + (ci % 2) * 0.62}
                  overrideLook={editing && me && m.id === me.id ? editLook : undefined}
                  /* his own seat comes first: the walking target used to win, so the
                     leader on his own screen never took the head spot */
                  place={me && m.id === me.id ? places[m.id] || stage || walkTo || undefined : places[m.id] || undefined}
                  dim={presenceKnown && !!online && !online.has(m.id)}
                  mic={meeting && meeting.people.includes(m.id) ? (mics[m.id] === 'open' ? 'open' : 'muted') : null}
                  level={levelOf(m.id)}
                  posRef={posRef}
                  lookAt={speakerSpot && meeting && meeting.people.includes(m.id) && m.id !== speakerId ? speakerSpot : null}
                  hide={(fp || reading) && me && m.id === me.id}
                  eyeRef={fp || reading ? fpEye : null}
                  isSelf={!!(me && m.id === me.id)}
                  netPos={peerPos ? peerPos[m.id] : null}
                  netKnown={!!(peerPos && peerPos[m.id])}
                  netFallback={peerFallback}
                  snapNonce={snapNonce}
                  netOffline={(!presenceKnown || (!!online && !online.has(m.id))) && !(me && m.id === me.id)}
                  seated={!!seats[m.id]}
                  onSelfPos={onSelfPos}
                  faceCamera={!!(editing && me && m.id === me.id)}
                  onClick={me && m.id === me.id && onStartLookEdit && !editing && !fp ? onStartLookEdit : undefined}
                />
              );
            }),
          )}

          <FirstPerson
            active={(fp || reading) && !!me}
            me={me}
            posRef={posRef}
            seat={mySeat}
            place={mine}
            spot={reading ? null : fpSpot}
            controlsRef={controlsRef}
            seated={deskSit}
            from={reading ? { x: BOARD_READ_FROM.x, y: 3.0, z: BOARD_READ_FROM.z } : null}
            lookAtPoint={reading ? BOARD_LOOK : null}
            eyeRef={fpEye}
          />
          <BoardNear me={me} seat={mySeat} posRef={posRef} onNear={setNearBoard} />
          {meeting && <MeetingBoard entries={board} room={MEET_ROOMS[0]} />}
          {!meeting && (
            <DeskNear me={me} seat={mySeat} posRef={posRef} onNear={setNearDesk} fallback={walkTo || mySeat} />
          )}
          <TtNear me={me} posRef={posRef} onNear={setNearTable} />
          <WalkSurface enabled={!!me && !editing && (!fp || deskSit)} onPick={goTo} />
          {!editing && <WalkMarker target={walkTo} />}

          <ContactShadows position={[0, 0.02, 0]} opacity={0.35} scale={HALF_W * 2 + 10} blur={2.4} far={6} />
        </Canvas>
      )}
      </div>

      {!editing && !fp && !ttMatch && nearTable && (
        <div className="board-prompt tt-prompt">
          <button className="board-btn" onClick={() => setTtLobby(true)}>Play table tennis</button>
          <button className="board-btn ghost" onClick={() => { refreshTtResults(); setTtReading(true); }}>
            Read the winners board
          </button>
        </div>
      )}

      {ttReading && !ttMatch && (
        <div className="tt-board-read" role="dialog" aria-label="Winners board">
          <div className="tt-board-read-head">
            <button type="button" className="ghost tt-board-read-x" onClick={() => setTtReading(false)} aria-label="Close the board">×</button>
          </div>
          <TtWinners results={ttResults} error={ttResultsError} />
        </div>
      )}

      {!editing && deskSit && !meeting && (
        <DeskComputer me={me} members={members} onClose={() => setDeskSit(false)} />
      )}

      {!editing && deskSit && !reading && !meeting && mySeat && (
        <div className="board-prompt desk-prompt">
          <button
            className="board-btn"
            onClick={() => {
              setDeskSit(false);
              goTo({ x: mySeat.x, z: mySeat.z + 1.15 });
            }}
          >
            Stand up
          </button>
        </div>
      )}

      {!editing && !fp && !deskSit && !reading && nearDesk && !nearBoard && !meeting && mySeat && (
        <div className="board-prompt desk-prompt">
          <button className="board-btn" onClick={() => setDeskSit(true)}>
            Sit at your desk
          </button>
        </div>
      )}

      {!editing && !fp && (nearBoard || reading) && (
        <div className="board-prompt">
          {reading ? (
            <>
              <button className="board-btn" onClick={() => setReading(false)}>
                Done reading
              </button>
              {boardPosts.length > 1 && (
                <button className="board-btn ghost" onClick={() => setReadIndex((i) => (i + 1) % boardPosts.length)}>
                  Next note
                </button>
              )}
            </>
          ) : (
            <>
              <button
                className="board-btn"
                onClick={() => {
                  setReadIndex(0);
                  setReading(true);
                  if (onBoardRead) onBoardRead();
                }}
              >
                {boardUnread > 0 ? `Read ${boardUnread} new post${boardUnread > 1 ? 's' : ''}` : 'Read the board'}
              </button>
              {onBoardWrite && (
                <button className="board-btn ghost" onClick={() => onBoardWrite()}>
                  New post
                </button>
              )}
            </>
          )}
        </div>
      )}

      {walkHint && !editing && !fp && !reading && mySeat && (
        <div className="walk-hint" role="status">
          Tap the floor to walk. Drag the view to look around.
        </div>
      )}

      <div className="office-hud">
        {!editing && meeting && (
          <button className={'hud-btn fp-toggle' + (fp ? ' on' : '')} onClick={() => {
            // the panel covers most of a phone screen: it gets out of the way
            // when the member looks through their own eyes
            if (!fp && typeof window !== 'undefined') window.dispatchEvent(new Event('hq:close-panel'));
            setFp((v) => !v);
          }}>
            {fp ? 'Back to office view' : 'First person'}
          </button>
        )}
        {!editing && (
        <div className="hud-right">
          {/* the way into the tasks room sits on the map itself, in the same
              row as the desk and map buttons, so a phone finds it without
              opening the drawer */}
          <button
            className="hud-btn tasks-btn"
            onClick={() => {
              if (onOpenTasks) { onOpenTasks(); return; }
              if (typeof window !== 'undefined') window.dispatchEvent(new Event('hq:open-tasks'));
            }}
          >
            Tasks
          </button>
          <button className="hud-btn" onClick={() => {
              setMeetOff(meeting ? meeting.id : '');
              setView('office');
              setFocus(mySeat ? { x: mySeat.x, z: mySeat.z } : null);
            }}>
            My desk
          </button>
          <button
            className="hud-btn"
            onClick={() => {
              setMeetOff(meeting ? meeting.id : '');
              setFocus(null);
              setView('world');
              setResetToken((t) => t + 1);
            }}
          >
            Map
          </button>
          <button
            className="hud-btn"
            onClick={() => {
              setMeetOff(meeting ? meeting.id : '');
              setFocus(null);
              setView('office');
              setResetToken((t) => t + 1);
            }}
          >
            Reset view
          </button>
        </div>
        )}
      </div>

      {ttLobby && !ttMatch && (
        <TtLobby
          members={members}
          me={me}
          invite={ttInvite}
          waiting={ttWaiting}
          results={ttResults}
          error={ttResultsError}
          onAccept={(inv) => {
            if (inv && inv.from && inv.from.id) sendTt({ type: 'tt_accept', to: inv.from.id, mode: '1v1' });
            setTtInvite(null);
          }}
          onDecline={() => setTtInvite(null)}
          onChallenge={(who) => {
            const sent = sendTt({ type: 'tt_challenge', to: who.id, mode: '1v1' });
            setTtWaiting(sent ? who.display_name : '');
          }}
          onStart={(who) => { setTtLobby(false); setTtMatch({ opponent: who }); }}
          onClose={() => { setTtLobby(false); setTtWaiting(''); }}
        />
      )}
      {ttMatch && (
        <TableTennis
          me={me}
          opponent={ttMatch.opponent}
          net={ttMatch.net || null}
          onEnd={() => refreshTtResults()}
          onLeave={() => setTtMatch(null)}
        />
      )}

      {editing && editLook && (
        <div className="look-overlay" role="dialog" aria-label="Change your look">
          <div className="look-overlay-head">
            <strong>YOUR LOOK</strong>
            <span className="muted small">The office behind you is the preview.</span>
          </div>
          <div className="look-scroll">
            <LookPanel
              look={editLook}
              onChange={onLookChange}
              onSave={onSaveLook}
              onCancel={onCancelLook}
              busy={lookBusy}
              error={lookError}
              actions={false}
            />
          </div>
          {/* the footer sits below the scroll area, so no row is ever half
              hidden behind the buttons */}
          <div className="look-actions">
            <button type="button" className="ghost" onClick={onCancelLook} disabled={lookBusy}>
              Cancel
            </button>
            <button type="button" className="primary" disabled={lookBusy} onClick={() => onSaveLook(editLook)}>
              {lookBusy ? 'Saving...' : 'Save and go back'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
