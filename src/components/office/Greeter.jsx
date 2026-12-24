/*
 * Greeter.jsx — the man who stands at the duel room's door.
 *
 * Not a member: no name tag, no seat, no walk. He is furniture with a voice,
 * built the way the rest of the app is built - boxes, cones and cylinders with
 * flat shading, no textures, no model file - so he belongs to the same office as
 * the figures and the desks and costs a phone nothing to draw.
 *
 * The look the room's owner asked for: homeless and frightening. A hood pulled
 * forward over a pale gaunt face, a hunched back, ragged dark clothes with a
 * torn hem, and a small lantern hanging from one hand that swings as he
 * breathes. He never moves from his spot, so the whole cost of him is the idle:
 * a slow sway, a slower turn of the head, and the lantern.
 *
 * Where he stands is in ../../office/greeterPlan.js, derived from the doorway,
 * because the room's outside is being redrawn and the door will move.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GREETER } from '../../office/greeterPlan.js';
import { DUEL_SPOT } from '../../office/duelPlan.js';

const COAT = '#2c2825';
const COAT_DARK = '#211e1c';
const TROUSER = '#262320';
const HOOD = '#1d1b19';
const SKIN = '#cec2ad';
const SOCKET = '#0d0b0a';
const BONE = '#8d8171';
const METAL = '#3b3225';
const FLAME = '#ffb45f';

/* The room is lit only over the table, so a dark figure against a dark wall is
 * a hole unless the cloth carries a little of its own light. These emissives are
 * that floor: low enough that the lantern still reads as the light source. */
const cloth = (color, extra = {}) => (
  <meshLambertMaterial color={color} flatShading emissive={extra.emissive || '#141110'} {...extra} />
);

/* The lantern: a frame of four posts round a warm glass, with the light itself
 * inside it. The light is the reason the figure reads in a room lit only over
 * the table - without it he is a black shape at the door. */
function Lantern({ swing }) {
  return (
    <group ref={swing} position={[0.37, 0.72, 0.06]}>
      {/* the ring the hand holds */}
      <mesh position={[0, 0.13, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.05, 0.008, 5, 8]} />
        {cloth(METAL)}
      </mesh>
      <mesh position={[0, 0.055, 0]}>
        <boxGeometry args={[0.13, 0.02, 0.13]} />
        {cloth(METAL)}
      </mesh>
      <mesh position={[0, -0.1, 0]}>
        <boxGeometry args={[0.15, 0.025, 0.15]} />
        {cloth(METAL)}
      </mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b], i) => (
        <mesh key={i} position={[a * 0.06, -0.02, b * 0.06]}>
          <boxGeometry args={[0.014, 0.16, 0.014]} />
          {cloth(METAL)}
        </mesh>
      ))}
      {/* the glass, and the flame behind it */}
      <mesh position={[0, -0.02, 0]}>
        <boxGeometry args={[0.1, 0.14, 0.1]} />
        <meshBasicMaterial color={FLAME} transparent opacity={0.72} />
      </mesh>
      <mesh position={[0, -0.05, 0]}>
        <sphereGeometry args={[0.022, 6, 5]} />
        <meshBasicMaterial color="#fff0c8" />
      </mesh>
      <pointLight position={[0, -0.02, 0]} intensity={2.9} distance={5.6} decay={2} color="#ffb066" />
    </group>
  );
}

