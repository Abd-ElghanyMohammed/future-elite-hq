/*
 * A preview page for the duel's table, for looking at it without walking to it
 * in the office. Not part of the build: vite only bundles index.html, and
 * nothing in the app imports this file.
 *
 * ?state=play   the seated view with a card up and the plate at the side
 * ?state=stats  the end-of-match totals over the cash case
 * ?state=top    the table from above, to read the felt and the prop layout
 */
import React, { useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import DuelSeatView from '../../src/components/office/DuelSeat.jsx';
import DuelRoom from '../../src/components/office/DuelRoom.jsx';
import { DUEL_SPOT } from '../../src/office/duelPlan.js';
import DuelHud from '../../src/components/office/DuelHud.jsx';
import { preloadModels } from '../../src/office/duelModels.js';
import '../../src/styles.css';

const params = new URLSearchParams(location.search);
const state = params.get('state') || 'play';

const match = {
  id: 'preview',
  phase: state === 'stats' ? 'over' : 'playing',
  round: 2,
  roundWins: [1, 0],
  winner: state === 'stats' ? 0 : null,
  you: 0,
  bestOf: 3,
  seats: [
    { name: 'A', hp: 3, hpMax: 4, items: ['beer', 'glass', 'cuffs'] },
    { name: 'B', hp: 2, hpMax: 4, items: [] },
  ],
  game: { tube: { live: 2, blank: 1, left: 3 }, sawed: false, cuffed: null, turn: 0, phase: 'turn' },
  stats: [
    { shots: 16, ejected: 36, loaded: 40, cigarettes: 2, beerMl: 990 },
    { shots: 9, ejected: 14, loaded: 20, cigarettes: 0, beerMl: 330 },
  ],
};

/* a camera the caller places, for the plan view */
function Aim({ from, at }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(from[0], from[1], from[2]);
    camera.lookAt(new THREE.Vector3(at[0], at[1], at[2]));
    camera.updateProjectionMatrix();
  }, [camera, from, at]);
  return null;
}

function TopView({ over = false }) {
  /* the room is drawn at its own place in the world, so the plan view looks at
     that place and not at the origin */
  const from = useMemo(() => [0, 3.1, DUEL_SPOT.z + 1.9], []);
  const at = useMemo(() => [0, 0.75, DUEL_SPOT.z - 0.1], []);
  return (
    <div className="duel-seat-view">
      <Canvas dpr={[1, 2]} shadows camera={{ position: from, fov: 42, near: 0.05, far: 200 }} gl={{ antialias: true }}>
        <Aim from={from} at={at} />
        <color attach="background" args={['#0b0d10']} />
        <ambientLight intensity={0.32} />
        <DuelRoom over={over} />
      </Canvas>
    </div>
  );
}

/* wait for the props before the first frame: a screenshot taken while the GLBs
 * are still in flight is a screenshot of an empty table */
preloadModels();
setTimeout(() => createRoot(document.getElementById('root')).render(
  state === 'top' ? (
    <TopView />
  ) : (
    <DuelSeatView
      seat={0}
      over={state === 'stats'}
      panel={<DuelHud match={match} lastEvent={null} />}
    />
  ),
), 1200);
