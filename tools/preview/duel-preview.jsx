/*
 * A preview page for the duel's table and the shack it stands in, for looking at
 * them without walking over in the office. Not part of the build: vite only
 * bundles index.html, and nothing in the app imports this file.
 *
 * ?state=play      the seated view with a card up and the plate at the side
 * ?state=stats     the end-of-match totals over the cash case
 * ?state=top       the table from above, to read the felt and the prop layout
 * ?state=shack     the building, from the office camera's own azimuth and elevation
 * ?state=porch     the building at eye level, from the porch
 * ?state=standing  just inside the door, which is what walking in gives you
 * ?state=hold      the seated view with the weapon up, held there by re-firing
 *                  the shot event faster than its 900 ms hold expires, so the
 *                  frame can be taken of the thing that only exists for 900 ms
 * ?seat=1          the same view from the other seat
 */
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { wantDuelModels } from '../../src/office/duelModels.js';
import DuelSeatView, { DuelStandingView, HOLD, HOLD_SELF, GRIP_R, GRIP_L } from '../../src/components/office/DuelSeat.jsx';
import DuelRoom from '../../src/components/office/DuelRoom.jsx';
import DuelHud from '../../src/components/office/DuelHud.jsx';
import DuelShack from '../../src/components/office/DuelShack.jsx';
import { preloadModels } from '../../src/office/duelModels.js';
import { DUEL_DOOR, DUEL_SPOT } from '../../src/office/duelPlan.js';
import { AZIMUTH, ELEVATION, cameraOffset } from '../../src/office/layout.js';
import '../../src/styles.css';

const params = new URLSearchParams(location.search);

/* The app only fetches the room's props when somebody is near it; this harness
 * is the room, so it asks for them itself. */
wantDuelModels(true);


/* ?fxhold=1 holds the muzzle flash and the kick at their peak, because the
 * headless renderer paints a frame every few seconds and both live a fraction
 * of one. Dev only: it never reaches the app. */
if (params.get('fxhold') === '1') {
  window.__flashHoldUntil = Date.now() + 1e9;
  window.__kickHoldUntil = Date.now() + 1e9;
  window.__burstHoldUntil = Date.now() + 1e9;
}
const state = params.get('state') || 'play';

/* ?hold=x,y,z,rx,ry - move the raised weapon from the query while judging the
 * seat camera, so a pose can be tried without editing HOLD and rebuilding. */
const holdParam = params.get('hold');
if (holdParam) {
  const v = holdParam.split(',').map(Number);
  /* three numbers move the hold and keep its rotation; five also turn it */
  if (v.length >= 3 && v.every((n) => Number.isFinite(n))) {
    HOLD.position = [v[0], v[1], v[2]];
    if (v.length >= 5) {
      HOLD.rotation = [v[3], v[4], 0];
      HOLD.quaternion = null;
    }
  }
}
/* ?hs=0.85 - the hold's scale, so a smaller gun can be judged from the query */
const holdScaleParam = params.get('hs');
if (holdScaleParam && Number.isFinite(Number(holdScaleParam))) HOLD.scale = Number(holdScaleParam);

/* ?holdself=x,y,z,rx,ry,rz - the same override for the shot at yourself, so the
 * second hold can be judged without editing HOLD_SELF and rebuilding. */
const holdSelfParam = params.get('holdself');
if (holdSelfParam) {
  const v = holdSelfParam.split(',').map(Number);
  if (v.length >= 6 && v.every((n) => Number.isFinite(n))) {
    HOLD_SELF.position = [v[0], v[1], v[2]];
    HOLD_SELF.rotation = [v[3], v[4], v[5]];
  }
}

/* ?grip=rx,ry,rz[,x,y,z] and ?gripL=... - turn the hands about the weapon while
 * judging the seat camera, so a pose can be tried without editing the component. */
for (const [key, grip] of [['grip', GRIP_R], ['gripL', GRIP_L]]) {
  const raw = params.get(key);
  if (!raw) continue;
  const v = raw.split(',').map(Number);
  if (v.length < 3 || !v.every((n) => Number.isFinite(n))) continue;
  grip.rotation = [v[0], v[1], v[2]];
  if (v.length >= 6) grip.position = [v[3], v[4], v[5]];
}

/* ?cam=x,y,z&look=x,y,z - the seat camera, from the query, while the raised
 * framing is judged; ?life=3,2&lifeMax=4,4 sets what the boards show. */
