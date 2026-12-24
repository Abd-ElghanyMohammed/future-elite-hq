/*
 * DuelSeat.jsx — the member's own eyes at the table.
 *
 * The office camera is orthographic and looks down from outside; a person
 * sitting at a table needs a perspective eye at head height, looking across.
 * So this swaps the default camera for one of its own while it is mounted, the
 * same way the film rig does, and puts the ortho camera back when it leaves.
 *
 * It is the seated view only: who is allowed to sit, and what happens once both
 * seats are filled, belongs to the match. This is the piece the walk-up trigger
 * opens, so the room can be entered and looked out of before a match exists.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { seatAnchor } from '../../office/duelPlan.js';

export function DuelSeatCamera({ seat = 0, fov = 52 }) {
  const { camera, set, size } = useThree();
  const mine = useRef(null);

  useEffect(() => {
    const before = camera;
    const persp = new THREE.PerspectiveCamera(fov, 1, 0.05, 200);
    mine.current = persp;
    set({ camera: persp });
    return () => {
      mine.current = null;
      set({ camera: before });
      before.updateProjectionMatrix();
    };
  }, []);

  useFrame(() => {
    const anchor = seatAnchor(seat);
    const cam = mine.current;
    if (!anchor || !cam) return;
    cam.aspect = size.width / Math.max(1, size.height);
    cam.position.set(anchor.camera[0], anchor.camera[1], anchor.camera[2]);
    cam.lookAt(new THREE.Vector3(anchor.lookAt[0], anchor.lookAt[1], anchor.lookAt[2]));
    cam.updateProjectionMatrix();
  });

  return null;
}

export default DuelSeatCamera;
