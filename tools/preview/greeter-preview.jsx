/*
 * A preview page for the man at the duel room's door, for looking at him and at
 * the briefing without walking to the room. Not part of the build: vite only
 * bundles index.html, and nothing in the app imports this file.
 *
 *   ?state=door    the room from his own camera, him at the door
 *   ?state=wide    the room from the doorway, him and the table in one frame
 *   ?state=brief   the briefing as a member sees it: him, and the Arabic card
 *   ?state=offer   standing at the door: hear the rules, or skip them
 */
import React, { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import DuelRoom from '../../src/components/office/DuelRoom.jsx';
import DuelGreeterView from '../../src/components/office/DuelGreeter.jsx';
import { DuelStandingView } from '../../src/components/office/DuelSeat.jsx';
import { GREETER } from '../../src/office/greeterPlan.js';
import { BRIEFING } from '../../src/office/duelBriefing.js';
import { speakLine } from '../../src/lib/greeterVoice.js';
import { DUEL_DOOR } from '../../src/office/duelPlan.js';
import '../../src/styles.css';

const params = new URLSearchParams(location.search);
const state = params.get('state') || 'door';
const gender = params.get('gender') || null;   // ?gender=girl to see her wording
const who = params.get('name') || 'نور';       // ?name= to see a line with no name
const say = params.get('say') === '1';        // ?say=1 to hear a line from the door camera

const FX = Math.sin(GREETER.facing);
const FZ = Math.cos(GREETER.facing);
const HEAD_Y = 1.56;
const SHOTS = {
  /* the face alone, filling the frame */
  face: { pos: [GREETER.x + FX * 1.32, HEAD_Y + 0.05, GREETER.z + FZ * 1.32], look: [GREETER.x, HEAD_Y - 0.09, GREETER.z], fov: 30 },
  /* head and shoulders */
  bust: { pos: [GREETER.x + FX * 1.9, HEAD_Y + 0.06, GREETER.z + FZ * 1.9], look: [GREETER.x, HEAD_Y - 0.24, GREETER.z], fov: 32 },
  /* the whole figure, head to sneakers, with the doorway behind him */
  door: { pos: [GREETER.x + FX * 3.15, 1.68, GREETER.z + FZ * 3.15], look: [GREETER.x, 1.05, GREETER.z], fov: 46 },
  wide: { pos: [DUEL_DOOR.x + 2.1, 1.75, DUEL_DOOR.z - 2.9], look: [DUEL_DOOR.x - 1.5, 1.15, DUEL_DOOR.z - 0.9], fov: 60 },
};

function Aim({ shot }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(...shot.pos);
    camera.lookAt(new THREE.Vector3(...shot.look));
    camera.updateProjectionMatrix();
  }, [camera, shot]);
  return null;
}

/* Preview only: speak one line while the door camera is up, so the talking
 * motion can be looked at from where the hands are visible. */
function Say({ gender: g, name }) {
  useEffect(() => {
    const id = setTimeout(() => speakLine(BRIEFING[0], g, name), 600);
    return () => clearTimeout(id);
  }, [g, name]);
  return null;
}

function Room({ shot }) {
  return (
    <Canvas dpr={[1, 2]} shadows camera={{ position: shot.pos, fov: shot.fov, near: 0.05, far: 200 }} gl={{ antialias: true }}>
      <Aim shot={shot} />
      <color attach="background" args={['#0b0d10']} />
      <ambientLight intensity={0.34} />
      <pointLight position={[GREETER.x + 1.1, 2.5, GREETER.z + 1.7]} intensity={2.4} distance={6} decay={2} color="#b9c6dc" />
      <DuelRoom />
      {say ? <Say gender={gender} name={who} /> : null}
    </Canvas>
  );
}

const shot = SHOTS[state] || SHOTS.door;

createRoot(document.getElementById('root')).render(
  state === 'brief' ? <DuelGreeterView onClose={() => {}} gender={gender} name={who} />
    : state === 'offer' ? <DuelStandingView greeterNear onBrief={() => {}} onSkip={() => {}} onSit={() => {}} onLeave={() => {}} />
      : <Room shot={shot} />,
);
