/*
 * Figure.jsx — one low-poly person, shared by the office and the dressing room.
 *
 * Everything a look can carry is drawn here: build, height, hair style and
 * volume, the top (t-shirt, shirt, hoodie, blazer, sweater, tank, dress,
 * sundress), the bottom (trousers, jeans, skirt, shorts, wide leg), shoes,
 * glasses, facial hair, and a cap, beanie or headphones.
 */
import { useRef } from 'react';
import { useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { liveLevel } from '../lib/voice.js';
import * as THREE from 'three';
import { SKIN, HAIR_COLORS, SHIRTS, BOTTOMS, SHOES, lookOf } from '../office/look.js';

const BUILD_R = { slim: 0.27, regular: 0.31, broad: 0.36 };
const HEIGHT_S = { short: 0.94, average: 1, tall: 1.06 };
const VOL = { thin: 0.9, medium: 1, thick: 1.12 };

const SLEEVES = { tee: 'short', shirt: 'long', hoodie: 'long', blazer: 'long', sweater: 'long', tank: 'none', dress: 'short', sundress: 'none' };
const ONEPIECE = { dress: true, sundress: true };

/* One material per colour, shared by every figure.
 *
 * R3F builds a new material for every <meshLambertMaterial> element it renders,
 * and the figures re-render whenever presence or position arrives - so the room
 * was creating hundreds of materials a minute, and each new one costs a program
 * build the first time it is drawn. Sharing them by colour means a re-render
 * reuses the instance and nothing is rebuilt.
 */
const matCache = new Map();
function lambert(color) {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    matCache.set(color, m);
  }
  return m;
}
const mat = (color) => <primitive object={lambert(color)} attach="material" />;

/* lighten (k > 0) or darken (k < 0) a hex colour, for trims and belts */
function shade(hex, k) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + 255 * k)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
const softCache = new Map();
function softLambert(color) {
  let m = softCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.6 });
    softCache.set(color, m);
  }
  return m;
}
const soft = (color) => <primitive object={softLambert(color)} attach="material" />;

function Hair({ style, color, vol }) {
  const cap = (
    <mesh position={[0, 1.87, -0.02]} castShadow>
      <sphereGeometry args={[0.35 * vol, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.1]} />
      {mat(color)}
    </mesh>
  );
  const low = (
    <mesh position={[0, 1.85, -0.01]} castShadow>
      <sphereGeometry args={[0.34 * vol, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.5]} />
      {mat(color)}
    </mesh>
  );
  const fringe = (
    <mesh position={[0, 1.95, 0.22]} rotation={[0.25, 0, 0]} castShadow>
      <boxGeometry args={[0.5 * vol, 0.16, 0.2]} />
      {mat(color)}
    </mesh>
  );
  switch (style) {
    case 'buzz':
      return low;
    case 'curly':
      return (
        <group>
          {cap}
          {[[-0.24, 1.96], [0.24, 1.96], [0, 2.08], [-0.3, 1.78], [0.3, 1.78], [-0.14, 2.06], [0.14, 2.06]].map(([x, y], i) => (
            <mesh key={i} position={[x, y, -0.02]} castShadow>
              <sphereGeometry args={[0.14 * vol, 8, 6]} />
              {mat(color)}
            </mesh>
          ))}
        </group>
      );
    case 'quiff':
      return (
        <group>
          {cap}
          <mesh position={[0, 2.03, 0.11]} rotation={[0.45, 0, 0]} castShadow>
            <boxGeometry args={[0.44, 0.2, 0.36]} />
            {mat(color)}
          </mesh>
        </group>
      );
    case 'fade':
      return (
        <group>
          {low}
          <mesh position={[0, 1.95, -0.03]} castShadow>
            <boxGeometry args={[0.46, 0.16, 0.48]} />
            {mat(color)}
          </mesh>
        </group>
      );
    case 'sidepart':
      return (
        <group>
          {cap}
          <mesh position={[0.08, 2.01, 0.06]} rotation={[0.1, 0, 0.1]} castShadow>
            <boxGeometry args={[0.36, 0.14, 0.36]} />
            {mat(color)}
          </mesh>
          {fringe}
        </group>
      );
    case 'manbun':
      return (
        <group>
          {cap}
          {fringe}
          <mesh position={[0, 1.98, -0.3]} castShadow>
            <sphereGeometry args={[0.16 * vol, 10, 8]} />
            {mat(color)}
          </mesh>
        </group>
      );
    case 'long':
      return (
        <group>
          {cap}
          {fringe}
          <mesh position={[0, 1.38, -0.2]} castShadow>
            <boxGeometry args={[0.7 * vol, 0.96, 0.24]} />
            {mat(color)}
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.29, 1.55, 0.08]} castShadow>
              <boxGeometry args={[0.12, 0.62, 0.18]} />
              {mat(color)}
            </mesh>
          ))}
        </group>
      );
    case 'bob':
      return (
        <group>
          {cap}
          {fringe}
          <mesh position={[0, 1.58, -0.06]} castShadow>
            <cylinderGeometry args={[0.4 * vol, 0.38 * vol, 0.44, 12, 1, true]} />
            {mat(color)}
          </mesh>
        </group>
      );
    case 'bun':
      return (
        <group>
          {cap}
          {fringe}
          <mesh position={[0, 2.1, -0.12]} castShadow>
            <sphereGeometry args={[0.19 * vol, 10, 8]} />
            {mat(color)}
          </mesh>
        </group>
      );
    case 'ponytail':
      return (
        <group>
          {cap}
          {fringe}
          <mesh position={[0, 1.52, -0.4]} rotation={[0.35, 0, 0]} castShadow>
            <capsuleGeometry args={[0.1 * vol, 0.52, 4, 8]} />
            {mat(color)}
          </mesh>
        </group>
      );
    case 'pixie':
      return (
        <group>
          <mesh position={[0, 1.84, -0.02]} castShadow>
            <sphereGeometry args={[0.345 * vol, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.65]} />
            {mat(color)}
          </mesh>
          {fringe}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.3, 1.72, 0.08]} castShadow>
              <boxGeometry args={[0.07, 0.2, 0.12]} />
              {mat(color)}
            </mesh>
          ))}
        </group>
      );
    case 'braids':
      return (
        <group>
          {cap}
          {fringe}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.3, 1.4, -0.02]} rotation={[0, 0, s * 0.06]} castShadow>
              <capsuleGeometry args={[0.075 * vol, 0.62, 4, 8]} />
              {mat(color)}
            </mesh>
          ))}
        </group>
      );
    case 'wavy':
      return (
        <group>
          {cap}
          {fringe}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.27, 1.48, -0.14]} rotation={[0, 0, s * 0.12]} castShadow>
              <boxGeometry args={[0.2, 0.74, 0.2]} />
              {mat(color)}
            </mesh>
          ))}
        </group>
      );
    default:
      return (
        <group>
          {cap}
          {fringe}
        </group>
      );
  }
}