const vec = (raw) => {
  if (!raw) return null;
  const v = raw.split(',').map(Number);
  return v.length === 3 && v.every((n) => Number.isFinite(n)) ? v : null;
};
const cam = { cam: vec(params.get('cam')), lookAt: vec(params.get('look')), life: params.get('life'), lifeMax: params.get('lifeMax'), fov: params.get('fov'), counter: (() => { const v = (params.get('counter') || '').split(',').map(Number); return v.length === 2 && v.every((n) => Number.isFinite(n)) ? v : null; })() };

const match = {
  id: 'preview',
  phase: state === 'stats' ? 'over' : 'playing',
  round: 2,
  roundWins: [1, 0],
  winner: state === 'stats' ? 0 : null,
  you: 0,
  bestOf: 3,
  seats: [
    { name: 'A', hp: 3, hpMax: 4, items: ['beer', 'glass', 'jammer'] },
    { name: 'B', hp: 2, hpMax: 4, items: [] },
  ],
  game: { tube: { live: 2, blank: 1, left: 3 }, sawed: false, cuffed: null, turn: 0, phase: 'turn' },
  stats: [
    { shots: 16, ejected: 36, loaded: 40, cigarettes: 2, beerMl: 990 },
    { shots: 9, ejected: 14, loaded: 20, cigarettes: 0, beerMl: 330 },
  ],
};

function Aim({ from, at }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(from[0], from[1], from[2]);
    camera.lookAt(new THREE.Vector3(at[0], at[1], at[2]));
    camera.updateProjectionMatrix();
  }, [camera, from, at]);
  return null;
}

function Ground() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[160, 160]} />
      <meshLambertMaterial color="#4a5a3a" />
    </mesh>
  );
}

function TopView() {
  const from = useMemo(() => [0, 11, DUEL_SPOT.z + 9], []);
  const at = useMemo(() => [0, 0.6, DUEL_SPOT.z - 0.4], []);
  return (
    <div className="duel-seat-view">
      <Canvas dpr={[1, 2]} shadows camera={{ position: from, fov: 46, near: 0.05, far: 300 }} gl={{ antialias: true }}>
        <Aim from={from} at={at} />
        <color attach="background" args={['#0b0d10']} />
        <ambientLight intensity={0.32} />
        <DuelRoom slots={[{ table: 0, open: true, holder: '' }, { table: 1, open: false, holder: 'A & B', playing: true }, { table: 2, open: true, holder: '' }]} />
      </Canvas>
    </div>
  );
}

/* the building at the office camera's own azimuth and elevation, framed on it */
function ShackView() {
  const from = useMemo(() => {
    const o = cameraOffset(70, AZIMUTH, ELEVATION);
    return [DUEL_DOOR.x + o[0], o[1], DUEL_DOOR.z + o[2]];
  }, []);
  const at = useMemo(() => [DUEL_DOOR.x, 1.7, DUEL_DOOR.z - 0.6], []);
  return (
    <div className="duel-seat-view">
      <Canvas
        dpr={[1, 2]}
        shadows
        orthographic
        camera={{ position: from, zoom: 92, near: -400, far: 600 }}
        gl={{ antialias: true }}
      >
        <Aim from={from} at={at} />
        <color attach="background" args={['#0b1020']} />
        <fog attach="fog" args={['#0b1020', 90, 240]} />
        <ambientLight intensity={0.5} />
        <hemisphereLight args={['#dcebff', '#5f7a48', 0.6]} />
        <directionalLight position={[-12, 22, 14]} intensity={1.95} color="#fff2dd" castShadow />
        <Ground />
        <DuelShack />
      </Canvas>
    </div>
  );
}

/* standing on the porch, eye height, looking at the door */
function PorchView() {
  const from = useMemo(() => [0.9, 1.62, DUEL_DOOR.z + 6.2], []);
  const at = useMemo(() => [0, 1.9, DUEL_DOOR.z - 0.4], []);
  return (
    <div className="duel-seat-view">
      <Canvas dpr={[1, 2]} shadows camera={{ position: from, fov: 55, near: 0.05, far: 300 }} gl={{ antialias: true }}>
        <Aim from={from} at={at} />
        <color attach="background" args={['#0b1020']} />
        <ambientLight intensity={0.4} />
        <hemisphereLight args={['#dcebff', '#5f7a48', 0.5]} />
        <directionalLight position={[-12, 22, 14]} intensity={1.2} color="#fff2dd" />
        <Ground />
        <DuelShack />
      </Canvas>
    </div>
  );
}

/* The weapon is only up for 900 ms after a shot. A screenshot needs it up for
 * as long as it takes to take the picture, so the shot event is re-sent inside
 * that window - the same event the match sends, not a second code path. */
