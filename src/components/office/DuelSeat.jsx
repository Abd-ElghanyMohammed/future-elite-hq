/*
 * DuelSeat.jsx — the member's own eyes at the table.
 *
 * The office camera is orthographic and looks down from outside; a person
 * sitting at a table needs a perspective eye at head height, looking across.
 *
 * The first version of this swapped the default camera inside the office canvas
 * and rendered nothing at all when it took over: an office rig that stands down
 * plus a camera the render loop never picked up is a frame with no camera in it.
 * So this does what the table tennis match already does and is proven by: its
 * own canvas, over the office, with its own perspective camera. Nothing to
 * attach, nothing to swap, and if it fails it fails visibly rather than black.
 *
 * It is the seated view only: who may sit, and what happens once both seats are
 * filled, belongs to the match.
 */
import { useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { seatAnchor } from '../../office/duelPlan.js';
import DuelRoom from './DuelRoom.jsx';

/* Point the canvas's own camera at the other seat. This runs on the camera the
 * Canvas made, so there is no swap to get wrong. */
function SeatAim({ anchor }) {
  const { camera } = useThree();
  useEffect(() => {
    if (!anchor) return;
    camera.position.set(anchor.camera[0], anchor.camera[1], anchor.camera[2]);
    camera.lookAt(new THREE.Vector3(anchor.lookAt[0], anchor.lookAt[1], anchor.lookAt[2]));
    camera.updateProjectionMatrix();
  }, [camera, anchor]);
  return null;
}

export function DuelSeatView({ seat = 0, onStand = null, items = ['beer', 'cigarettes', 'glass', 'saw'] }) {
  const anchor = useMemo(() => seatAnchor(seat), [seat]);
  if (!anchor) return null;
  return (
    <div className="duel-seat-view" role="dialog" aria-label="At the table">
      <Canvas
        dpr={[1, 2]}
        shadows
        camera={{ position: anchor.camera, fov: 52, near: 0.05, far: 200 }}
        gl={{ antialias: true }}
      >
        <SeatAim anchor={anchor} />
        <color attach="background" args={['#0b0d10']} />
        <ambientLight intensity={0.32} />
        <DuelRoom items={items} />
      </Canvas>
      {onStand && (
        <div className="duel-seat-actions">
          <button type="button" className="board-btn" onClick={onStand}>
            Stand up from the table
          </button>
        </div>
      )}
    </div>
  );
}

export default DuelSeatView;