export function Greeter({ onOpen = null, position = null, facing = null }) {
  const root = useRef();
  const hood = useRef();
  const head = useRef();
  const swing = useRef();
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    if (root.current) {
      /* the hunch is the pose, the sway is the breath: never enough to look
       * like a walk, always enough that he is not a statue */
      root.current.rotation.x = 0.055 + Math.sin(t * 0.85) * 0.014;
      root.current.position.y = Math.sin(t * 0.85) * 0.009;
    }
    if (hood.current) hood.current.rotation.z = Math.sin(t * 0.47) * 0.022;
    if (head.current) head.current.rotation.y = Math.sin(t * 0.31) * 0.17;
    if (swing.current) {
      swing.current.rotation.z = Math.sin(t * 1.05) * 0.17;
      swing.current.rotation.x = Math.sin(t * 0.73 + 0.4) * 0.09;
    }
  });

  /* local to the room, which is itself placed at DUEL_SPOT */
  const at = position || [GREETER.x - DUEL_SPOT.x, 0, GREETER.z - DUEL_SPOT.z];
  const turn = facing === null ? GREETER.facing : facing;

  return (
    <group
      ref={root}
      position={at}
      rotation={[0, turn, 0]}
      onPointerUp={(e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (onOpen) onOpen();
      }}
    >
      {/* legs: thin, bent, in trousers that have been worn too long */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.125, 0.36, 0]} castShadow>
            <boxGeometry args={[0.17, 0.64, 0.19]} />
            {cloth(TROUSER)}
          </mesh>
          <mesh position={[s * 0.125, 0.05, 0.03]} castShadow>
            <boxGeometry args={[0.19, 0.1, 0.31]} />
            {cloth('#191715')}
          </mesh>
          {/* a torn cuff, hanging over the ankle */}
          <mesh position={[s * 0.125, 0.16, 0.1]} rotation={[0.22, 0, 0]}>
            <boxGeometry args={[0.16, 0.2, 0.035]} />
            {cloth(COAT_DARK)}
          </mesh>
        </group>
      ))}

      {/* the coat: a seven-sided cone, so its outline is not a cylinder */}
      <mesh position={[0, 0.93, 0]} castShadow>
        <cylinderGeometry args={[0.235, 0.36, 0.88, 7, 1]} />
        {cloth(COAT)}
      </mesh>
      {/* the hem, torn into strips that hang at different lengths */}
      {Array.from({ length: 9 }).map((_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return (
          <mesh
            key={`hem${i}`}
            position={[Math.sin(a) * 0.3, 0.42, Math.cos(a) * 0.3]}
            rotation={[0, a, 0]}
          >
            <boxGeometry args={[0.1, 0.15 + (i % 3) * 0.08, 0.03]} />
            {cloth(i % 2 ? COAT_DARK : COAT)}
          </mesh>
        );
      })}

      {/* shoulders, pulled forward: this is what makes him read as hunched
          before the head does */}
      <mesh position={[0, 1.34, 0.03]} rotation={[0.2, 0, 0]} castShadow>
        <boxGeometry args={[0.6, 0.26, 0.36]} />
        {cloth(COAT_DARK)}
      </mesh>

      {/* arms: the left one holds the lantern, the right one just hangs */}
      <mesh position={[-0.32, 1.0, 0.03]} rotation={[0.12, 0, 0.16]} castShadow>
        <cylinderGeometry args={[0.088, 0.07, 0.56, 6]} />
        {cloth(COAT)}
      </mesh>
      <mesh position={[0.32, 1.01, 0.02]} rotation={[0.05, 0, -0.12]} castShadow>
        <cylinderGeometry args={[0.088, 0.07, 0.56, 6]} />
        {cloth(COAT)}
      </mesh>
      {/* hands: pale, too thin */}
      <mesh position={[-0.37, 0.7, 0.05]}>
        <boxGeometry args={[0.08, 0.1, 0.09]} />
        {cloth('#b9ad99')}
      </mesh>
      <mesh position={[0.37, 0.71, 0.04]}>
        <boxGeometry args={[0.08, 0.1, 0.09]} />
        {cloth('#b9ad99')}
      </mesh>

      <Lantern swing={swing} />

      {/* the head, and the hood pulled down over it */}
      <group ref={head} position={[0, 1.48, 0.035]}>
        {/* the dark inside of the hood, so the face sits in a hole and not on a
            pale ball */}
        <mesh position={[0, 0.02, -0.09]}>
          <sphereGeometry args={[0.2, 8, 6]} />
          {cloth(SOCKET, { emissive: '#000000' })}
        </mesh>
        {/* the hood: a round back with a peak that falls forward over the brow */}
        <mesh position={[0, 0.05, -0.06]} castShadow>
          <sphereGeometry args={[0.235, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
          {cloth(HOOD, { side: THREE.DoubleSide })}
        </mesh>
        <mesh ref={hood} position={[0, 0.12, -0.08]} rotation={[0.34, 0, 0]} castShadow>
          <coneGeometry args={[0.3, 0.42, 8, 1, true]} />
          {cloth(HOOD, { side: THREE.DoubleSide })}
        </mesh>
        {/* the brim, and the shadow it puts over the eyes */}
        <mesh position={[0, 0.125, 0.1]} rotation={[0.5, 0, 0]} castShadow>
          <boxGeometry args={[0.3, 0.045, 0.075]} />
          {cloth(HOOD)}
        </mesh>
        {/* the face: long, narrow, pale, the only lit thing in the hood */}
        <mesh position={[0, -0.015, 0.08]} scale={[0.86, 1.14, 0.66]} castShadow>
          <sphereGeometry args={[0.175, 10, 8]} />
          <meshLambertMaterial color="#ddcfb4" flatShading emissive="#5b5240" emissiveIntensity={1} />
        </mesh>
        {/* the brow ridge, and the shadow it throws over the sockets */}
        <mesh position={[0, 0.09, 0.172]} rotation={[0.22, 0, 0]}>
          <boxGeometry args={[0.19, 0.019, 0.035]} />
          {cloth('#b6aa92', { emissive: '#383126' })}
        </mesh>
        {/* a jaw with nothing on it */}
        <mesh position={[0, -0.155, 0.115]} rotation={[0.12, 0, 0]}>
          <boxGeometry args={[0.07, 0.08, 0.06]} />
          {cloth('#cabda5', { emissive: '#463d2f' })}
        </mesh>
        {/* eyes: two pits, no white */}
        {[-1, 1].map((s) => (
          <mesh key={`eye${s}`} position={[s * 0.053, 0.036, 0.187]} scale={[1.25, 0.62, 0.5]}>
            <sphereGeometry args={[0.032, 6, 5]} />
            {cloth(SOCKET, { emissive: '#000000' })}
          </mesh>
        ))}
        {/* a thin nose, and a mouth that is only a line */}
        <mesh position={[0, -0.012, 0.205]} rotation={[0.18, 0, 0]}>
          <boxGeometry args={[0.028, 0.11, 0.055]} />
          {cloth('#c6b9a1', { emissive: '#3b3428' })}
        </mesh>
        <mesh position={[0, -0.1, 0.19]}>
          <boxGeometry args={[0.082, 0.014, 0.02]} />
          {cloth('#33291f', { emissive: '#000000' })}
        </mesh>
      </group>

      {/* the spill of his lantern on the floor: what makes a dark corner look
          occupied from across the room */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.36, 0.032, 0.14]}>
        <circleGeometry args={[0.62, 16]} />
        <meshBasicMaterial color="#ffb066" transparent opacity={0.055} />
      </mesh>
    </group>
  );
}

/* Is the member standing in front of him? Sampled every few frames like the
 * room's other prompts, because this only decides whether he offers himself. */
export function GreeterNear({ me, posRef, onNear }) {
  const tick = useRef(0);
  const last = useRef(null);
  useFrame(() => {
    tick.current = (tick.current + 1) % 6;
    if (tick.current) return;
    const p = me && posRef && posRef.current ? posRef.current[me.id] : null;
    const near = !!p && Math.hypot(p.x - GREETER.x, p.z - GREETER.z) <= GREETER.near;
    if (near !== last.current) {
      last.current = near;
      if (onNear) onNear(near);
    }
  });
  return null;
}

export default Greeter;
