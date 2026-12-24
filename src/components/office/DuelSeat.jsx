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
import { DUEL_DOOR, seatAnchor } from '../../office/duelPlan.js';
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

export function DuelSeatView({
  seat = 0,
  table = 0,
  slots = [],
  over = false,
  onStand = null,
  panel = null,
  items = ['beer', 'cigarettes', 'glass', 'saw'],
}) {
  /* the anchor of the table this match claimed, not the room's middle */
  const anchor = useMemo(() => seatAnchor(seat, table), [seat, table]);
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
        <DuelRoom items={items} over={over} slots={slots} />
      </Canvas>
      {panel}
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

/* Standing in the room, before sitting down.
 *
 * The office camera cannot show this room - its floor is behind the building's
 * north wall from that angle - so a member who walks in through the marked door
 * would be looking at the office with nothing of the room in it. This is the
 * room from just inside its own door: the table in front, the lamp above it,
 * and the two things a member can do from here. */
export function DuelStandingView({
  onSit = null,
  onLeave = null,
  panel = null,
  items = ['beer', 'cigarettes', 'glass', 'saw'],
  greeterNear = false,
  onBrief = null,
  onSkip = null,
}) {
  const anchor = useMemo(
    () => ({ camera: [DUEL_DOOR.eye.x, DUEL_DOOR.eye.y, DUEL_DOOR.eye.z], lookAt: [DUEL_DOOR.lookAt.x, DUEL_DOOR.lookAt.y, DUEL_DOOR.lookAt.z] }),
    [],
  );
  return (
    <div className="duel-seat-view duel-standing-view" role="dialog" aria-label="In the duel room">
      <Canvas
        dpr={[1, 2]}
        shadows
        camera={{ position: anchor.camera, fov: 58, near: 0.05, far: 200 }}
        gl={{ antialias: true }}
      >
        <SeatAim anchor={anchor} />
        <color attach="background" args={['#0b0d10']} />
        <ambientLight intensity={0.3} />
        <DuelRoom items={items} onGreet={onBrief} />
      </Canvas>
      {panel}
      <div className="duel-seat-actions">
        {/* the man by the door offers himself only to somebody standing in
            front of him. Two answers, because a member who already knows the
            rules must not be walked through twelve lines to reach the table. */}
        {greeterNear && onBrief && (
          <button type="button" className="board-btn greeter-open" onClick={onBrief} dir="rtl">
            اسمع شرح اللعبة من البوّاب
          </button>
        )}
        {greeterNear && onSkip && (
          <button type="button" className="board-btn ghost greeter-skip" onClick={onSkip} dir="rtl">
            تخطّي الشرح
          </button>
        )}
        {!greeterNear && onSit && (
          <button type="button" className="board-btn" onClick={onSit}>
            Sit at the table
          </button>
        )}
        {onLeave && (
          <button type="button" className="board-btn" onClick={onLeave}>
            Back to the office
          </button>
        )}
      </div>
    </div>
  );
}

export default DuelSeatView;
