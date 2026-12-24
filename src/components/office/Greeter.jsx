/*
 * Greeter.jsx — the man who stands at the duel room's door.
 *
 * Not a member: no name tag, no seat, no walk. He is furniture with a voice,
 * built the way the rest of the app is built - boxes, cones and cylinders with
 * flat shading, no textures, no model file - so he belongs to the same office as
 * the figures and the desks and costs a phone nothing to draw.
 *
 * The look, as the room's owner asked for it: a street thug, not a figure in a
 * robe. Hoodie with the hood up over a flat cap, a bomber jacket with a ribbed
 * hem and cuffs, a chunky gold chain, baggy jeans and boxy sneakers, and a
 * bandana pulled up over the nose and mouth so only the eyes show. Still
 * hunched, still unsettling, still carrying the lantern that is the only light
 * he brings.
 *
 * He never moves from his spot, so the whole cost of him is the idle: a slow
 * sway, a slower turn of the head, and the lantern swinging.
 *
 * Where he stands is in ../../office/greeterPlan.js, derived from the doorway,
 * because the room's outside is being redrawn and the door will move.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GREETER, atGreeter } from '../../office/greeterPlan.js';
import { DUEL_SPOT } from '../../office/duelPlan.js';

const JACKET = '#2b3037';
const JACKET_DARK = '#16181b';
const HOODIE = '#454b52';
const CAP = '#1f2226';
const JEANS = '#2f3d56';
const SNEAKER = '#e0dbd0';
const SOLE = '#b3ada0';
const SKIN = '#b98a5e';
const BANDANA = '#6b2026';
const GOLD = '#d9a63c';
const DARK = '#0d0b0a';
const METAL = '#3b3225';
const FLAME = '#ffb45f';

/* Every cloth surface carries a little of its own light: the room is lit only
 * over the table, and a dark figure against a dark wall is a hole otherwise. */
const cloth = (color, extra = {}) => (
  <meshLambertMaterial color={color} flatShading emissive={extra.emissive || '#141110'} {...extra} />
);

/* The lantern: a frame of four posts round a warm glass, with the light itself
 * inside it. The light is the reason the figure reads in a room lit only over
 * the table - without it he is a black shape at the door. */