function Glasses({ style }) {
  if (!style || style === 'none') return null;
  if (style === 'round') {
    return (
      <group>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.125, 1.8, 0.3]}>
            <torusGeometry args={[0.09, 0.014, 6, 16]} />
            <meshLambertMaterial color="#2b2b30" />
          </mesh>
        ))}
        <mesh position={[0, 1.8, 0.3]}>
          <boxGeometry args={[0.08, 0.018, 0.018]} />
          <meshLambertMaterial color="#2b2b30" />
        </mesh>
      </group>
    );
  }
  const dark = style === 'shades';
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.13, 1.8, 0.3]}>
          <boxGeometry args={[0.19, dark ? 0.12 : 0.14, 0.02]} />
          <meshLambertMaterial color={dark ? '#15161a' : '#2b2b30'} flatShading />
        </mesh>
      ))}
      <mesh position={[0, 1.8, 0.3]}>
        <boxGeometry args={[0.1, 0.02, 0.02]} />
        <meshLambertMaterial color="#2b2b30" />
      </mesh>
    </group>
  );
}

function FacialHair({ style, color }) {
  if (!style || style === 'none') return null;
  if (style === 'stubble') {
    return (
      <mesh position={[0, 1.61, 0.2]} scale={[1, 0.5, 0.7]}>
        <sphereGeometry args={[0.3, 12, 8]} />
        {soft(color)}
      </mesh>
    );
  }
  if (style === 'moustache') {
    return (
      <mesh position={[0, 1.69, 0.29]}>
        <boxGeometry args={[0.17, 0.045, 0.06]} />
        {mat(color)}
      </mesh>
    );
  }
  return (
    <group>
      <mesh position={[0, 1.6, 0.2]} scale={[1, 0.62, 0.75]}>
        <sphereGeometry args={[0.31, 12, 8]} />
        {mat(color)}
      </mesh>
      <mesh position={[0, 1.69, 0.29]}>
        <boxGeometry args={[0.17, 0.045, 0.06]} />
        {mat(color)}
      </mesh>
    </group>
  );
}

