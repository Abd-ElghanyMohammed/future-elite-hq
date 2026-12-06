/*
 * ThreeOffice.jsx — the room.
 *
 * One desk and one character per member, name tags above every head, a rug at
 * the front of the room carrying the department name, and a camera that frames
 * the whole room from the room's own corners rather than from guessed numbers.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Html } from '@react-three/drei';
import * as THREE from 'three';
import { layOut, frameFor, ROOM_W, ROOM_D, DESK_W, DESK_D } from '../office/layout.js';

const WALL_H = 8.5;
const ELEV = 35 * (Math.PI / 180);
const CAM_R = 34;

const WOOD_A = '#c49a63';
const WOOD_B = '#b98b52';
const WALL = '#ded7c8';
const WALL_BAND = '#c9c1b0';
const SKIRT = '#3d3a34';
const CEIL = '#efeae0';
const RUG = '#d9d3c6';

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
      {planks.map((p, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, p.z]} receiveShadow>
          <planeGeometry args={[ROOM_W, p.d]} />
          <meshLambertMaterial color={p.tone} />
        </mesh>
      ))}
      {/* seams between the planks */}
      {planks.slice(1).map((p, i) => (
        <mesh key={`s${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, p.z - p.d / 2]}>
          <planeGeometry args={[ROOM_W, 0.06]} />
          <meshBasicMaterial color="#9a7444" transparent opacity={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function Walls() {
  return (
    <group>
      {/* back wall */}
      <mesh position={[0, WALL_H / 2, -ROOM_D / 2]} receiveShadow>
        <planeGeometry args={[ROOM_W, WALL_H]} />
        <meshLambertMaterial color={WALL} />
      </mesh>
      <mesh position={[0, WALL_H - 0.9, -ROOM_D / 2 + 0.02]}>
        <planeGeometry args={[ROOM_W, 1.8]} />
        <meshLambertMaterial color={WALL_BAND} />
      </mesh>
      <mesh position={[0, 0.28, -ROOM_D / 2 + 0.03]}>
        <planeGeometry args={[ROOM_W, 0.56]} />
        <meshLambertMaterial color={SKIRT} />
      </mesh>
      {/* wainscot rail and crown moulding */}
      <mesh position={[0, 1.35, -ROOM_D / 2 + 0.03]}>
        <planeGeometry args={[ROOM_W, 0.09]} />
        <meshLambertMaterial color="#c8c0ae" />
      </mesh>
      <mesh position={[0, WALL_H - 0.12, -ROOM_D / 2 + 0.03]}>
        <planeGeometry args={[ROOM_W, 0.22]} />
        <meshLambertMaterial color="#cfc7b5" />
      </mesh>
      {/* left wall */}
      <mesh position={[-ROOM_W / 2, WALL_H / 2, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[ROOM_D, WALL_H]} />
        <meshLambertMaterial color={WALL} />
      </mesh>
      <mesh position={[-ROOM_W / 2 + 0.02, WALL_H - 0.9, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[ROOM_D, 1.8]} />
        <meshLambertMaterial color={WALL_BAND} />
      </mesh>
      <mesh position={[-ROOM_W / 2 + 0.03, 0.28, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[ROOM_D, 0.56]} />
        <meshLambertMaterial color={SKIRT} />
      </mesh>
      {/* ceiling band */}
      <mesh position={[0, WALL_H, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ROOM_W, ROOM_D]} />
        <meshLambertMaterial color={CEIL} />
      </mesh>
    </group>
  );
}

function Window({ x }) {
  return (
    <group position={[x, 5.4, -ROOM_D / 2 + 0.06]}>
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

function Desk({ x, z }) {
  return (
    <group position={[x, 0, z]}>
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

function Character({ member, seat, showTag, tagScale, lift = 0 }) {
  const skin = pick(SKIN, member.id || member.display_name);
  const hair = pick(HAIR, (member.id || '') + 'h');
  const shirt = pick(SHIRT, (member.id || '') + 's');
  const ref = useRef();
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);

  useEffect(() => {
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) / 1000;
      if (ref.current) {
        ref.current.position.y = Math.sin(t * 1.6 + phase) * 0.025;
        ref.current.rotation.z = Math.sin(t * 1.1 + phase) * 0.012;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  return (
    <group position={[seat.x, 0, seat.z + 1.15]}>
      <group ref={ref}>
        {/* body */}
        <mesh position={[0, 0.95, 0]} castShadow>
          <capsuleGeometry args={[0.34, 0.62, 4, 10]} />
          <meshLambertMaterial color={shirt} flatShading />
        </mesh>
        {/* arms */}
        <mesh position={[-0.42, 0.92, 0.12]} rotation={[0.5, 0, 0.25]} castShadow>
          <capsuleGeometry args={[0.1, 0.5, 4, 8]} />
          <meshLambertMaterial color={shirt} flatShading />
        </mesh>
        <mesh position={[0.42, 0.92, 0.12]} rotation={[0.5, 0, -0.25]} castShadow>
          <capsuleGeometry args={[0.1, 0.5, 4, 8]} />
          <meshLambertMaterial color={shirt} flatShading />
        </mesh>
        {/* head */}
        <mesh position={[0, 1.72, 0]} castShadow>
          <sphereGeometry args={[0.34, 16, 12]} />
          <meshLambertMaterial color={skin} flatShading />
        </mesh>
        {/* hair */}
        <mesh position={[0, 1.84, -0.04]} castShadow>
          <sphereGeometry args={[0.36, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.9]} />
          <meshLambertMaterial color={hair} flatShading />
        </mesh>
      </group>
      {showTag && <NameTag member={member} scale={tagScale} lift={lift} />}
    </group>
  );
}

function NameTag({ member, scale, lift = 0 }) {
  return (
    <Html position={[0, 2.5 + lift, 0]} center distanceFactor={undefined} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div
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
        {member.display_name}
      </div>
    </Html>
  );
}

function Rug({ bounds, department, tagScale }) {
  const w = Math.min(ROOM_W - 1.5, bounds.w + 5.5);
  const d = Math.min(ROOM_D - 1.5, bounds.d + 5.0);
  return (
    <group>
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
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]}>
        <ringGeometry args={[Math.min(w, d) * 0.42, Math.min(w, d) * 0.43, 4]} />
        <meshBasicMaterial color="#cfc8ba" />
      </mesh>
      <Html
        position={[0, 0.02, d / 2 - 0.55]}
        center
        zIndexRange={[15, 0]}
        style={{ pointerEvents: 'none' }}
      >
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
    </group>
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

function Whiteboard({ x, z, rotY }) {
  return (
    <group position={[x, 2.5, z]} rotation={[0, rotY, 0]}>
      <mesh>
        <planeGeometry args={[4.6, 2.6]} />
        <meshBasicMaterial color="#cfd4d2" />
      </mesh>
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[4.3, 2.3]} />
        <meshBasicMaterial color="#f2f4f3" />
      </mesh>
      {/* scribbles */}
      {[
        [-1.2, 0.6, 1.5, 0.07],
        [-0.9, 0.25, 1.9, 0.06],
        [-1.3, -0.1, 1.2, 0.06],
        [0.9, -0.5, 1.4, 0.06],
      ].map(([bx, by, bw, bh], i) => (
        <mesh key={i} position={[bx, by, 0.03]}>
          <planeGeometry args={[bw, bh]} />
          <meshBasicMaterial color={i % 2 ? '#5b7fb3' : '#7a8a99'} />
        </mesh>
      ))}
    </group>
  );
}

function CameraRig({ focus, resetToken, controlsRef, span }) {
  const { camera, size } = useThree();
  const want = useRef({ target: new THREE.Vector3(0, 1.2, 0), zoom: 30 });
  const animating = useRef(false);

  useEffect(() => {
    const { zoom, lookY } = frameFor(size.width, size.height, span.w);
    if (focus && focus.x !== undefined) {
      want.current.zoom = zoom * 1.9;
      want.current.target.set(focus.x, 1.6, focus.z);
    } else {
      want.current.zoom = zoom;
      want.current.target.set(0, lookY, 0);
    }
    animating.current = true;
  }, [focus, resetToken, size.width, size.height, span && span.w]);

  useEffect(() => {
    let raf;
    const tick = () => {
      const c = controlsRef.current;
      if (c && animating.current) {
        camera.zoom += (want.current.zoom - camera.zoom) * 0.12;
        c.target.lerp(want.current.target, 0.12);
        camera.updateProjectionMatrix();
        c.update();
        if (Math.abs(want.current.zoom - camera.zoom) < 0.05 && c.target.distanceTo(want.current.target) < 0.02) {
          animating.current = false;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [camera, controlsRef]);

  return null;
}

export default function ThreeOffice({ members, me, department, onOpenBoard, boardUnread = 0 }) {
  const wrapRef = useRef(null);
  const controlsRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [focus, setFocus] = useState(null);
  const [resetToken, setResetToken] = useState(0);
  const [isFull, setIsFull] = useState(false);
  const [fsError, setFsError] = useState('');

  const narrow = size.w > 0 && size.w < 520;
  const { rows, seats, bounds } = useMemo(() => layOut(members, { narrow }), [members, narrow]);

  useEffect(() => {
    const el = wrapRef.current;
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
  const tagScale = crowded ? (size.w < 520 ? 0.7 : 0.9) : size.w < 520 ? 1.7 : size.w < 900 ? 1.4 : 1;

  const goFullscreen = async () => {
    setFsError('');
    const el = wrapRef.current;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      const target = el || document.documentElement;
      const req = target.requestFullscreen || target.webkitRequestFullscreen || target.msRequestFullscreen;
      if (!req) throw new Error('unsupported');
      await req.call(target);
    } catch (e) {
      // some browsers refuse the element call but allow the document one
      try {
        const doc = document.documentElement;
        const req = doc.requestFullscreen || doc.webkitRequestFullscreen;
        if (!req) throw e;
        await req.call(doc);
      } catch {
        setFsError('Fullscreen is not available in this browser.');
      }
    }
  };

  const mySeat = me ? seats[me.id] : null;

  return (
    <div className="office-wrap" ref={wrapRef}>
      {size.w > 0 && (
        <Canvas
          shadows
          dpr={[1, 2]}
          orthographic
          camera={{ position: [0, 18, 26], zoom: 30, near: -200, far: 400 }}
          gl={{ antialias: true }}
          onCreated={({ gl }) => {
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
            // react-three writes touch-action:auto inline; without this a finger
            // drag on the room scrolls the page instead of orbiting it
            gl.domElement.style.setProperty('touch-action', 'none', 'important');
          }}
          style={{ width: '100%', height: '100%', touchAction: 'none' }}
        >
          <color attach="background" args={['#EDE6DA']} />
          <CameraRig focus={focus} resetToken={resetToken} controlsRef={controlsRef} span={bounds} />
          <OrbitControls
            ref={controlsRef}
            makeDefault
            enableDamping
            dampingFactor={0.09}
            rotateSpeed={0.55}
            zoomSpeed={0.7}
            panSpeed={0.6}
            minZoom={8}
            maxZoom={90}
            enablePan
            touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
          />

          <ambientLight intensity={0.85} />
          <directionalLight
            position={[-12, 22, 14]}
            intensity={1.15}
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-left={-24}
            shadow-camera-right={24}
            shadow-camera-top={24}
            shadow-camera-bottom={-24}
          />
          <directionalLight position={[10, 12, -8]} intensity={0.35} />

          <Floor />
          <Walls />
          <Window x={-6.5} />
          <Window x={6.5} />
          <Rug bounds={bounds} department={department} tagScale={Math.min(tagScale, 1.5)} />

          {/* furnishing: what makes it read as an office rather than a diagram */}
          <Bookshelf x={-8.6} z={-ROOM_D / 2 + 0.5} />
          <Bookshelf x={8.6} z={-ROOM_D / 2 + 0.5} />
          <Whiteboard x={0} z={-ROOM_D / 2 + 0.12} rotY={0} />
          <FloorLamp x={-ROOM_W / 2 + 1.6} z={-ROOM_D / 2 + 2.2} />
          <FloorLamp x={ROOM_W / 2 - 1.6} z={-ROOM_D / 2 + 2.2} />
          <SideTable x={ROOM_W / 2 - 2.4} z={-ROOM_D / 2 + 5.4} />
          <SideTable x={-ROOM_W / 2 + 2.4} z={-ROOM_D / 2 + 5.4} />

          {rows.map((row, ri) =>
            row.members.map((m) => {
              const seat = seats[m.id];
              if (!seat) return null;
              return <Desk key={`d-${m.id}`} x={seat.x} z={seat.z} />;
            }),
          )}
          {rows.map((row, ri) =>
            row.members.map((m, ci) => {
              const seat = seats[m.id];
              if (!seat) return null;
              return (
                <Character
                  key={`c-${m.id}`}
                  member={m}
                  seat={seat}
                  showTag
                  tagScale={tagScale}
                  lift={(ri % 2 === 1 ? 0.85 : 0) + (ci % 2 === 1 ? 0.5 : 0)}
                />
              );
            }),
          )}

          <ContactShadows position={[0, 0.02, 0]} opacity={0.35} scale={ROOM_W + 6} blur={2.4} far={6} />
        </Canvas>
      )}

      <div className="office-hud">
        <button className="pill" onClick={() => onOpenBoard && onOpenBoard()}>
          Team board{boardUnread ? <span className="pill-badge">{boardUnread}</span> : null}
        </button>
        <div className="hud-right">
          <button className="hud-btn" onClick={() => setFocus(mySeat ? { x: mySeat.x, z: mySeat.z } : null)}>
            My desk
          </button>
          <button
            className="hud-btn"
            onClick={() => {
              setFocus(null);
              setResetToken((t) => t + 1);
            }}
          >
            Reset view
          </button>
          <button className="hud-btn" onClick={goFullscreen}>
            {isFull ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
        </div>
      </div>
      {fsError && <div className="fs-error">{fsError}</div>}
    </div>
  );
}
