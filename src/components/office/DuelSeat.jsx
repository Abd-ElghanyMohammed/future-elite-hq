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
import { DUEL_DOOR, DUEL_SPOT, seatAnchor } from '../../office/duelPlan.js';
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

/* The other player, seated across the table.
 *
 * The seat view drew the room and the two chairs and nobody in them, so a
 * seated player looked at an empty chair across the table - and the law that
 * says each player sees the other's covered face could not hold, whatever the
 * camera did. The figure is primitives, like the props: shoulders and arms on
 * the chair, a head, and a mask over the face with the eyes left as slits. The
 * mask sits on the local +z face, so `facing` turns it toward the table from
 * either seat.
 */
function SeatedOpponent({ x, z, facing }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      <mesh position={[0, 0.92, 0]} castShadow>
        <boxGeometry args={[0.46, 0.62, 0.28]} />
        <meshLambertMaterial color="#2f3640" />
      </mesh>
      <mesh position={[0, 1.19, 0]} castShadow>
        <boxGeometry args={[0.56, 0.13, 0.31]} />
        <meshLambertMaterial color="#3a434f" />
      </mesh>
      <mesh position={[-0.26, 1.02, 0.13]} rotation={[0.55, 0, 0]} castShadow>
        <boxGeometry args={[0.13, 0.44, 0.15]} />
        <meshLambertMaterial color="#2a313a" />
      </mesh>
      <mesh position={[0.26, 1.02, 0.13]} rotation={[0.55, 0, 0]} castShadow>
        <boxGeometry args={[0.13, 0.44, 0.15]} />
        <meshLambertMaterial color="#2a313a" />
      </mesh>
      <mesh position={[0, 1.29, 0]}>
        <cylinderGeometry args={[0.07, 0.08, 0.11, 12]} />
        <meshLambertMaterial color="#8d6a52" />
      </mesh>
      <mesh position={[0, 1.43, 0]} castShadow>
        <sphereGeometry args={[0.135, 20, 16]} />
        <meshLambertMaterial color="#8d6a52" />
      </mesh>
      {/* the covered face */}
      <mesh position={[0, 1.42, 0.1]}>
        <boxGeometry args={[0.21, 0.18, 0.06]} />
        <meshLambertMaterial color="#c9ced6" />
      </mesh>
      <mesh position={[-0.055, 1.46, 0.135]}>
        <boxGeometry args={[0.05, 0.024, 0.012]} />
        <meshLambertMaterial color="#11141a" />
      </mesh>
      <mesh position={[0.055, 1.46, 0.135]}>
        <boxGeometry args={[0.05, 0.024, 0.012]} />
        <meshLambertMaterial color="#11141a" />
      </mesh>
    </group>
  );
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
  /* the seat across the table, where the other player sits */
  const far = useMemo(() => seatAnchor(1 - seat, table), [seat, table]);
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
        <DuelRoom items={items} over={over} slots={slots}>
          {far && (
            <SeatedOpponent
              x={far.position[0] - DUEL_SPOT.x}
              z={far.position[2] - DUEL_SPOT.z}
              facing={far.facing}
            />
          )}
        </DuelRoom>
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