function Extra({ style, color }) {
  if (!style || style === 'none') return null;
  if (style === 'cap') {
    return (
      <group>
        <mesh position={[0, 1.96, -0.01]} castShadow>
          <cylinderGeometry args={[0.36, 0.37, 0.16, 16]} />
          {mat(color)}
        </mesh>
        <mesh position={[0, 1.92, 0.28]} castShadow>
          <boxGeometry args={[0.42, 0.05, 0.26]} />
          {mat(color)}
        </mesh>
      </group>
    );
  }
  if (style === 'beanie') {
    return (
      <group>
        <mesh position={[0, 1.88, -0.01]} castShadow>
          <sphereGeometry args={[0.355, 14, 10, 0, Math.PI * 2, 0, Math.PI / 1.65]} />
          {mat(color)}
        </mesh>
        <mesh position={[0, 2.11, -0.01]} castShadow>
          <sphereGeometry args={[0.1, 8, 6]} />
          {mat(color)}
        </mesh>
      </group>
    );
  }
  return (
    <group>
      <mesh position={[0, 1.78, 0]}>
        <torusGeometry args={[0.35, 0.035, 6, 18, Math.PI]} />
        <meshLambertMaterial color="#2b2b30" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.35, 1.74, 0]} castShadow>
          <boxGeometry args={[0.09, 0.17, 0.14]} />
          <meshLambertMaterial color="#2b2b30" flatShading />
        </mesh>
      ))}
    </group>
  );
}

function Shoe({ style, color, x }) {
  if (style === 'boots') {
    return (
      <group>
        <mesh position={[x, 0.15, 0.05]} castShadow>
          <boxGeometry args={[0.18, 0.24, 0.3]} />
          {mat(color)}
        </mesh>
        <mesh position={[x, 0.03, 0.05]} castShadow>
          <boxGeometry args={[0.19, 0.06, 0.32]} />
          {mat('#222226')}
        </mesh>
      </group>
    );
  }
  if (style === 'loafers') {
    return (
      <mesh position={[x, 0.07, 0.06]} castShadow>
        <boxGeometry args={[0.17, 0.1, 0.28]} />
        {mat(color)}
      </mesh>
    );
  }
  if (style === 'sandals') {
    return (
      <group>
        <mesh position={[x, 0.035, 0.06]} castShadow>
          <boxGeometry args={[0.17, 0.05, 0.3]} />
          {mat(color)}
        </mesh>
        <mesh position={[x, 0.1, 0.1]} castShadow>
          <boxGeometry args={[0.17, 0.05, 0.06]} />
          {mat(color)}
        </mesh>
      </group>
    );
  }
  if (style === 'heels') {
    return (
      <group>
        <mesh position={[x, 0.08, 0.08]} castShadow>
          <boxGeometry args={[0.15, 0.08, 0.26]} />
          {mat(color)}
        </mesh>
        <mesh position={[x, 0.09, -0.06]} castShadow>
          <boxGeometry args={[0.05, 0.18, 0.05]} />
          {mat(color)}
        </mesh>
      </group>
    );
  }
  return (
    <group>
      <mesh position={[x, 0.1, 0.06]} castShadow>
        <boxGeometry args={[0.18, 0.12, 0.32]} />
        {mat(color)}
      </mesh>
      <mesh position={[x, 0.035, 0.06]} castShadow>
        <boxGeometry args={[0.19, 0.05, 0.34]} />
        {mat('#f2f0ea')}
      </mesh>
    </group>
  );
}

function TopDetails({ style, top, bodyR, skin }) {
  if (style === 'shirt') {
    return (
      <group>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.1, 1.48, bodyR * 0.55]} rotation={[0, 0, s * 0.5]} castShadow>
            <boxGeometry args={[0.16, 0.09, 0.2]} />
            {mat(top)}
          </mesh>
        ))}
        <mesh position={[0, 1.2, bodyR + 0.005]}>
          <boxGeometry args={[0.05, 0.5, 0.02]} />
          {mat('#e8e6e0')}
        </mesh>
      </group>
    );
  }
  if (style === 'hoodie') {
    return (
      <group>
        <mesh position={[0, 1.46, -0.2]} castShadow>
          <sphereGeometry args={[0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI / 1.8]} />
          {mat(top)}
        </mesh>
        <mesh position={[0, 1.04, bodyR + 0.01]}>
          <boxGeometry args={[0.3, 0.16, 0.04]} />
          {mat(top)}
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.06, 1.28, bodyR + 0.02]}>
            <boxGeometry args={[0.02, 0.2, 0.02]} />
            {mat('#e8e6e0')}
          </mesh>
        ))}
      </group>
    );
  }
  if (style === 'blazer') {
    return (
      <group>
        <mesh position={[0, 1.22, bodyR * 0.97]}>
          <boxGeometry args={[0.22, 0.48, 0.03]} />
          {mat('#e8e6e0')}
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.16, 1.36, bodyR * 0.95]} rotation={[0, 0, s * 0.35]} castShadow>
            <boxGeometry args={[0.14, 0.34, 0.05]} />
            {mat(top)}
          </mesh>
        ))}
        <mesh position={[0, 1.02, bodyR * 0.9]}>
          <sphereGeometry args={[0.03, 8, 6]} />
          {mat('#d9c48a')}
        </mesh>
      </group>
    );
  }
  if (style === 'sweater') {
    return (
      <mesh position={[0, 1.45, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.19, 0.1, 14]} />
        {mat(top)}
      </mesh>
    );
  }
  if (style === 'tank') {
    return (
      <group>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.13, 1.42, 0.02]} castShadow>
            <boxGeometry args={[0.07, 0.16, 0.3]} />
            {mat(top)}
          </mesh>
        ))}
      </group>
    );
  }
  if (style === 'sundress') {
    return (
      <group>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.12, 1.4, 0.02]} castShadow>
            <boxGeometry args={[0.05, 0.24, 0.3]} />
            {mat(top)}
          </mesh>
        ))}
        <mesh position={[0, 1.34, 0]}>
          <cylinderGeometry args={[bodyR * 1.02, bodyR * 1.02, 0.06, 14]} />
          {mat(top)}
        </mesh>
      </group>
    );
  }
  return null;
}

