/*
 * Props.jsx — the things a member stands at or reads: their desk, the board the
 * team writes on, and the little helpers that place and seed them.
 *
 * The desk and the board are drawn from what they are given. The colours and
 * measurements they need are here because nothing else in the office uses them.
 */
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { boardNoteLayout } from '../../office/notes.js';
import { DESK_W, DESK_D, ROOMS as PLAN_ROOMS, aisleOf } from '../../office/plan.js';
import { blocked } from '../../office/collide.js';
import { drawBoard } from './Rooms.jsx';
import { postTitle, postAuthorName, postText } from '../../lib/posts.js';
import { toneOf } from '../../lib/notes.js';

export const BOARD_W = 8.6;
export const BOARD_H = 4.4;
export const BOARD_Y = 2.9;
export const BOARD_X = 24.5;
export const BOARD_Z = 0;
export const BOARD_STAND = { x: 21.2, z: 0 };
export const BOARD_READ_FROM = { x: 20.5, z: 0 };
export const BOARD_LOOK = { x: BOARD_X - 0.1, y: BOARD_Y - 0.1, z: BOARD_Z };
export const BOARD_CW = 1024;
export const BOARD_CH = 524;
export const NOTE_PAPER = ['#fffdf4', '#f6fbf4', '#fff7ec', '#f7f9ff', '#fdf6f9', '#f5fbfb'];
export const SKIN = ['#e8c39e', '#d9a97c', '#b9825a', '#8d5f3f', '#f0d3b6'];
export const HAIR = ['#2b2320', '#4a3327', '#171314', '#6b4a2f', '#8a8a8a'];
export const SHIRT = ['#4f6fa8', '#7a5c9e', '#3f8a72', '#b4685a', '#546a8c', '#a8823f'];

export function Desk({ x, z }) {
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

export function Whiteboard({ x, z, rotY, unread = 0, posts = [], reading = false, index = 0, wide = false, small = false, onPick, pickable = false }) {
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

export function stageSpot(seat, seats, meId) {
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

export function pick(list, seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 9973;
  return list[h % list.length];
}
