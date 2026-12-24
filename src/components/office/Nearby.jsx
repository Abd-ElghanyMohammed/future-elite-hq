/*
 * Nearby.jsx — the small pieces that watch where a member is standing.
 *
 * Each one samples the member's own position every few frames and reports
 * whether they are close enough to something to be offered it: the board, the
 * desk, the table. They draw nothing themselves, and they live here so the
 * office component is about the office rather than about proximity tests.
 */
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { TT_SPOT } from '../TableTennis.jsx';
import { BOARD_STAND } from './Props.jsx';

export function WalkSurface({ onPick, enabled }) {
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

export function WalkMarker({ target }) {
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

export function BoardNear({ me, seat, posRef, onNear }) {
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

export function TtNear({ me, posRef, onNear }) {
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

export function DeskNear({ me, seat, posRef, onNear, fallback }) {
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