const EYE_TOP = 1.895;
const EYE_H = 0.212;

// The lid sits on the eyeball and drops over it; the lash follows its edge.
const LID = { x: 0.125, y: 1.789, z: 0.3 };

// Involuntary motion. One gesture at a time, never while walking, talking or
// watching whoever has the floor: a person doing two things at once reads as a
// broken puppet, not a person.
const IDLE = {
  glanceL: { dur: 1.5, yaw: -0.5, pitch: -0.02 },
  glanceR: { dur: 1.5, yaw: 0.5, pitch: -0.02 },
  watch: { dur: 2.3, yaw: -0.34, pitch: 0.4, arm: 0, armX: -1.15, armZ: 0.26 },
  scratch: { dur: 1.9, yaw: 0.2, pitch: -0.1, arm: 1, armX: -2.3, armZ: 0.55, roll: -0.12, jitter: 1 },
};

function makeRnd(seed) {
  let s = Math.floor(seed) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/* One frustum for every figure, rebuilt at most once per frame.
 *
 * Twenty-one figures each ran a full pose update every frame whether or not
 * they were on screen, and from the far end of the floor most of them are
 * behind the camera. The test is a bounding sphere against the camera's
 * frustum, which is a handful of dot products; the work it skips is the whole
 * body. A figure that comes back into view simply starts being drawn again -
 * nothing is unloaded and nobody is removed.
 */
const GREY = new THREE.Color('#8a8f98');
const greyMats = new Map();
function greyFor(mat) {
  let g = greyMats.get(mat.uuid);
  if (!g) {
    g = mat.clone();
    g.color.copy(mat.color).lerp(GREY, 0.72);
    g.transparent = true;
    g.opacity = 0.55;
    g.depthWrite = false;
    greyMats.set(mat.uuid, g);
  }
  return g;
}

const viewFrustum = new THREE.Frustum();
const viewProj = new THREE.Matrix4();
const figureSphere = new THREE.Sphere(new THREE.Vector3(), 1.1);
const figureAt = new THREE.Vector3();
let frustumFrame = -1;

function inView(camera, object, frameId) {
  if (frustumFrame !== frameId) {
    frustumFrame = frameId;
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    viewFrustum.setFromProjectionMatrix(viewProj);
  }
  object.getWorldPosition(figureAt);
  figureSphere.center.copy(figureAt);
  return viewFrustum.intersectsSphere(figureSphere);
}

export default function Figure({ look, anim, dim = false, explain = false, voiceUid = null }) {
  const rootRef = useRef();
  const dimRef = useRef(null);
  const mouthRef = useRef();
  const headRef = useRef();
  const lidRef = [useRef(), useRef()];
  const lashRef = [useRef(), useRef()];
  const legRef = [useRef(), useRef()];
  const kneeRef = [useRef(), useRef()];
  const armRef = [useRef(), useRef()];
  const idleRef = useRef({
    mode: 'rest',
    until: 2 + Math.random() * 5,
    t0: 0,
    w: 0,
    rnd: makeRnd(Math.random() * 1e6),
    blinkAt: 1.4 + Math.random() * 3.2,
    blinkT: -1,
    again: 0,
  });
  useFrame((state, delta) => {
    /* off screen: no pose work at all this frame. The figure keeps its last
     * pose and its place in the room; only the per-frame work is skipped. */
    const g0 = rootRef.current;
    if (g0 && !inView(state.camera, g0, Math.round(state.clock.elapsedTime * 60))) return;
    const a = anim && anim.current;
    const dt = Math.min(0.1, delta || 0.016);
    const now = state.clock.elapsedTime;
    // every driver of a limb is clamped to a real number in a real range: a
    // NaN scale or rotation on a limb draws as a spike off the screen, and the
    // walk values come from the network as well as from this page
    const num = (v, lo, hi, dflt) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
    const m = num(a && a.moving, 0, 1, 0);
    const cycle = num(a && a.cycle, -1e9, 1e9, 0);
    const sw = Math.sin(cycle) * m;
    const sit = num(a && a.sit, 0, 1, 0);
    // sitting: the hips drop onto the seat, the thighs go forward and level,
    // and the shins come back down to the floor so the feet rest on it
    legRef[0].current && (legRef[0].current.rotation.x = sw * 0.75 * (1 - sit) - 1.42 * sit);
    legRef[1].current && (legRef[1].current.rotation.x = -sw * 0.75 * (1 - sit) - 1.42 * sit);
    kneeRef[0].current && (kneeRef[0].current.rotation.x = 1.42 * sit + Math.max(0, sw) * 0.5 * (1 - sit));
    kneeRef[1].current && (kneeRef[1].current.rotation.x = 1.42 * sit + Math.max(0, -sw) * 0.5 * (1 - sit));
    // sitting has to read as sitting: hips down onto the seat, the body settled
    // back over the chair, and a slight lean toward the desk
    if (rootRef.current) {
      rootRef.current.position.y = -0.48 * sit;
      rootRef.current.position.z = -0.2 * sit;
      rootRef.current.rotation.x = 0.06 * sit;
    }

    const I = idleRef.current;
    /* the mouth reads the voice track's own meter, once per frame, so it moves
     * with the sound instead of with the SDK's two-second level report; the
     * prop stays as the fallback for anyone whose track we cannot meter */
    const live = voiceUid != null ? liveLevel(voiceUid) : null;
    const talk = live !== null ? Math.min(1, live * 3.2) : num(a && a.talk, 0, 1, 0);
    const attend = num(a && a.attend, 0, 1, 0);

    // a blink every few seconds, sometimes twice: the eyes have to look alive
    if (I.blinkT < 0 && now >= I.blinkAt) {
      I.blinkT = now;
      I.again = I.rnd() < 0.22 ? 1 : 0;
    }
    let blink = 0;
    if (I.blinkT >= 0) {
      const p = (now - I.blinkT) / 0.14;
      // the clock can restart under a stored blink start (a remount, a resize
      // that re-creates the loop), and a negative p drove the lid scale to a
      // large negative number: the eyelid sphere stretched into a bar that ran
      // off the top of the screen, one per member
      if (!(p >= 0) || p >= 1) {
        I.blinkT = -1;
        I.blinkAt = now + (I.again ? 0.17 : 2.4 + I.rnd() * 4.6);
      } else {
        blink = p < 0.42 ? p / 0.42 : (1 - p) / 0.58;
      }
    }
    const lid = Math.min(1, Math.max(0.06, 0.06 + 0.94 * blink));
    for (let i = 0; i < 2; i += 1) {
      if (lidRef[i].current) lidRef[i].current.scale.y = lid;
      if (lashRef[i].current) lashRef[i].current.position.y = EYE_TOP - EYE_H * blink;
    }

    // one small involuntary gesture, on this figure's own rhythm
    const busy = m > 0.06 || talk > 0.12 || attend > 0.45;
    if (busy) {
      I.mode = 'rest';
      I.until = now + 1.1 + I.rnd() * 2.2;
      I.w = Math.max(0, I.w - dt * 5);
    } else if (I.mode === 'rest') {
      if (now >= I.until) {
        const r = I.rnd();
        I.mode = r < 0.3 ? 'glanceL' : r < 0.6 ? 'glanceR' : r < 0.8 ? 'watch' : 'scratch';
        I.t0 = now;
      }
    } else {
      const g = IDLE[I.mode];
      const p = (now - I.t0) / g.dur;
      if (p >= 1) {
        I.mode = 'rest';
        I.until = now + 3.5 + I.rnd() * 6.5;
        I.w = 0;
      } else {
        I.w = Math.min(1, Math.min(p, 1 - p) * 5);
      }
    }
    const g = I.mode === 'rest' ? null : IDLE[I.mode];
    const w = g ? I.w : 0;
    let headYaw = 0;
    let headPitch = 0;
    let headRoll = 0;
    const armX = [0, 0];
    const armZ = [0, 0];
    if (g) {
      headYaw = (g.yaw || 0) * w;
      headPitch = (g.pitch || 0) * w;
      headRoll = (g.roll || 0) * w;
      if (g.arm !== undefined) {
        armX[g.arm] = g.armX * w;
        armZ[g.arm] = g.armZ * w + (g.jitter ? Math.sin(now * 15) * 0.09 * w : 0);
      }
    }
    if (headRef.current) {
      headRef.current.rotation.y = headYaw;
      headRef.current.rotation.x = headPitch;
      headRef.current.rotation.z = headRoll;
    }

    // playing table tennis: a stance over the table and a swing with the right
    // arm, driven by the match rather than by this figure's own idle. The swing
    // is a value that falls from 1 to 0 after the hit, so the arm travels from
    // low to high and comes back down on its own.
    const stance = num(a && a.stance, 0, 1, 0);
    const swing = num(a && a.swing, 0, 1, 0);
    const swingArc = Math.sin(swing * Math.PI); // 0 at the ends, 1 through the hit
    if (stance > 0.01) {
      legRef[0].current && (legRef[0].current.rotation.x = -0.18 * stance);
      legRef[1].current && (legRef[1].current.rotation.x = 0.18 * stance);
      kneeRef[0].current && (kneeRef[0].current.rotation.x = 0.34 * stance);
      kneeRef[1].current && (kneeRef[1].current.rotation.x = 0.34 * stance);
    }
    armRef[0].current && (armRef[0].current.rotation.x = -sw * 0.6 * (1 - sit) - 0.5 * sit + armX[0] - 0.35 * stance);
    armRef[1].current && (armRef[1].current.rotation.x = sw * 0.6 * (1 - sit) - 0.5 * sit + armX[1] - 0.9 * stance - 1.5 * swingArc);
    armRef[0].current && (armRef[0].current.rotation.z = armZ[0]);
    armRef[1].current && (armRef[1].current.rotation.z = armZ[1] - 0.35 * stance + 0.5 * swingArc);
    if (rootRef.current && stance > 0.01) rootRef.current.position.y = -0.48 * sit - 0.09 * stance;
    // explaining from the head of the table: one arm up and angled out as if
    // presenting, the other a little off the body, and a slow idle loop so he
    // reads as talking rather than posing
    if (explain) {
      const w = Math.sin(now * 1.5);
      if (armRef[1].current) {
        armRef[1].current.rotation.x = -1.18 + w * 0.08;
        armRef[1].current.rotation.z = -0.58 - w * 0.06;
      }
      if (armRef[0].current) {
        armRef[0].current.rotation.x = -0.2 + w * 0.05;
        armRef[0].current.rotation.z = 0.14;
      }
      if (mouthRef.current && !talk) {
        mouthRef.current.scale.y = 1 + (0.18 + 0.12 * Math.sin(now * 7)) * 2.6;
      }
    }
    // an open microphone: the mouth moves with the level
    if (mouthRef.current) {
      mouthRef.current.scale.y = 1 + talk * 2.6;
      if (!Number.isFinite(mouthRef.current.scale.y)) mouthRef.current.scale.y = 1;
      mouthRef.current.position.y = 1.672 - talk * 0.006;
    }
  });
  // Someone who is not in the app is still in the room, just not lit. Opacity
  // alone was too subtle to read on a busy floor, so the colours themselves go
  // grey and the figure loses most of its contrast against the desks.
  //
  // This used to mutate every material in place and set needsUpdate on each
  // one, on every presence change - and needsUpdate makes three.js rebuild the
  // program for that material, which is the multi-second stall that hit the
  // room every couple of seconds as presence arrived. Now each material gets one
  // grey twin, cached across figures and across flips, and the swap is an
  // assignment: no recompile, no allocation, no work when dim has not changed.
  useEffect(() => {
    const g = rootRef.current;
    if (!g) return;
    g.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if (!o.userData.baseMat || !dim) o.userData.baseMat = o.material;
    });
    dimRef.current = null;
  }, [look]);
  useEffect(() => {
    const g = rootRef.current;
    if (!g) return;
    if (dimRef.current === dim) return;
    dimRef.current = dim;
    g.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const base = o.userData.baseMat || o.material;
      o.userData.baseMat = base;
      o.material = dim ? greyFor(base) : base;
    });
  }, [dim, look]);
  const L = look && look.top ? look : lookOf({ avatar: look || {} });
  const skin = SKIN[L.skin];
  const hair = HAIR_COLORS[L.hairColor];
  const top = SHIRTS[L.top.color];
  const bottom = BOTTOMS[L.bottom.color];
  const shoe = SHOES[L.shoes.color];
  const bodyR = BUILD_R[L.build] || 0.31;
  const vol = VOL[L.volume] || 1;
  const legR = 0.1 + bodyR * 0.08;
  const onePiece = !!ONEPIECE[L.top.style];
  const sleeve = SLEEVES[L.top.style] || 'short';
  const torsoR = L.top.style === 'tank' ? bodyR * 0.9 : L.top.style === 'sweater' ? bodyR * 1.04 : bodyR;
  const legColour = L.bottom.style === 'skirt' || onePiece ? skin : bottom;
  const armX = torsoR + 0.075;
  const wide = L.bottom.style === 'wideleg';

  return (
    <group ref={rootRef} scale={[1, HEIGHT_S[L.height] || 1, 1]}>
      {[-1, 1].map((s, i) => (
        <group key={`legs${s}`} ref={legRef[i]} position={[0, 0.95, 0]}>
          <group position={[0, -0.95, 0]}>
            {/* thigh */}
            <mesh position={[s * 0.17, 0.735, 0]} castShadow>
              <capsuleGeometry args={[wide ? legR + 0.035 : legR, 0.25, 4, 8]} />
              {mat(legColour)}
            </mesh>
            {L.bottom.style === 'shorts' && !onePiece && (
              <mesh position={[s * 0.17, 0.82, 0]} castShadow>
                <capsuleGeometry args={[legR + 0.015, 0.18, 4, 8]} />
                {mat(bottom)}
              </mesh>
            )}
            {/* knee: the shin and the shoe swing from here */}
            <group ref={kneeRef[i]} position={[s * 0.17, 0.51, 0]}>
              <group position={[-s * 0.17, -0.51, 0]}>
                <mesh position={[s * 0.17, 0.26, 0]} castShadow>
                  <capsuleGeometry args={[wide ? legR + 0.035 : legR, 0.2, 4, 8]} />
                  {mat(legColour)}
                </mesh>
                <Shoe style={L.shoes.style} color={shoe} x={s * 0.17} />
              </group>
            </group>
          </group>
        </group>
      ))}

      {L.bottom.style === 'skirt' && !onePiece && (
        <group>
          <mesh position={[0, 0.99, 0]} castShadow>
            <cylinderGeometry args={[torsoR * 1.04, torsoR * 1.04, 0.09, 18]} />
            <meshLambertMaterial color={shade(bottom, -0.12)} flatShading />
          </mesh>
          <mesh position={[0, 0.86, 0]} castShadow>
            <cylinderGeometry args={[torsoR * 1.05, 0.4, 0.28, 20, 1, true]} />
            <meshLambertMaterial color={bottom} flatShading side={2} />
          </mesh>
          <mesh position={[0, 0.66, 0]} castShadow>
            <cylinderGeometry args={[0.4, 0.5, 0.3, 22, 1, true]} />
            <meshLambertMaterial color={bottom} flatShading side={2} />
          </mesh>
          <mesh position={[0, 0.52, 0]} castShadow>
            <cylinderGeometry args={[0.5, 0.505, 0.05, 22, 1, true]} />
            <meshLambertMaterial color={shade(bottom, 0.14)} flatShading side={2} />
          </mesh>
        </group>
      )}

      {onePiece && (
        <group>
          <mesh position={[0, 1.0, 0]} castShadow>
            <cylinderGeometry args={[torsoR * 1.04, torsoR * 1.04, 0.1, 18]} />
            <meshLambertMaterial color={shade(top, -0.14)} flatShading />
          </mesh>
          <mesh position={[0, 0.86, 0]} castShadow>
            <cylinderGeometry args={[torsoR * 1.05, 0.42, 0.3, 20, 1, true]} />
            <meshLambertMaterial color={top} flatShading side={2} />
          </mesh>
          <mesh position={[0, 0.63, 0]} castShadow>
            <cylinderGeometry args={[0.42, 0.56, 0.34, 22, 1, true]} />
            <meshLambertMaterial color={top} flatShading side={2} />
          </mesh>
          <mesh position={[0, 0.47, 0]} castShadow>
            <cylinderGeometry args={[0.56, 0.565, 0.06, 22, 1, true]} />
            <meshLambertMaterial color={shade(top, 0.18)} flatShading side={2} />
          </mesh>
        </group>
      )}

      <mesh position={[0, 1.2, 0]} castShadow>
        <capsuleGeometry args={[torsoR, 0.44, 4, 12]} />
        {mat(top)}
      </mesh>

      {[-1, 1].map((s) => (
        <mesh key={`shoulder${s}`} position={[s * (torsoR * 0.82), 1.4, 0]} castShadow>
          <sphereGeometry args={[torsoR * 0.34, 12, 10]} />
          {mat(sleeve === 'none' ? skin : top)}
        </mesh>
      ))}
      {[-1, 1].map((s, i) => (
        <group key={`arm${s}`} ref={armRef[i]} position={[s * armX, 1.42, 0]}>
         <group position={[-s * armX, -1.42, 0]}>
          <mesh position={[s * armX, 1.24, 0.02]} rotation={[0.1, 0, s * -0.08]} castShadow>
            <capsuleGeometry args={[0.085, sleeve === 'none' ? 0.4 : sleeve === 'short' ? 0.18 : 0.36, 4, 8]} />
            {mat(sleeve === 'none' ? skin : top)}
          </mesh>
          {sleeve === 'long' && (
            <mesh position={[s * (armX + 0.01), 1.06, 0.05]} rotation={[0.1, 0, s * -0.08]} castShadow>
              <cylinderGeometry args={[0.093, 0.093, 0.06, 12]} />
              {mat(shade(top, -0.1))}
            </mesh>
          )}
          {sleeve !== 'none' && (
            <mesh position={[s * (armX + 0.02), 1.0, 0.06]} rotation={[0.1, 0, s * -0.08]} castShadow>
              <capsuleGeometry args={[0.078, 0.2, 4, 8]} />
              {mat(skin)}
            </mesh>
          )}
          <mesh position={[s * (armX + 0.03), 0.92, 0.07]} castShadow>
            <sphereGeometry args={[0.08, 10, 8]} />
            {mat(skin)}
          </mesh>
         </group>
        </group>
      ))}

      <TopDetails style={L.top.style} top={top} bodyR={torsoR} skin={skin} />

      <mesh position={[0, 1.58, 0]}>
        <cylinderGeometry args={[0.1, 0.11, 0.14, 10]} />
        {mat(skin)}
      </mesh>
      <group position={[0, 1.58, 0]} scale={1.06}>
        <group position={[0, -1.58, 0]}>
          <group ref={headRef} position={[0, 1.58, 0]}>
          <group position={[0, -1.58, 0]}>
          <mesh position={[0, 1.76, 0]} scale={[1, 1.04, 0.97]} castShadow>
            <sphereGeometry args={[0.34, 20, 16]} />
            {mat(skin)}
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={`ear${s}`} position={[s * 0.33, 1.75, 0]}>
              <sphereGeometry args={[0.06, 8, 6]} />
              {mat(skin)}
            </mesh>
          ))}
          {[-1, 1].map((s, i) => (
            <group key={`eye${s}`}>
              <mesh position={[s * 0.125, 1.785, 0.265]} scale={[1, 1.25, 0.45]}>
                <sphereGeometry args={[0.085, 12, 10]} />
                <meshLambertMaterial color="#fdfbf8" />
              </mesh>
              <mesh position={[s * 0.128, 1.782, 0.305]} scale={[1, 1.1, 0.6]}>
                <sphereGeometry args={[0.058, 12, 10]} />
                <meshLambertMaterial color="#3a2a22" />
              </mesh>
              <mesh position={[s * 0.128, 1.775, 0.325]}>
                <sphereGeometry args={[0.028, 8, 8]} />
                <meshLambertMaterial color="#120e0c" />
              </mesh>
              <mesh position={[s * 0.148, 1.812, 0.332]}>
                <sphereGeometry args={[0.019, 6, 6]} />
                <meshLambertMaterial color="#ffffff" />
              </mesh>
              {/* the lid, hanging from the top of the eye and dropping over it */}
              <group ref={lidRef[i]} position={[LID.x * s, EYE_TOP, LID.z]}>
                <mesh position={[0, LID.y - EYE_TOP, 0]} scale={[1.02, 1.18, 0.55]}>
                  <sphereGeometry args={[0.098, 14, 10]} />
                  {mat(skin)}
                </mesh>
              </group>
              <mesh ref={lashRef[i]} position={[LID.x * s, EYE_TOP, 0.337]}>
                <boxGeometry args={[0.165, 0.016, 0.02]} />
                {mat(shade(skin, -0.22))}
              </mesh>
              <mesh position={[s * 0.128, 1.852, 0.3]} rotation={[0, 0, s * -0.12]}>
                <boxGeometry args={[0.13, 0.026, 0.02]} />
                {mat(hair)}
              </mesh>
            </group>
          ))}
          <mesh position={[0, 1.735, 0.325]}>
            <boxGeometry args={[0.05, 0.035, 0.03]} />
            <meshLambertMaterial color={shade(skin, -0.06)} />
          </mesh>
          <group ref={mouthRef} position={[0, 1.672, 0]}>
            {[-1, 1].map((s) => (
              <mesh key={`lip${s}`} position={[s * 0.035, 0, 0.318]} rotation={[0, 0, s * 0.35]}>
                <boxGeometry args={[0.07, 0.024, 0.03]} />
                <meshLambertMaterial color="#b5625a" />
              </mesh>
            ))}
          </group>
          {[-1, 1].map((s) => (
            <mesh key={`cheek${s}`} position={[s * 0.21, 1.66, 0.26]} rotation={[0, s * -0.4, 0]}>
              <circleGeometry args={[0.05, 10]} />
              <meshLambertMaterial color="#e79a8f" transparent opacity={0.35} />
            </mesh>
          ))}
          <Hair style={L.hair} color={hair} vol={vol} />
          <FacialHair style={L.facial} color={hair} />
          <Glasses style={L.glasses} />
          <Extra style={L.extra} color={top} />
          </group>
          </group>
        </group>
      </group>
    </group>
  );
}