function HoldView({ seat }) {
  const [shot, setShot] = useState(null);
  /* the boards read the same counts here as in the match view */
  const life = cam.life ? cam.life.split(',').map(Number) : match.seats.map((s) => s.hp);
  useEffect(() => {
    /* re-sent inside the 900 ms hold, so the frame is taken of the weapon up */
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      document.title = `hold ${n}`;
      /* ?shell=live|blank attaches the shell the server would have drawn, which
       * is what the flash, the sound and the hit reaction key off; without it
       * the event is not a resolution and nothing fires */
      /* at is the protocol's own word for the target - self or other - and the
       * moment goes in sent; the harness used to put a timestamp in at, which
       * made every shot look like it was aimed at the other seat */
      setShot({ kind: 'shot', by: seat, at: params.get('at') || 'other', sent: Date.now(), n, target: params.get('at') || 'other', shell: params.get('shell') || null });
    }, Number(params.get('gap') || 300));
    return () => clearInterval(id);
  }, [seat]);
  return (
    <DuelSeatView
      seat={seat}
      shot={shot}
      panel={null}
      life={life}
      lifeMax={cam.lifeMax ? cam.lifeMax.split(',').map(Number) : match.seats.map((s) => s.hpMax)}
      cam={cam.cam}
      lookAt={cam.lookAt}
      counterAt={cam.counter ? { x: cam.counter[0], z: cam.counter[1] } : null}
      fov={cam.fov ? Number(cam.fov) : null}
      probe={params.get('pick') === '1'}
      pickupAt={params.get('pickup') != null ? Number(params.get('pickup')) : null}
    />
  );
}

/* ?frame=<ms>&hurt=<seat>: the damage move frozen at that instant, with the
 * seat's life already down - the same move the swing runs, stepped for a
 * capture instead of streamed, because the headless renderer paints at 2 fps */
const frameRaw = params.get('frame');
const frameStart = frameRaw != null && Number.isFinite(Number(frameRaw)) ? Number(frameRaw) : null;
const hurtSeat = Number(params.get('hurt') || 0);
const dprRaw = Number(params.get('dpr') || 0);
const dpr = dprRaw > 0 ? dprRaw : [1, 2];

function Page() {
  /* the frozen instant of the damage move, moved from outside so a capture can
     step it without reloading the page (a reload costs a shader compile) */
  const [frameT, setFrameT] = useState(frameStart);
  useEffect(() => {
    window.__setSwing = (t) => setFrameT(Number(t));
    window.__swingReady = true;
  }, []);
  const [life, setLife] = useState(() => (cam.life ? cam.life.split(',').map(Number) : match.seats.map((s) => s.hp)));
  /* a frozen move still has to show the drop: the count follows the instant, so
     the number is still up while the camera is on its way and comes down while
     the camera holds on the board */
  useEffect(() => {
    if (frameT == null) return;
    const base = cam.life ? cam.life.split(',').map(Number) : match.seats.map((s) => s.hp);
    const dropAt = Number(params.get('drop') || 600);
    setLife(base.map((v, i) => (i === hurtSeat && frameT >= dropAt ? Math.max(0, v - 1) : v)));
  }, [frameT]);
  /* ?swing=<ms>&hurt=<seat>: drop that seat's life at that time, which is what
     a landed shot looks like to the seat view */
  useEffect(() => {
    const at = Number(params.get('swing') || 0);
    if (!at) return undefined;
    const hurt = Number(params.get('hurt') || 0);
    const timer = setTimeout(() => setLife((l) => l.map((v, i) => (i === hurt ? Math.max(0, v - 1) : v))), at);
    return () => clearTimeout(timer);
  }, []);
  if (state === 'shack') return <ShackView />;
  if (state === 'porch') return <PorchView />;
  if (state === 'standing') return <DuelStandingView panel={null} />;
  if (state === 'top') return <TopView />;
  if (state === 'hold') return <HoldView seat={Number(params.get('seat') || 0)} />;
  return (
    <DuelSeatView
      seat={Number(params.get('seat') || 0)}
      over={state === 'stats'}
      panel={<DuelHud match={match} lastEvent={null} />}
      life={life}
      lifeMax={cam.lifeMax ? cam.lifeMax.split(',').map(Number) : match.seats.map((s) => s.hpMax)}
      cam={cam.cam}
      lookAt={cam.lookAt}
      counterAt={cam.counter ? { x: cam.counter[0], z: cam.counter[1] } : null}
      fov={cam.fov ? Number(cam.fov) : null}
      swingT={frameT}
      swingSeat={hurtSeat}
      dpr={dpr}
      probe={params.get('pick') === '1'}
    />
  );
}

/* wait for the props before the first frame: a screenshot taken while the GLBs
 * are still in flight is a screenshot of an empty table */
preloadModels();
setTimeout(() => {
  createRoot(document.getElementById('root')).render(<Page />);
}, 1200);