function Lantern({ swing }) {
  return (
    <group ref={swing} position={[0.29, 0.73, 0.09]}>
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

/* The head: a flat cap under the hood, and a face built to be looked at.
 *
 * The face is the part the room's owner judged, so it is geometry rather than a
 * pale block: a skull that is too long, cheekbones and a brow that catch the
 * lantern, sockets deep enough to be holes with an eye sitting in each, a nose
 * that was broken and set badly, and a mouth split wider than a mouth should be
 * with thread through it and teeth showing in the gap. The hood drops a shadow
 * across the top of it and the lantern comes up from below.
 */
function Head({ hoodRef, headRef }) {
  const socket = '#060505';
  return (
    <group ref={headRef} position={[0, 1.55, 0.04]}>
      {/* the hoodie's hood, up and pulled forward: an open shell behind the
          head, so the cap and the face sit inside it */}
      <mesh ref={hoodRef} position={[0, 0.04, -0.1]} rotation={[0.22, 0, 0]} scale={[1, 1, 0.92]} castShadow>
        <sphereGeometry args={[0.285, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.78]} />
        {cloth(HOODIE, { side: THREE.DoubleSide, emissive: '#191c1f' })}
      </mesh>
      <mesh position={[0, 0.16, -0.24]} rotation={[0.5, 0, 0]} castShadow>
        <coneGeometry args={[0.2, 0.26, 7, 1]} />
        {cloth(HOODIE, { emissive: '#191c1f' })}
      </mesh>

      {/* the skull: narrow, and too long from the eyes down. Dead skin, so the
          lantern is the only thing that puts light on it */}
      <mesh position={[0, 0.0, 0.02]} scale={[0.86, 1.14, 0.92]} castShadow>
        <sphereGeometry args={[0.195, 12, 10]} />
        <meshLambertMaterial color="#9c8668" flatShading emissive="#241d15" />
      </mesh>
      {/* the jaw, long, and narrower than the skull */}
      <mesh position={[0, -0.22, 0.015]} castShadow>
        <boxGeometry args={[0.155, 0.15, 0.16]} />
        {cloth('#8d7a5d', { emissive: '#211a13' })}
      </mesh>
      <mesh position={[0, -0.315, 0.035]} rotation={[0.1, 0, 0]}>
        <boxGeometry args={[0.095, 0.09, 0.12]} />
        {cloth('#87745a', { emissive: '#1f1811' })}
      </mesh>

      {/* the flat cap: a disc with a peak, worn under the hood */}
      <mesh position={[0, 0.2, 0]} scale={[1, 1, 0.92]}>
        <cylinderGeometry args={[0.205, 0.215, 0.055, 10]} />
        {cloth(CAP, { emissive: '#101214' })}
      </mesh>
      <mesh position={[0, 0.178, 0.18]} rotation={[-0.12, 0, 0]}>
        <boxGeometry args={[0.24, 0.028, 0.13]} />
        {cloth(CAP, { emissive: '#101214' })}
      </mesh>

      {/* the shadow the hood and the peak throw across the top of the face */}
      <mesh position={[0, 0.14, 0.175]} rotation={[0.08, 0, 0]}>
        <planeGeometry args={[0.36, 0.13]} />
        <meshBasicMaterial color="#050505" transparent opacity={0.55} />
      </mesh>

      {/* the brow: a ledge over the sockets, in the hood's shadow */}
      <mesh position={[0, 0.098, 0.16]} rotation={[0.2, 0, 0]} castShadow>
        <boxGeometry args={[0.255, 0.045, 0.085]} />
        {cloth('#7d6a4f', { emissive: '#1b1610' })}
      </mesh>

      {/* cheekbones: a narrow ridge, catching the lantern on one side only */}
      {[-1, 1].map((s) => (
        <mesh key={`cheek${s}`} position={[s * 0.096, -0.045, 0.118]} rotation={[0.1, 0, s * 0.36]} castShadow>
          <boxGeometry args={[0.042, 0.17, 0.075]} />
          {cloth('#a68e6c', { emissive: '#282017' })}
        </mesh>
      ))}
      {/* the hollow under each cheekbone */}
      {[-1, 1].map((s) => (
        <mesh key={`hollow${s}`} position={[s * 0.09, -0.125, 0.135]} rotation={[0, 0, s * 0.22]}>
          <boxGeometry args={[0.05, 0.075, 0.045]} />
          {cloth('#3d3226', { emissive: '#0d0a07' })}
        </mesh>
      ))}

      {/* the sockets: round holes, an eye sitting in each, one eye lower than
          the other because that side of the face has been hit */}
      {[-1, 1].map((s) => {
        const ey = s > 0 ? 0.032 : 0.052;
        return (
          <group key={`eye${s}`}>
            <mesh position={[s * 0.076, ey, 0.152]} scale={[1.3, 1.05, 0.7]}>
              <sphereGeometry args={[0.064, 9, 7]} />
              {cloth(socket, { emissive: '#000000' })}
            </mesh>
            {/* almost no white: a wet sliver in the bottom of the socket */}
            <mesh position={[s * 0.076, ey - 0.012, 0.184]} scale={[1, 0.72, 0.8]}>
              <sphereGeometry args={[0.021, 8, 6]} />
              <meshLambertMaterial color="#6d6350" flatShading emissive="#1c1a14" />
            </mesh>
            {/* a pupil that is barely there */}
            <mesh position={[s * 0.076 + (s > 0 ? -0.004 : 0.005), ey - 0.014, 0.198]}>
              <sphereGeometry args={[0.0065, 5, 4]} />
              <meshLambertMaterial color="#080606" flatShading emissive="#000000" />
            </mesh>
            {/* the upper lid, down over more than half of it */}
            <mesh position={[s * 0.076, ey + 0.006, 0.188]} rotation={[0.36, 0, 0]}>
              <boxGeometry args={[0.09, 0.05, 0.05]} />
              {cloth('#6b5a42', { emissive: '#181309' })}
            </mesh>
          </group>
        );
      })}

      {/* the nose: broken, and set on a slant */}
      <mesh position={[0.008, -0.005, 0.185]} rotation={[0.05, 0, 0.16]} castShadow>
        <cylinderGeometry args={[0.032, 0.05, 0.16, 3]} />
        {cloth('#9c8666', { emissive: '#241d15' })}
      </mesh>
      <mesh position={[0.03, -0.095, 0.192]} rotation={[0, 0, 0.3]}>
        <sphereGeometry args={[0.036, 7, 6]} />
        {cloth('#8f7a5b', { emissive: '#211a12' })}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`nostril${s}`} position={[0.03 + s * 0.024, -0.112, 0.212]}>
          <boxGeometry args={[0.013, 0.012, 0.018]} />
          {cloth('#0c0705', { emissive: '#000000' })}
        </mesh>
      ))}

      {/* the mouth: split wider than a mouth should be, teeth in the gap */}
      <mesh position={[0, -0.198, 0.16]} rotation={[0.04, 0, 0.02]}>
        <boxGeometry args={[0.3, 0.058, 0.055]} />
        {cloth('#0b0505', { emissive: '#000000' })}
      </mesh>
      {[{ x: -0.108, w: 0.03, h: 0.03, y: -0.178 }, { x: -0.042, w: 0.024, h: 0.022, y: -0.176 },
        { x: 0.062, w: 0.034, h: 0.034, y: -0.18 }, { x: 0.112, w: 0.022, h: 0.02, y: -0.177 }].map((t, i) => (
        <mesh key={`tooth${i}`} position={[t.x, t.y, 0.181]} rotation={[0, 0, i % 2 ? 0.12 : -0.09]}>
          <boxGeometry args={[t.w, t.h, 0.013]} />
          {cloth('#8a7d5e', { emissive: '#2b2719' })}
        </mesh>
      ))}
      {[{ x: -0.078, w: 0.026, h: 0.02 }, { x: 0.02, w: 0.03, h: 0.024 }].map((t, i) => (
        <mesh key={`toothlow${i}`} position={[t.x, -0.218, 0.18]} rotation={[0, 0, i % 2 ? -0.14 : 0.1]}>
          <boxGeometry args={[t.w, t.h, 0.013]} />
          {cloth('#7f7456', { emissive: '#282416' })}
        </mesh>
      ))}
      {/* the thread through the split, at uneven angles */}
      {[-0.13, -0.083, -0.036, 0.011, 0.058, 0.105].map((x, i) => (
        <mesh key={`stitch${i}`} position={[x, -0.196, 0.199]} rotation={[0, 0, i % 2 ? 0.2 : -0.16]}>
          <boxGeometry args={[0.005, 0.072, 0.011]} />
          {cloth('#160c08', { emissive: '#000000' })}
        </mesh>
      ))}

      {/* the scar: one cheek, down to the jaw, with the marks of its stitches */}
      <mesh position={[0.106, -0.02, 0.148]} rotation={[0, 0, 0.24]}>
        <boxGeometry args={[0.011, 0.2, 0.016]} />
        {cloth('#4f2f28', { emissive: '#1a0d0a' })}
      </mesh>
      {[0.07, 0.03, -0.01, -0.05].map((y, i) => (
        <mesh key={`scartick${i}`} position={[0.108, y, 0.158]} rotation={[0, 0, 0.95]}>
          <boxGeometry args={[0.01, 0.038, 0.01]} />
          {cloth('#5c362c', { emissive: '#1c0f0b' })}
        </mesh>
      ))}

      {/* the lantern under the chin: the light the face is read by */}
      <pointLight position={[0.24, -0.3, 0.3]} intensity={0.3} distance={0.9} decay={2} color="#ffb066" />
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
      root.current.rotation.x = 0.06 + Math.sin(t * 0.85) * 0.014;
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
      {/* baggy jeans: two wide legs with a fold at the knee */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * 0.145, 0.5, 0]} castShadow>
            <boxGeometry args={[0.25, 0.74, 0.27]} />
            {cloth(JEANS, { emissive: '#161d29' })}
          </mesh>
          <mesh position={[s * 0.15, 0.58, 0.07]} rotation={[0.05, 0, 0]}>
            <boxGeometry args={[0.24, 0.22, 0.14]} />
            {cloth(JEANS, { emissive: '#1b2331' })}
          </mesh>
        </group>
      ))}

      {/* boxy sneakers: a fat off-white block on a dark sole */}
      {[-1, 1].map((s) => (
        <group key={`shoe${s}`}>
          <mesh position={[s * 0.15, 0.085, 0.05]} castShadow>
            <boxGeometry args={[0.26, 0.13, 0.4]} />
            {cloth(SNEAKER, { emissive: '#3a3730' })}
          </mesh>
          <mesh position={[s * 0.15, 0.025, 0.05]}>
            <boxGeometry args={[0.28, 0.05, 0.42]} />
            {cloth(SOLE, { emissive: '#2a2822' })}
          </mesh>
          <mesh position={[s * 0.15, 0.12, 0.17]}>
            <boxGeometry args={[0.22, 0.03, 0.1]} />
            {cloth('#cfc9bd', { emissive: '#333029' })}
          </mesh>
        </group>
      ))}

      {/* the bomber jacket: a seven-sided cone, ribbed hem, ribbed collar */}
      <mesh position={[0, 1.11, 0]} castShadow>
        <cylinderGeometry args={[0.235, 0.3, 0.6, 7, 1]} />
        {cloth(JACKET, { emissive: '#141619' })}
      </mesh>
      <mesh position={[0, 0.82, 0]}>
        <cylinderGeometry args={[0.3, 0.29, 0.09, 7, 1]} />
        {cloth(JACKET_DARK, { emissive: '#0e0f11' })}
      </mesh>
      {/* the hoodie shows at the neck, under the jacket's collar */}
      <mesh position={[0, 1.44, 0.01]}>
        <cylinderGeometry args={[0.2, 0.22, 0.12, 8, 1]} />
        {cloth(HOODIE, { emissive: '#191c1f' })}
      </mesh>
      <mesh position={[0, 1.47, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.17, 0.032, 5, 10]} />
        {cloth(JACKET_DARK, { emissive: '#0e0f11' })}
      </mesh>

      {/* the gold chain: fat links, and a pendant that hangs in the gap */}
      <mesh position={[0, 1.17, 0.235]} rotation={[0.42, 0, 0]} scale={[1, 1.05, 1]}>
        <torusGeometry args={[0.1, 0.016, 6, 16]} />
        <meshLambertMaterial color={GOLD} flatShading emissive="#4a3410" />
      </mesh>
      <mesh position={[0, 1.04, 0.27]} rotation={[0.35, 0, 0]}>
        <boxGeometry args={[0.055, 0.07, 0.018]} />
        <meshLambertMaterial color={GOLD} flatShading emissive="#4a3410" />
      </mesh>

      {/* narrow shoulders, pulled forward: the hunch starts here */}
      <mesh position={[0, 1.44, 0.03]} rotation={[0.22, 0, 0]} castShadow>
        <boxGeometry args={[0.46, 0.2, 0.3]} />
        {cloth(JACKET, { emissive: '#141619' })}
      </mesh>

      {/* sleeves: thick and short, ending in ribbed cuffs */}
      <mesh position={[-0.235, 1.13, 0.02]} rotation={[0.14, 0, 0.1]} castShadow>
        <cylinderGeometry args={[0.108, 0.09, 0.56, 6]} />
        {cloth(JACKET, { emissive: '#141619' })}
      </mesh>
      <mesh position={[0.235, 1.13, 0.02]} rotation={[0.06, 0, -0.08]} castShadow>
        <cylinderGeometry args={[0.108, 0.09, 0.56, 6]} />
        {cloth(JACKET, { emissive: '#141619' })}
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`cuff${s}`} position={[s * 0.26, 0.85, 0.03]}>
          <cylinderGeometry args={[0.09, 0.09, 0.06, 6]} />
          {cloth(JACKET_DARK, { emissive: '#0e0f11' })}
        </mesh>
      ))}
      {/* hands */}
      <mesh position={[-0.275, 0.79, 0.04]}>
        <boxGeometry args={[0.085, 0.11, 0.1]} />
        {cloth(SKIN, { emissive: '#33251a' })}
      </mesh>
      <mesh position={[0.28, 0.8, 0.05]}>
        <boxGeometry args={[0.085, 0.11, 0.1]} />
        {cloth(SKIN, { emissive: '#33251a' })}
      </mesh>

      {/* the bandana, pulled down round the neck: the face has to be seen */}
      <mesh position={[0, 1.36, 0.02]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[0.3, 0.11, 0.26]} />
        {cloth(BANDANA, { emissive: '#2a0d0f' })}
      </mesh>
      <mesh position={[0.14, 1.33, -0.06]} rotation={[0, 0, 0.4]}>
        <boxGeometry args={[0.09, 0.09, 0.07]} />
        {cloth(BANDANA, { emissive: '#2a0d0f' })}
      </mesh>

      <Lantern swing={swing} />

      <Head hoodRef={hood} headRef={head} />

      {/* the spill of his lantern on the floor: what makes a dark corner look
          occupied from across the room */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.28, 0.032, 0.16]}>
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
    const near = !!p && atGreeter(p.x, p.z);
    if (near !== last.current) {
      last.current = near;
      if (onNear) onNear(near);
    }
  });
  return null;
}

export default Greeter;
