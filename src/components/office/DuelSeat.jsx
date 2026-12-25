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
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { DUEL_DOOR, DUEL_SPOT, seatAnchor } from '../../office/duelPlan.js';
import DuelRoom from './DuelRoom.jsx';
import { useDuelModel } from '../../office/duelModels.js';
import { useHeld, GRIP_TIME } from '../../office/duelHeld.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { play } from '../../lib/sound.js';
import { useFace } from '../../office/duelFace.js';
import { RoundedBox } from '@react-three/drei';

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
function SeatedOpponent({ x, z, facing, up = false }) {
  return (
    <group position={[x, 0, z]} rotation={[0, facing, 0]}>
      {/* The face he approved, and nothing else.
       *
       * The figure here used to be built from primitives - a torso, shoulders,
       * two arms, a neck, a head and a bone mask in code - because the room
       * needed somebody sitting across the table and there was no character to
       * put there. He had the face rebuilt and approved it, so the code mask and
       * the body under it are gone: what sits in the chair now is the skull, at
       * the height the old head sat at, and the dark does the rest.
       */}
      <SkullFace />
      <WeaponHands up={up} />
    </group>
  );
}

/* The approved skull, or the code mask if the file cannot be had.
 *
 * skull_mask_grime3.glb: one shell, 1182 vertices, a single baked material, and
 * its origin on the base of the jaw. 0.246 wide, 0.294 tall, so it needs no
 * scale in this room - it is a head. It sits where the old head sat, with its
 * jaw at y 1.29 and its face on +z, the way every prop in the room faces. */
function SkullFace() {
  const face = useFace();
  /* the shell's face is on its own -z, so it is turned to look at the table */
  if (face) return <primitive object={face} position={[0, 1.29, 0.02]} rotation={[0, Math.PI, 0]} />;
  return <CodeMask />;
}

function CodeMask() {
  return (
    <group position={[0, 1.42, 0.1]}>
      <mesh castShadow>
        <boxGeometry args={[0.235, 0.255, 0.085]} />
        <meshLambertMaterial color="#d9d2c2" emissive="#4a4740" emissiveIntensity={0.55} />
      </mesh>
      <mesh position={[0, 0.098, 0.028]}>
        <boxGeometry args={[0.245, 0.05, 0.06]} />
        <meshLambertMaterial color="#e6dfce" emissive="#4f4b42" emissiveIntensity={0.55} />
      </mesh>
      <mesh position={[-0.062, 0.036, 0.048]}>
        <sphereGeometry args={[0.057, 18, 14]} />
        <meshBasicMaterial color="#06070a" />
      </mesh>
      <mesh position={[0.062, 0.036, 0.048]}>
        <sphereGeometry args={[0.057, 18, 14]} />
        <meshBasicMaterial color="#06070a" />
      </mesh>
      <mesh position={[0, -0.028, 0.046]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.045, 0.045, 0.02]} />
        <meshBasicMaterial color="#06070a" />
      </mesh>
      <mesh position={[0, -0.093, 0.046]}>
        <boxGeometry args={[0.205, 0.072, 0.018]} />
        <meshBasicMaterial color="#06070a" />
      </mesh>
      {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((i) => (
        <mesh
          key={`tooth${i}`}
          position={[i * 0.022, -0.093 + (i % 2 === 0 ? 0.011 : -0.011), 0.054]}
          rotation={[0, 0, i % 2 === 0 ? 0.36 : -0.36]}
        >
          <boxGeometry args={[0.013, 0.06, 0.012]} />
          <meshLambertMaterial color="#efe9db" emissive="#4b4840" emissiveIntensity={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/* The weapon is held only when it is used.
 *
 * A gun that is always pointed across the table is wallpaper: the turn stops
 * meaning anything, because a man aiming at you all night is a man you stop
 * looking at. So the hands rest flat on the felt, and the weapon comes up into
 * them for the shot and goes down again after it.
 *
 * Built along the group's own +z, which every seat points at the table, so one
 * set of pieces serves both players: the opponent's come over the far edge, the
 * member's own out of the near edge, and neither needs a second code path. */
const SHOT_HOLD_MS = 900;

/* rest: whether to draw the player's own hands lying on the felt when the
 * weapon is down. Off in the seat view - from a camera above the table they
 * were two unlit slabs and two black bars across the bottom of the frame, not
 * hands, and the pair of room-side counters is what the eye should find there
 * instead. */
function WeaponHands({ tint = '#8d6a52', sleeve = '#2a313a', up = false, rest = false, pose = 'aim', pickupAt = null, shot = null }) {
  /* The held assembly rides the camera. It is put there by hand rather than by
   * props because the shot re-renders every few hundred milliseconds, and a
   * transform written as a prop is written again on every one of those renders;
   * an effect that runs when `up` changes is not. */
  const { camera } = useThree();
  const holdRef = useRef(null);
  const homeRef = useRef(null);
  const tmp = useMemo(() => ({
    m: new THREE.Matrix4(),
    world: new THREE.Matrix4(),
    local: new THREE.Matrix4(),
    p: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    s: new THREE.Vector3(),
    e: new THREE.Euler(),
  }), []);
  /* Set every frame, not once: the shot re-renders this component several times
   * a second, and anything written as a prop or from a one-shot effect is put
   * back where it was by the next render. The held assembly's world transform
   * is the camera's, times the hold - so it is recomputed from the camera each
   * frame and converted into the parent's space, and it stays put. */
  useFrame(() => {
    const g = holdRef.current;
    if (!g) return;
    if (!homeRef.current) homeRef.current = g.parent;
    if (!up) {
      if (homeRef.current && g.parent !== homeRef.current) homeRef.current.add(g);
      g.position.set(0, 0.755, 0);
      g.rotation.set(0, 0, 0);
      g.scale.setScalar(1);
      return;
    }
    tmp.p.fromArray(HOLD.position);
    if (HOLD.quaternion) tmp.q.fromArray(HOLD.quaternion);
    else tmp.q.setFromEuler(tmp.e.set(...HOLD.rotation));
    tmp.s.setScalar(HOLD.scale);
    tmp.m.compose(tmp.p, tmp.q, tmp.s);
    camera.updateMatrixWorld();
    tmp.world.multiplyMatrices(camera.matrixWorld, tmp.m);
    const parent = g.parent;
    parent.updateMatrixWorld();
    tmp.local.copy(parent.matrixWorld).invert().multiply(tmp.world);
    tmp.local.decompose(g.position, g.quaternion, g.scale);
  });
  /* The hold: where a first-person weapon is actually seen. The resting hands
   * stay on the felt at the seat's own spot; when the weapon comes up, the
   * whole assembly goes to HOLD - down and to the player's right, the butt
   * less than half a metre from the eye, and the barrel laid on the line to
   * the other player's head. The gun is then seen from behind and beside
   * itself, converging toward the middle of the frame, with the fore-end hand
   * further along the barrel and in view. */
  return (
    <group name="weaponHold" ref={holdRef}>
      {/* The forearms. Each comes up out of the dark from behind its own grip:
          the right to the wrist under the stock, the left across to the wrist
          under the fore-end. They used to run along the gun's own line, which
          is what put an arm over the top of it. */}
      {/* One forearm, and only the lower part of it: it comes up out of the
          bottom of the frame to the wrist and is cut there, so there is no
          elbow and no upper arm in a first-person view. */}
      {!up && rest && (
        <>
          <mesh position={[0.15, 0.01, 0.42]} rotation={[-0.16, 0.14, 0]} castShadow>
            <boxGeometry args={[0.085, 0.085, 0.5]} />
            <meshLambertMaterial color={sleeve} />
          </mesh>
          <mesh position={[-0.12, 0.01, 0.56]} rotation={[-0.1, -0.5, 0]} castShadow>
            <boxGeometry args={[0.08, 0.08, 0.46]} />
            <meshLambertMaterial color={sleeve} />
          </mesh>
        </>
      )}
      {/* No forearm when the weapon is up. His word: the hand and nothing
          else, the way the dealer's hand reads - a glove closed on the stock
          with nothing under it. Every attempt at a limb (a black box, then a
          tapered pale cylinder) read as a table leg or a pipe; the hand on its
          own reads as a hand. The glove is capped at the wrist, so nothing
          hollow shows. */}
      {!up && rest && (
        <>
          {/* resting: two hands lying on the felt, close together and low, so
              the near edge of the table cuts them the way your own hands are cut
              by a real table. Flatter and further in than the first version,
              which read as two slabs floating over the edge. */}
          <mesh position={[0.075, 0.026, 0.9]} rotation={[0, 0.06, 0]} castShadow>
            <boxGeometry args={[0.115, 0.03, 0.2]} />
            <meshLambertMaterial color={tint} emissive="#4b473f" />
          </mesh>
          <mesh position={[-0.055, 0.026, 0.92]} rotation={[0, 0.16, 0]} castShadow>
            <boxGeometry args={[0.115, 0.03, 0.2]} />
            <meshLambertMaterial color={tint} emissive="#4b473f" />
          </mesh>
          {/* the fingers, so a hand has an end and not just an edge */}
          {[-0.03, 0.0, 0.03].map((dx, i) => (
            <mesh key={`rest-finger${i}`} position={[0.075 + dx, 0.022, 1.0]}>
              <boxGeometry args={[0.026, 0.022, 0.06]} />
              <meshLambertMaterial color={tint} emissive="#4b473f" />
            </mesh>
          ))}
        </>
      )}
      {up && (
        <>
          {/* The room's one lamp is over the table, so a weapon raised to eye
              height sits in its shadow and the whole shape merges with the dark.
              These two travel with the hold and do nothing else: a warm rim from
              the pendant's own direction, and a cool fill from the player's side
              so the receiver, the barrel and both hands separate from the room.
              They are short-range on purpose - they light the gun, not the room. */}
          <pointLight position={[-1.0, 0.9, 0.45]} intensity={1.5} distance={3.2} decay={2} color="#ffe8c8" />
          {/* grazing light along the top of the gun: without it the receiver
              and barrel are one black silhouette and the weapon stops reading */}
          <pointLight position={[-0.05, 0.42, 0.95]} intensity={2.4} distance={2.2} decay={2} color="#ffe2b8" />
          <pointLight position={[-0.4, -0.2, 0.9]} intensity={0.7} distance={2.4} decay={2} color="#c8d6e8" />
          <HeldRig pose={pose} pickupAt={pickupAt} shot={shot} />
        </>
      )}
    </group>
  );
}

/* The hands that hold it.
 *
 * Two boxes until the modelled hands arrived. Now each is a rigged hand from
 * hands.glb, posed by the clip for the part of the gun it closes on: the right
 * on the stock wrist, the left on the fore-end.
 *
 * The pose comes from the file; the placement is here, because the clips were
 * authored in a scene where the gun is not this gun's transform. Each grip is
 * written as a rotation and a position in the same space the weapon is placed
 * in, and both are measured against the gun's own sections:
 *   - stock wrist, z 0.682..0.721, 36 wide and 54 tall, its right face at
 *     x 0.108 and its middle at y 0.029;
 *   - fore-end, z 0.914..1.030, 48.6 wide and 62 tall, its underside at
 *     y -0.0005 and its middle at x 0.09.
 *
 * The rotations are the whole of the "arm over the top" problem. As authored,
 * each hand arrives palm up with the fingers down the gun's own length, which
 * reads as a hand hanging under the weapon. The right hand is turned so its
 * palm faces the stock's right face and its fingers point down and around; the
 * left keeps its palm up under the fore-end and is turned so its fingers cross
 * the gun instead of running along it.
 *
 * Until the file lands, and if it fails to load, the two code hands draw. */
/* The hold, in the seat's own frame: +z is across the table, +y up, and the
 * player's right is -x. The barrel is laid on the line from the eye to the
 * other player's head at (0, 1.29, 3.10) - a yaw of 0.05 and 3.8 degrees up -
 * and the assembly is pushed out along that line until the butt is about a
 * metre from the eye. The stock then leaves the bottom of the frame as a
 * diagonal instead of filling it: what sits in the lower right is the
 * receiver and the fore-end, a hand on each, the trigger hand at the edge of
 * the frame and the fore-end hand in toward the middle, and the muzzle still
 * converging on the other player. */
/* The hold, framed so the seat camera sees the weapon in profile rather than
 * end-on: the butt is down and to the player's right, further from the eye than
 * the barrel, and the gun lies on a diagonal across the lower frame, so the
 * eye reads barrel, fore-end, receiver and stock along their length. The axis
 * still passes through the other player's head - (0, 1.275, 2.16) in this
 * frame - so the weapon reads as held toward the dealer, not laid on the
 * table. Earlier numbers aimed the axis near the eye itself, which put the
 * butt's end cap in the middle of the frame as the largest shape in it. */
/* The hold, in the camera's own frame: 0.71 m in front of the eye, the weapon's
 * origin at the middle of the stock. These are the numbers the Blender scene was
 * measured at, and Blender's camera frame is three.js's - the camera looks down
 * -z and up is +y in both - so they drop in without conversion. The held
 * assembly is a child of the camera, which is what a first-person weapon is. */
export const HOLD = {
  position: [0.12545, -0.25745, -0.70809],
  quaternion: [-0.00433, 0.9691, 0.24563, -0.02221],
  scale: 1,
};

/* The other hold: the shot at yourself.
 *
 * His spec: the hand takes the weapon off the table, brings it right up under
 * the face, and the muzzle is in frame - the same hand, the same grip, a
 * different place for the gun. So this is the same assembly with its own
 * transform, not a second weapon: closer to the eye, turned so the barrel comes
 * back toward the player instead of across the table, and low enough that the
 * muzzle sits in the lower middle of the frame rather than over the opponent. */
export const HOLD_SELF = { position: [-0.22, 0.62, 1.02], rotation: [1.05, 0.12, 0.06] };
/* Both shots are clips on the rigged hand now - the aim hold is raise and
 * the shot at yourself is selfshot - so the camera-frame hold this file used
 * to carry is gone. A group that rides the camera was never the right answer
 * once the hand could carry the weapon itself. */

/* His rejection of the old pose, 01:29: the hand has to come at the weapon from
 * the side and wrap it, the way the dealer's does, not sit on it from behind.
 * The old turn put the back of the glove at the player and the palm into the far
 * face, so the fingers crossed the top and the hand read as laid on the gun.
 * This turn rolls the hand a quarter about the weapon's length: the palm goes on
 * the stock's near side face, the fingers rise past it and curl over the top,
 * and the wrist drops out of frame under the gun. */
export const GRIP_R = { position: [0.135, 0.012, 0.70], rotation: [Math.PI / 2, 0, 0] };
/* The support hand, on the fore-end. Same rotation as the lead hand so both
 * backs face the player and both read the same way; the left rig is the mirror
 * of the right, so the same turn gives a mirrored grip - fingers over the top
 * and round the far side, thumb on the near side. Placed in the hold's own
 * frame, so it follows the weapon's yaw instead of being posed before it. */
export const GRIP_L = { position: [0.085, 0.002, 0.975], rotation: [Math.PI / 2, 0, 0] };

function CodeHands({ tint = '#8d6a52' }) {
  return (
    <>
      {/* a fist on the grip, a palm under the barrel */}
      <mesh position={[0.1, 0.0, 0.66]} castShadow>
        <boxGeometry args={[0.1, 0.09, 0.13]} />
        <meshLambertMaterial color={tint} emissive="#4b473f" />
      </mesh>
      <mesh position={[0.02, -0.02, 0.82]} rotation={[0, 0, 0.1]} castShadow>
        <boxGeometry args={[0.13, 0.075, 0.14]} />
        <meshLambertMaterial color={tint} emissive="#4b473f" />
      </mesh>
      {[-0.035, 0.0, 0.035].map((dz, i) => (
        <mesh key={`finger${i}`} position={[0.02, 0.035, 0.8 + dz]}>
          <boxGeometry args={[0.115, 0.032, 0.026]} />
          <meshLambertMaterial color={tint} emissive="#4b473f" />
        </mesh>
      ))}
    </>
  );
}

/* Two hands, both cut at the wrist, no forearms on either.
 *
 * His word: two hands, not one, and palms and fingers only - nothing below the
 * wrist in frame. The lead hand sits on the stock wrist behind the receiver
 * with the back of the glove toward the player; the support hand sits forward
 * on the fore-end, gripping it the way a hand holds a slide. Both are placed in
 * the hold's own frame, so they follow the weapon's yaw rather than being posed
 * against the old angle. */
/* Where the hand ends, and why it ends in the dark.
 *
 * Both hands are cut at the wrist - his word, and nothing below it in frame. A
 * bare cut is not a wrist, though: the end of the glove is a pale plane, it
 * faces the seat camera almost square on, and the key light lands on it, so the
 * wrist read as a lit white slab under the gun - a severed hand on a plate
 * rather than a hand holding a weapon. It was the brightest shape in the frame.
 *
 * So the last of the hand goes into the dark instead of stopping at an edge: a
 * tapered sleeve in the room's own near-black, set over the end of the wrist,
 * turned so its exposed face looks down and away from the player rather than at
 * him, and narrowing as it goes, the way a wrist does when the light stops
 * reaching it. What the eye reads is the glove going out of the light.
 *
 * Measured from the posed mesh, not guessed. In the hand's own space the wrist
 * is the +z end: the glove runs 0.18 from the fingertips at z -0.02 to the cut
 * at z 0.16, the palm bone sits at z 0.12, and past z 0.10 the section is
 * 0.069 wide in x (-0.034..0.035) and 0.039 deep in y (0.031..0.070). The
 * sleeve is 0.066 across at the glove end, so it sits inside that section
 * rather than proud of it, and 0.036 at the far end. */
const WRIST_CUT = {
  position: [0.001, 0.0505, 0.108],
  rotation: [0.05, 0.07, 0],
  size: [0.082, 0.05, 0.112],
};

function WristCut() {
  return (
    <mesh position={WRIST_CUT.position} rotation={WRIST_CUT.rotation}>
      <boxGeometry args={WRIST_CUT.size} />
      <meshLambertMaterial color="#0b0c0e" />
    </mesh>
  );
}

/* The blood counter in the room is the modelled one.
 *
 * His words: the counter is the object built in Blender, the one that shows his
 * blood and the opponent's side by side, and the camera goes to that, not to
 * anything drawn for it. The two boards on posts that used to stand here were
 * mine, and they are gone: nothing of his came out with them.
 *
 * counter.glb is a CRT on the right rail, one node, materials rust, bezel and
 * crt. Its screen is a flat quad in the model's own frame: x -0.134..0.134,
 * y 0.172..0.338, z 0.0425, facing +Z. The counter is placed at PROP_SPOTS.
 * counter, turned -90 degrees, so that quad faces -X, into the table. The blood
 * is painted on that face, both values in one texture, and the swing goes to
 * the model's own place in the room.
 */
const COUNTER_AT = { x: 1.2, z: 0.0 };
/* the screen's face, in the room's coordinates, read off the model itself */
/* the screen's centre sits at the model's 0.255 up, and the model stands on
 * the rail: 0.75 of table top plus 0.07 of rail, so 1.075 in the room. */
const COUNTER_SCREEN = { y: 1.075, w: 0.268, h: 0.166, z: 0.0425 };

function bloodTexture(mine, theirs) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 318;
  const g = canvas.getContext('2d');
  g.fillStyle = '#06100b';
  g.fillRect(0, 0, canvas.width, canvas.height);
  /* the scanlines of a CRT, faint enough to read through */
  g.fillStyle = 'rgba(140, 255, 190, 0.05)';
  for (let y = 0; y < canvas.height; y += 6) g.fillRect(0, y, canvas.width, 2);
  const digit = (value, x) => {
    g.fillStyle = '#9dffc8';
    g.font = 'bold 196px ui-monospace, Menlo, monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(value ?? 0), x, canvas.height / 2 + 8);
  };
  digit(mine, canvas.width * 0.27);
  digit(theirs, canvas.width * 0.73);
  g.strokeStyle = 'rgba(157, 255, 200, 0.32)';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(canvas.width / 2, 44);
  g.lineTo(canvas.width / 2, canvas.height - 44);
  g.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/* Both values on the counter's own screen: yours on the left, theirs on the
 * right, in one texture on one face. */
function CounterScreen({ mine, theirs }) {
  const face = useMemo(() => bloodTexture(mine, theirs), [mine, theirs]);
  useEffect(() => () => face.dispose(), [face]);
  return (
    <mesh
      position={[COUNTER_AT.x - (COUNTER_SCREEN.z + 0.001), COUNTER_SCREEN.y, COUNTER_AT.z]}
      rotation={[0, -Math.PI / 2, 0]}
    >
      <planeGeometry args={[COUNTER_SCREEN.w, COUNTER_SCREEN.h]} />
      <meshBasicMaterial map={face} toneMapped={false} />
    </mesh>
  );
}

/* The sections a hand closes on, in the hold's own frame.
 *
 * Both are read off the gun, not chosen: the stock's wrist is the 36 x 54 mm
 * section behind the receiver whose right face sits at x 0.108 with its middle
 * at y 0.029, and the fore-end is the 48.6 x 62 mm body from z 0.914 to 1.030
 * whose underside is at y -0.0005 with its middle at x 0.09. Written as a centre
 * and a half-extent so the finger solve has something to close on, and so a
 * rebuilt gun only has to move these numbers.
 */
const SECTIONS = {
  stock: { centre: [0.09, 0.0289, 0.6897], half: [0.018, 0.021, 0.022] },
  fore: { centre: [0.09, 0.0196, 0.9977], half: [0.0242, 0.0244, 0.032] },
};

/* Put the fingers on the gun, joint by joint.
 *
 * The clip closes a hand on the gun it was authored against, and the gun in the
 * seat view is a different section, so the fingers arrived near the surface and
 * not on it - daylight under every one, which reads as a hand laid on a weapon
 * rather than holding one. Posing that by eye is a number per finger per joint
 * and it goes stale the moment the gun changes.
 *
 * So it is solved instead. Each of the four fingers turns its three joints about
 * its own bending axis until the second joint and the fingertip sit on the
 * section's surface: a coordinate descent, a coarse scan per joint, two passes,
 * run once when the hand is posed. The axis is found rather than assumed - the
 * rig's bones are not all wound the same way - by trying a turn about local x
 * and about local z and keeping whichever brings the tip closer.
 *
 * The section is the only input that describes the gun, so a rebuilt gun
 * re-solves the same fingers with no new pose work. */
function GripSolve({ rig, grip, section }) {
  useEffect(() => {
    if (!rig || !section || !rig.parent) return;
    const g = new THREE.Matrix4().compose(
      new THREE.Vector3(grip.position[0], grip.position[1], grip.position[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(grip.rotation[0], grip.rotation[1], grip.rotation[2])),
      new THREE.Vector3(1, 1, 1),
    );
    const toGrip = g.clone().invert();
    const spin = new THREE.Matrix4().extractRotation(toGrip);
    const centre = new THREE.Vector3(section.centre[0], section.centre[1], section.centre[2]).applyMatrix4(toGrip);
    const [hx, hy, hz] = section.half;
    const gap = (p) => {
      const q = p.clone().sub(centre).applyMatrix4(spin);
      const dx = Math.abs(q.x) - hx;
      const dy = Math.abs(q.y) - hy;
      const dz = Math.abs(q.z) - hz;
      const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0));
      return out + Math.min(Math.max(dx, dy, dz), 0);
    };
    const bones = [];
    rig.traverse((o) => { if (o.isBone) bones.push(o); });
    const fromGrip = new THREE.Matrix4().copy(rig.parent.matrixWorld).invert();
    const place = (b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(fromGrip);
    const tipOf = (b) => {
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(
        new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(b.matrixWorld)),
      );
      return place(b).addScaledVector(dir, 0.026);
    };
    const settle = () => rig.updateMatrixWorld(true);
    /* what the solve is worth, for a check: the gap left at each finger */
    const report = (window.__gripGaps = window.__gripGaps || []);

    for (const finger of ['index', 'middle', 'ring', 'pinky']) {
      const chain = [1, 2, 3].map((i) => bones.find((b) => b.name === `${finger}_${i}` || b.name === `${finger}_${i}_1`));
      if (chain.some((b) => !b)) continue;
      const [j1, j2, j3] = chain;
      const cost = () => Math.abs(gap(place(j2))) + Math.abs(gap(tipOf(j3)));

      /* which way this finger bends: the axis that closes the gap */
      const before = cost();
      let bestTurn = Infinity;
      let axis = new THREE.Vector3(1, 0, 0);
      for (const candidate of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)]) {
        const q = new THREE.Quaternion().setFromAxisAngle(candidate, 0.25);
        j1.quaternion.multiply(q);
        settle();
        const after = cost();
        j1.quaternion.multiply(q.clone().invert());
        settle();
        if (after < bestTurn) { bestTurn = after; axis = candidate.clone(); }
      }
      if (bestTurn >= before) axis = new THREE.Vector3(1, 0, 0);

      const opened = cost();
      /* two passes of a coarse scan per joint, each keeping its best turn */
      for (let pass = 0; pass < 3; pass += 1) {
        for (const joint of [j1, j2, j3]) {
          let bestAngle = 0;
          let best = cost();
          let bestAxis = axis;
          for (const a0 of [axis, new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)]) {
            for (let a = -1.2; a <= 1.201; a += 0.1) {
              const q = new THREE.Quaternion().setFromAxisAngle(a0, a);
              joint.quaternion.multiply(q);
              settle();
              const c = cost();
              joint.quaternion.multiply(q.clone().invert());
              settle();
              if (c < best - 1e-5) { best = c; bestAngle = a; bestAxis = a0; }
            }
          }
          if (bestAngle !== 0) {
            joint.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(bestAxis, bestAngle));
            settle();
          }
        }
      }
      report.push({ finger, axis: axis.x ? 'x' : 'z', before: +opened.toFixed(4), after: +cost().toFixed(4) });
    }
  }, [rig, grip, section]);
  return null;
}

/* The fist, built rather than rigged.
 *
 * The rig loads now, but it has no closed-fist pose and the grip solver only
 * nudges finger joints, so it reads as a crumple laid on the stock. This is a
 * mitten closed on the gun: a palm block on the near side, four fingers that
 * pass under the section and curl back up its far face, and a thumb over the
 * top. Measured off the section it closes on, not off anatomy - the dealer's
 * hand in zoom_806 is a chunky low-poly glove and this is built to that
 * silhouette. Sizes are metres in the gun's own frame, whose origin is the
 * centre of the gun's base and whose muzzle runs down +z. */
function Fist({ section, scale = 1, tint = '#efe9de', knuckles = '#f6f2ea' }) {
  const [cx, cy, cz] = section.centre;
  const [hx, hy, hz] = section.half;
  const nearX = cx - hx;
  const farX = cx + hx;
  const low = cy - hy - 0.030;
  const high = cy + hy + 0.030;
  const tall = high - low;
  const deep = hz * 2 + 0.040;
  const fingerR = 0.0145;
  return (
    <group scale={scale} position={[cx, cy, cz]}>
      <group position={[-cx, -cy, -cz]}>
        {/* back of the hand: a rounded block on the far side, tall enough to
            close under and over the gun rather than perch on it */}
        <RoundedBox args={[0.048, tall, deep]} radius={0.016} smoothness={3}
          position={[farX + 0.023, (low + high) / 2, cz]} castShadow>
          <meshLambertMaterial color={tint} emissive="#4b473f" />
        </RoundedBox>
        {/* four fingers up the near face as capsules, so the silhouette breaks
            instead of reading as a crate: rounded ends, a hairline between */}
        {[0, 1, 2, 3].map((i) => {
          const z = cz - hz - 0.012 + i * (deep - 0.024) / 3;
          return (
            <mesh key={`f${i}`} position={[nearX - 0.012, (low + high) / 2 + 0.004, z]} castShadow>
              <capsuleGeometry args={[fingerR, tall - 2 * fingerR - 0.004, 4, 10]} />
              <meshLambertMaterial color={i === 0 ? tint : knuckles} emissive="#565149" />
            </mesh>
          );
        })}
        {/* knuckles over the top, tying the back of the hand to the fingers */}
        <RoundedBox args={[hx * 2 + 0.034, 0.020, deep - 0.010]} radius={0.010} smoothness={3}
          position={[cx - 0.002, cy + hy + 0.004, cz]} castShadow>
          <meshLambertMaterial color={tint} emissive="#4b473f" />
        </RoundedBox>
        {/* the thumb, over the top and down the gun's near side */}
        <mesh position={[nearX - 0.004, cy + hy + 0.026, cz + hz + 0.016]} rotation={[1.35, 0, 0.14]} castShadow>
          <capsuleGeometry args={[0.014, hz * 2 + 0.03, 4, 10]} />
          <meshLambertMaterial color={tint} emissive="#4b473f" />
        </mesh>
      </group>
    </group>
  );
}

/* The sleeve, cut out of the bottom of the frame: the glove goes out of the
 * picture and there is nothing under it but the room's near-black. */
function Sleeve({ at, dir = -1 }) {
  return (
    <group position={at} rotation={[0.42 * dir, 0, 0]}>
      <mesh position={[0, -0.075, 0.03]} castShadow>
        <boxGeometry args={[0.072, 0.16, 0.086]} />
        <meshLambertMaterial color="#171c23" />
      </mesh>
      <mesh position={[0, -0.185, 0.06]} castShadow>
        <boxGeometry args={[0.062, 0.1, 0.072]} />
        <meshLambertMaterial color="#12161c" />
      </mesh>
    </group>
  );
}

/* The shot at yourself, held in the camera's own frame.
 *
 * Authoring this pose in the seat's frame is what kept putting the muzzle out
 * of frame: the weapon group is turned by the seat, and every number guessed
 * for it landed somewhere else. The camera frame cannot be got wrong, because
 * being in frame is what it means: the weapon is parented to the camera at a
 * fixed offset, slightly right and below centre, muzzle forward and a little
 * up, close enough that the barrel and the fists read. It is attached for the
 * shot and gone the moment the hold ends, so the gun is back on the felt.
 *
 * The hands ride in this same frame, so the fist closes on the grip that is
 * here, not on a grip computed somewhere else. */
/* The two hands in the weapon's own frame, as measured in the render that was
 * approved. The weapon's local +y points at the butt and -y at the muzzle, so
 * the left hand's y is NEGATIVE: minus 180 mm is toward the muzzle, away from
 * the trigger hand. Reading that sign as positive is what stacked the two
 * gloves on top of each other. Both hands take the same quarter turn about the
 * weapon's z, and both are at unit scale. */
const GRIP_R_IN_GUN = {
  position: [-0.0145, 0.098, -0.0315],
  quaternion: [0, 0, 0.70711, 0.70711],
};
const GRIP_L_IN_GUN = {
  position: [-0.0138, -0.18, -0.0429],
  quaternion: [0, 0, 0.70711, 0.70711],
};

/* The clips in the render were parked on frame 12 of 24 fps, and they are static
 * across frames 1 to 12, so 12 is the frame the grip exists on. Frame 1 is 0 s
 * and the frames are 1-based, so frame 12 is 11/24 s. */
const GRIP_FRAME_TIME = 11 / 24;

/* The muzzle, in the weapon's own frame, measured off the mesh: the barrel's
 * centre at the tip. The flash is placed here every frame it is lit, so it
 * follows the weapon wherever a clip has moved it. */
const MUZZLE_IN_GUN = [0, 0.0691, 0.3853];

/* How long the flash and the kick last. The flash is a burst of light, not a
 * sprite that lingers; the kick is over in a fifth of a second and ends exactly
 * on the hold, which is the pose that was verified to zero pixels. */
const FLASH_MS = 70;
const RECOIL_MS = 190;
const RECOIL_BACK = 0.055;
const RECOIL_UP = 0.075;

function HeldRig({ pose, pickupAt = null, shot = null }) {
  /* One node now: the weapon with both hands already on it, in the hold that was
   * approved. There is nothing to place - the assembly goes at the weapon
   * transform and the hands follow. The bind pose is an open hand, so the grip
   * clips are parked at the render's own frame, 0.5 s, where the fingers close. */
  const held = useHeld({
    clipRight: pickupAt != null ? 'pickup' : pose === 'self' ? 'selfshot' : 'grip_stock_R',
    clipLeft: 'grip_fore_L',
    at: pickupAt != null ? pickupAt : GRIP_TIME,
    /* the move clips carry the weapon's own motion; the hold does not, so the
     * hold's weapon stays at identity in the frame that was verified */
    weaponDelta: pickupAt != null || pose === 'self',
  });
  const hostRef = useRef(null);
  const recoilRef = useRef(null);
  const flashRef = useRef(null);
  const gunRef = useRef(null);
  const kick = useRef({ start: -1, until: -1 });
  const flashUntil = useRef(-1);
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !held) return;
    while (host.children.length) host.remove(host.children[0]);
    held.position.set(0, 0, 0);
    held.quaternion.identity();
    held.scale.set(1, 1, 1);
    host.add(held);
    gunRef.current = held.getObjectByName('shotgun');
    /* A marker at the muzzle, so anything that needs to know where the barrel
     * points - a probe, a capture - can read one world position instead of
     * re-deriving the weapon's frame. It is an empty object: it draws nothing. */
    if (gunRef.current && !gunRef.current.getObjectByName('muzzleTip')) {
      const tip = new THREE.Object3D();
      tip.name = 'muzzleTip';
      tip.position.set(...MUZZLE_IN_GUN);
      gunRef.current.add(tip);
    }
  }, [held]);
  /* Only a resolved shot moves the weapon. The event carries the shell the
   * server drew; without that field it is not a resolution and nothing fires. */
  useEffect(() => {
    if (!shot || shot.kind !== 'shot' || !shot.shell) return;
    const now = performance.now();
    kick.current = { start: now, until: now + RECOIL_MS };
    flashUntil.current = now + FLASH_MS;
  }, [shot]);
  useFrame(() => {
    const now = performance.now();
    /* the kick: straight back toward the eye and a little up, eased out, and
     * pinned to zero the moment it is over so the hold lands where it was */
    const rec = recoilRef.current;
    if (rec) {
      const k = kick.current.start < 0 ? 0 : Math.max(0, 1 - (now - kick.current.start) / RECOIL_MS);
      /* __kickHoldUntil is a capture hook, like the flash one: it holds the
       * kick at its peak so a renderer painting a frame every few seconds can
       * still catch it */
      const kickHold = (typeof window !== 'undefined' && window.__kickHoldUntil) || 0;
      const ease = now < kickHold ? 1 : k * k * (3 - 2 * k);
      rec.position.set(0, ease * RECOIL_UP * 0.35, ease * RECOIL_BACK);
      rec.rotation.set(-ease * RECOIL_UP, 0, 0);
      if (now > kick.current.until) {
        kick.current = { start: -1, until: -1 };
        rec.position.set(0, 0, 0);
        rec.rotation.set(0, 0, 0);
      }
    }
    /* the flash: at the muzzle's world position, moved into this frame so it
     * sits on the barrel however the clip has the weapon */
    const fl = flashRef.current;
    if (fl) {
      /* __flashHoldUntil is a capture hook: it keeps the flash lit long enough
       * for a screenshot on a machine that renders at a few frames a second. */
      const held = (typeof window !== 'undefined' && window.__flashHoldUntil) || 0;
      if (now < Math.max(flashUntil.current, held) && gunRef.current) {
        const world = gunRef.current.localToWorld(new THREE.Vector3(...MUZZLE_IN_GUN));
        fl.parent.worldToLocal(world);
        fl.position.copy(world);
        fl.visible = true;
        const age = 1 - (flashUntil.current - now) / FLASH_MS;
        /* sized against its own distance from the eye, so it reads the same on
         * a shot across the table as it does at arm's length and neither
         * disappears nor whites the frame out */
        const dist = fl.position.length();
        const near = Math.max(0.35, dist);
        fl.scale.setScalar((0.55 + age * 0.5) * Math.min(1.6, Math.max(0.45, near * 0.75)));
      } else if (fl.visible) {
        fl.visible = false;
      }
    }
  });
  if (!held) return <HeldHands />;
  return (
    <group ref={recoilRef}>
      <group ref={hostRef} />
      {/* the flash itself: a small sphere of light and the light it throws. Both
          are off except for the two or three frames after a shot. */}
      <group name="muzzleFlash" ref={flashRef} visible={false}>
        <mesh>
          <sphereGeometry args={[0.03, 12, 10]} />
          <meshBasicMaterial color="#ffd9a0" transparent opacity={0.95} toneMapped={false} />
        </mesh>
        <pointLight color="#ffd39a" intensity={30} distance={7} decay={2} />
      </group>
    </group>
  );
}

function HeldHands({ tint = '#c9c0b4' }) {
  /* The fallback, and only the fallback: the raised weapon is carried by the
   * rigged hand (HeldRig), so nothing here loads a hand file. This used to
   * fetch hands.glb and put the modelled pair on the gun, which meant every
   * frame pulled two hand files - the rig and the old one - and the old one
   * was never drawn. The built fists are what draw if the rig fails. */
  return (
    <>
      <Fist section={SECTIONS.stock} tint={tint} />
      <Sleeve at={[0.045, -0.012, 0.66]} />
      <Fist section={SECTIONS.fore} tint={tint} />
      <Sleeve at={[0.05, -0.02, 0.96]} />
    </>
  );
}

/* The gun in the hands is the gun on the table.
 *
 * It was four boxes and two cylinders in code, and the hand being solved against
 * the real shotgun had nothing to close on: the player held one gun and looked
 * at another. The weapon is the same file the table prop uses now - the room
 * this canvas draws has already parsed it, so there is no fetch and no gap -
 * and the hands hold the shape the hand is solved against.
 *
 * Placed, not rebuilt. The model is a real 774.5 mm gun with its origin at the
 * centre of its base and its muzzle down +z, which is the convention every prop
 * in this room already keeps and the direction every seat points. This offset
 * puts the muzzle tip where the code gun's muzzle was - z 1.185, axis y 0.05,
 * x 0.09 - and leaves the stock's wrist, the 36 x 54 mm section a trigger hand
 * closes on, inside the fist at [0.1, 0, 0.66]. Scale 1: it is a real gun in a
 * room measured in metres.
 *
 * The offset is measured from the model, not tuned by eye: the muzzle end band
 * runs z +0.350..+0.3873 at y 0.0533..0.0907, so its axis sits 0.072 above the
 * base, and 0.05 - 0.072 = -0.022, while 1.185 - 0.3873 = 0.7977.
 *
 * Until the file lands, and if it fails to load, the code gun draws as it did,
 * the way every other prop in the room behaves. */
export const HELD_SHOTGUN = [0.09, -0.022, 0.7977];

function CodeGun() {
  return (
    <>
      {/* receiver, barrel, muzzle and pump, pointed at the other seat */}
      <mesh position={[0.09, 0.03, 0.7]} castShadow>
        <boxGeometry args={[0.075, 0.1, 0.42]} />
        <meshLambertMaterial color="#3a2a20" />
      </mesh>
      <mesh position={[0.09, 0.05, 0.98]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.024, 0.024, 0.36, 12]} />
        <meshLambertMaterial color="#2b2f36" />
      </mesh>
      <mesh position={[0.09, 0.05, 1.16]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.031, 0.031, 0.05, 12]} />
        <meshLambertMaterial color="#171a1f" />
      </mesh>
      <mesh position={[0.09, -0.015, 0.95]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.033, 0.033, 0.2, 10]} />
        <meshLambertMaterial color="#4a3428" />
      </mesh>
    </>
  );
}

function HeldWeapon() {
  const model = useDuelModel('shotgun');
  if (model) return <primitive object={model} position={HELD_SHOTGUN} />;
  return <CodeGun />;
}

/* Whose weapon is up, off the shot event the match already sends.
 *
 * The event carries the shooter's seat, so the same hook answers both seats:
 * your own hands come up when the shot is yours, the other player's when it is
 * theirs. It stays up for the shot and a moment after, then goes back down -
 * a short hold is honest; a weapon that never goes down is not. */
/* The swing to the counter that took the damage.
 *
 * His voice note: when a shot lands, the camera goes to the damaged player's
 * life counter, stays while the number drops, and comes back on its own. The
 * trigger is the count itself - a seat's life going down is the shot landing -
 * so the move does not depend on the shot event's shape and cannot fire on a
 * miss.
 *
 * The pose it swings to is the counter, not a fixed corner of the room: it is
 * taken from the same numbers the board is placed with, so a counter that moves
 * takes its close-up with it. */
const SWING_MS = 420;
const SWING_HOLD_MS = 1400;

function useDamageSwing(life) {
  const [swing, setSwing] = useState(null);
  const before = useRef(null);
  useEffect(() => {
    if (!life) return undefined;
    const prev = before.current;
    before.current = life.slice();
    if (!prev) return undefined;
    const hurt = [0, 1].find((i) => Number(life[i]) < Number(prev[i]));
    if (hurt === undefined) return undefined;
    setSwing({ seat: hurt, started: Date.now() });
    const timer = setTimeout(() => setSwing(null), SWING_MS * 2 + SWING_HOLD_MS);
    return () => clearTimeout(timer);
  }, [life]);
  return swing;
}

/* PickProbe - name the object under a point on the screen.
 *
 * A pale slab appeared above the counter in the swing close-up and could have
 * been a wall, a panel, a chair back or stray geometry. This answers which,
 * from the real scene, rather than by looking at it.
 */
/* HitBurst - what a live shell looks like landing on the other seat.
 *
 * There is no body at the far chair in this view, only the chair and the dark,
 * so the hit has to be the thing that reads: a burst at the height of a head
 * over the far anchor, opening and gone in a quarter of a second. It plays on a
 * resolved event only - shell live, and the seat that took it is not mine.
 *
 * A blank fires nothing here. That is the rule the whole effect set follows:
 * the server resolves, the client shows. */
const HIT_MS = 260;

function HitBurst({ seat, shot, far }) {
  const { camera } = useThree();
  const ref = useRef(null);
  const lit = useRef({ start: -1 });
  const seen = useRef(null);
  useEffect(() => {
    if (!shot || shot.kind !== 'shot' || shot === seen.current) return;
    seen.current = shot;
    /* a blank fires nothing here: the burst is for damage, and only a live shell
     * does damage */
    if (shot.shell !== 'live') return;
    const by = Number(shot.by);
    /* the event names the target as self or other, which is the protocol's own
     * word for it; the harness has its own shape and is read as a fallback */
    const at = shot.at === 'self' || shot.at === 'other' ? shot.at : shot.target;
    const target = at === 'self' ? by : 1 - by;
    lit.current = { start: performance.now(), mine: target === Number(seat) };
  }, [shot, seat]);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    /* where the damage landed: on my own seat it is at my own head, which in
     * this first-person view is just in front of the eye and low; on the other
     * seat it is at head height over the far anchor */
    if (lit.current.mine) {
      g.position.copy(camera.localToWorld(new THREE.Vector3(0.02, -0.26, -0.42)));
    } else {
      g.position.set(far.position[0], 1.29, far.position[2]);
    }
    const burstHold = (typeof window !== 'undefined' && window.__burstHoldUntil) || 0;
    const age = burstHold > performance.now() ? 0.12 : lit.current.start < 0 ? 1 : (performance.now() - lit.current.start) / HIT_MS;
    if (age >= 1) {
      if (g.visible) g.visible = false;
      lit.current = { start: -1, mine: false };
      return;
    }
    g.visible = true;
    /* it reads at whatever distance it happens: the size is set against the
     * distance from the eye, so the far seat and a self shot both show a burst
     * of the same size on screen */
    const dist = camera.position.distanceTo(g.position);
    g.scale.setScalar(Math.min(2.4, Math.max(0.5, dist * 0.42)) * (0.85 + age * 0.9));
    const fade = age < 0.18 ? 1 : 1 - (age - 0.18) / 0.82;
    g.children.forEach((c) => {
      if (c.material && c.material.transparent) c.material.opacity = Math.max(0, fade) * 0.95;
    });
  });
  return (
    <group name="hitBurst" ref={ref} position={[far.position[0], 1.29, far.position[2]]} visible={false}>
      {/* a hot core, a red shell around it and a few drops thrown off it. All
          unlit, so the burst carries its own brightness into a dark room
          instead of depending on the lamp over the table. */}
      <mesh>
        <sphereGeometry args={[0.05, 12, 10]} />
        <meshBasicMaterial color="#fff0d0" transparent opacity={0.95} toneMapped={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.115, 12, 10]} />
        <meshBasicMaterial color="#ff4a26" transparent opacity={0.9} toneMapped={false} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.19, 12, 10]} />
        <meshBasicMaterial color="#8e1b18" transparent opacity={0.65} toneMapped={false} />
      </mesh>
      {[[0.22, 0.06, 0.05], [-0.18, -0.08, 0.04], [0.06, 0.2, -0.05], [-0.05, -0.21, 0.03]].map((d, i) => (
        <mesh key={`drop${i}`} position={d}>
          <sphereGeometry args={[0.028, 8, 6]} />
          <meshBasicMaterial color="#b3221a" transparent opacity={0.85} toneMapped={false} />
        </mesh>
      ))}
      <pointLight color="#ff5a3a" intensity={9} distance={3.2} decay={2} />
    </group>
  );
}

/* RoomEnv - a small neutral environment, and the only thing that keeps metal
 * from rendering black. Every prop's gunmetal is a pure metal with nothing to
 * reflect, so under point lights alone it comes out as a silhouette: the
 * shotgun in the hand and the shotgun on the felt were both dark shapes. This
 * gives the whole room one dim, colourless thing to reflect, so the metal reads
 * as metal and the wood is untouched. It is deliberately weak - the goal is
 * that metal stops being black, not that the room gets brighter. */
const ENV_INTENSITY = 0.35;

function RoomEnv() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const prev = scene.environment;
    const prevIntensity = scene.environmentIntensity;
    scene.environment = env;
    scene.environmentIntensity = ENV_INTENSITY;
    return () => {
      scene.environment = prev;
      scene.environmentIntensity = prevIntensity;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

function PickProbe() {
  const { camera, scene, gl } = useThree();
  useEffect(() => {
    window.__rig = () => {
      const rig = scene.getObjectByName('rig_R');
      if (!rig) return { rig: false };
      const v = new THREE.Vector3();
      const box = new THREE.Box3().setFromObject(rig);
      const palm = rig.getObjectByName('palm');
      const out = {
        rig: rig.getWorldPosition(v.clone()).toArray().map((n) => Number(n.toFixed(2))),
        rigBox: [box.min.toArray().map((n) => Number(n.toFixed(2))), box.max.toArray().map((n) => Number(n.toFixed(2)))],
        rigScale: rig.getWorldScale(v.clone()).toArray().map((n) => Number(n.toFixed(3))),
        cam: camera.position.toArray().map((n) => Number(n.toFixed(2))),
      };
      if (palm) {
        out.palm = palm.getWorldPosition(v.clone()).toArray().map((n) => Number(n.toFixed(2)));
        out.palmKids = palm.children.map((k) => k.name || k.type);
        const gun = palm.children.find((k) => k.name === 'shotgun');
        if (gun) {
          const gb = new THREE.Box3().setFromObject(gun);
          out.gunBox = [gb.min.toArray().map((n) => Number(n.toFixed(2))), gb.max.toArray().map((n) => Number(n.toFixed(2)))];
        }
      }
      return out;
    };
    /* __aim - solve the hold instead of typing it. The weapon is a child of
     * the palm now, so the hold transform places the HAND and the barrel goes
     * wherever the bone points it. This puts the stock end at a point in front
     * of the eye and turns the barrel's own axis onto the line from there to
     * the other player's head, so the weapon is aimed at the opponent by
     * construction and the only numbers left are where the stock sits. */
    /* __check - the sanity checks the Blender numbers come with: where the held
     * group ended up in the world, and where the weapon's two ends land on
     * screen, so a mismatch in the parent chain shows up as a number. */
    /* __hands - every mesh in the held assembly, with where it came from, so a
     * stray hand from another file or one sitting at bind pose shows up as a
     * row instead of a shape to argue about. */
    /* __gun - the weapon measured in its own frame, because the render's
     * numbers were measured in a frame with a different origin. Slices along
     * the long axis give the barrel's centreline and its radius. */
    /* __placeHands - move the pair onto the barrel the mesh actually has.
     * The left palm goes to the barrel's underside 180 mm back from the muzzle,
     * measured from the slice centroids; both rigs move by the same delta, so
     * the render's 278 mm spacing and its twist are untouched. */
    window.__placeHands = (o = {}) => {
      const gun = scene.getObjectByName('heldWeapon');
      if (!gun) return { error: 'no gun' };
      const host = gun.parent;
      const handMeshes = (name) => {
        const out = [];
        scene.traverse((c) => { if (c.isSkinnedMesh && c.name && c.name.indexOf(name) === 0) out.push(c); });
        return out;
      };
      const boxOf = (list) => {
        const b = new THREE.Box3();
        for (const m of list) b.expandByObject(m);
        return b;
      };
      const rigOf = (mesh) => {
        let r = mesh;
        while (r.parent && r.parent !== host && r.parent.parent) r = r.parent;
        return r;
      };
      const rs = handMeshes('hand_R_1');
      const ls = handMeshes('hand_L_1');
      if (!rs.length || !ls.length) return { error: 'hands not found' };
      const rigR = rigOf(rs[0]);
      const rigL = rigOf(ls[0]);
      const cr = boxOf(rs).getCenter(new THREE.Vector3());
      const cl = boxOf(ls).getCenter(new THREE.Vector3());
      const r = o.radius ?? 0.0255;
      const cy = o.cy ?? 0.0415;
      const cz = o.cz ?? 0.2073;
      const targetW = gun.localToWorld(new THREE.Vector3(0, cy - r, cz));
      const d = targetW.clone().sub(cl);
      rigL.position.add(d);
      rigR.position.add(d);
      rigL.updateMatrixWorld(true);
      rigR.updateMatrixWorld(true);
      const b2 = new THREE.Box3();
      const cr2 = boxOf(rs).getCenter(new THREE.Vector3());
      const cl2 = boxOf(ls).getCenter(new THREE.Vector3());
      return {
        delta: d.toArray().map((q) => Number(q.toFixed(4))),
        leftBefore: gun.worldToLocal(cl.clone()).toArray().map((q) => Number(q.toFixed(4))),
        leftAfter: gun.worldToLocal(cl2.clone()).toArray().map((q) => Number(q.toFixed(4))),
        rightAfter: gun.worldToLocal(cr2.clone()).toArray().map((q) => Number(q.toFixed(4))),
        rigLpos: rigL.position.toArray().map((q) => Number(q.toFixed(4))),
        rigRpos: rigR.position.toArray().map((q) => Number(q.toFixed(4))),
      };
    };
    /* __verify - project the five points the render was checked against, so the
     * camera can be judged before anyone looks at a picture. */
    /* __bones - whether the clips are actually driving the fingers. A picture
     * cannot tell a posed hand from a bind-pose one, so read the bones. */
    window.__bones = () => {
      const out = {};
      const rigs = {};
      scene.traverse((o2) => { if (o2.name === 'rig_L' || o2.name === 'rig_R') rigs[o2.name] = o2; });
      const skinFor = (rig) => {
        let skin = null;
        rig.traverse((o2) => { if (o2.isSkinnedMesh && !skin) skin = o2; });
        return skin;
      };
      const tip = (bones) => {
        const idx = bones.filter((b) => /^index/i.test(b.name));
        return idx.length ? idx[idx.length - 1] : null;
      };
      for (const name of ['rig_L', 'rig_R']) {
        const rig = rigs[name];
        if (!rig) { out[name] = { error: 'missing' }; continue; }
        const skin = skinFor(rig);
        const bones = skin && skin.skeleton ? skin.skeleton.bones : [];
        const t = tip(bones);
        const joint1 = bones[2] || null;
        const j2q = joint1 ? joint1.quaternion.clone() : null;
        const j2deg = j2q ? Number((2 * Math.acos(Math.min(1, Math.abs(j2q.w))) * 180 / Math.PI).toFixed(2)) : null;
        const wp = t ? t.getWorldPosition(new THREE.Vector3()) : null;
        const wq = t ? t.getWorldQuaternion(new THREE.Quaternion()) : null;
        out[name] = {
          boneCount: bones.length,
          names: bones.map((b) => b.name).slice(0, 6),
          tipName: t ? t.name : null,
          tipWorld: wp ? wp.toArray().map((q) => Number(q.toFixed(4))) : null,
          tipInCamera: wp ? camera.worldToLocal(wp.clone()).toArray().map((q) => Number(q.toFixed(4))) : null,
          tipQuat: wq ? wq.toArray().map((q) => Number(q.toFixed(4))) : null,
          palmName: bones[0] ? bones[0].name : null,
          palmLocalQuat: bones[0] ? bones[0].quaternion.toArray().map((q) => Number(q.toFixed(4))) : null,
          palmWorldQuat: bones[0] ? bones[0].getWorldQuaternion(new THREE.Quaternion()).toArray().map((q) => Number(q.toFixed(4))) : null,
          palmWorldPos: bones[0] ? bones[0].getWorldPosition(new THREE.Vector3()).toArray().map((q) => Number(q.toFixed(4))) : null,
          joint2Name: joint1 ? joint1.name : null,
          joint2Quat: j2q ? [j2q.x, j2q.y, j2q.z, j2q.w].map((q) => Number(q.toFixed(4))) : null,
          joint2Deg: j2deg,
          tipPixel: wp ? (() => { const n = wp.clone().project(camera); return [Number(((n.x * 0.5 + 0.5) * window.innerWidth).toFixed(1)), Number(((-n.y * 0.5 + 0.5) * window.innerHeight).toFixed(1))]; })() : null,
          joint1LocalDeg: joint1 ? [joint1.rotation.x, joint1.rotation.y, joint1.rotation.z].map((r) => Number((r * 180 / Math.PI).toFixed(2))) : null,
          joint1Quat: joint1 ? joint1.quaternion.toArray().map((q) => Number(q.toFixed(4))) : null,
          rigNodePos: rig.position.toArray().map((q) => Number(q.toFixed(4))),
          rigNodeQuat: rig.quaternion.toArray().map((q) => Number(q.toFixed(4))),
        };
      }
      out.gripTime = GRIP_TIME;
      return out;
    };
    window.__muzzle = () => {
      const tip = scene.getObjectByName('muzzleTip');
      if (!tip) return null;
      const w = tip.getWorldPosition(new THREE.Vector3());
      const n = w.clone().project(camera);
      return {
        world: w.toArray().map((q2) => Number(q2.toFixed(4))),
        pixel: [Number(((n.x * 0.5 + 0.5) * window.innerWidth).toFixed(1)), Number(((-n.y * 0.5 + 0.5) * window.innerHeight).toFixed(1))],
      };
    };
    window.__fx = () => {
      const fl = scene.getObjectByName('weaponHold');
      let flash = null;
      let recoil = null;
      if (fl) {
        fl.traverse((o2) => {
          if (o2.isMesh && o2.material && o2.material.color && o2.material.color.getHexString() === 'ffd9a0') {
            flash = { visible: o2.parent.visible, world: o2.getWorldPosition(new THREE.Vector3()).toArray().map((q) => Number(q.toFixed(3))) };
          }
        });
        const rec = fl.children.find((c) => c.children && c.children.length >= 1 && c.children[0].name === undefined);
        recoil = fl.children.map((c) => ({ pos: c.position.toArray().map((q) => Number(q.toFixed(4))), rot: [c.rotation.x, c.rotation.y, c.rotation.z].map((q) => Number(q.toFixed(4))) }));
      }
      const burst = scene.getObjectByName('hitBurst');
      return { flash, recoil, burst: burst ? { visible: burst.visible, world: burst.getWorldPosition(new THREE.Vector3()).toArray().map((q) => Number(q.toFixed(2))) } : null };
    };
    window.__verify = () => {
      const W = window.innerWidth;
      const H = window.innerHeight;
      const px = (v) => {
        const n = v.clone().project(camera);
        return [Number(((n.x * 0.5 + 0.5) * W).toFixed(1)), Number(((-n.y * 0.5 + 0.5) * H).toFixed(1))];
      };
      const gun = scene.getObjectByName('shotgun');
      const out = {};
      const camQ = camera.quaternion;
      out.camera = {
        position: camera.position.toArray().map((q) => Number(q.toFixed(4))),
        quaternion: camQ.toArray().map((q) => Number(q.toFixed(5))),
        fov: camera.fov,
      };
      if (gun) {
        const node = { position: gun.position.toArray().map((q) => Number(q.toFixed(5))), quaternion: gun.quaternion.toArray().map((q) => Number(q.toFixed(5))) };
        out.shotgunNode = node;
        const at = (p3) => px(gun.localToWorld(new THREE.Vector3(...p3)));
        out.muzzle = { got: at([0, 0.0691, 0.3853]), want: [694.9, 366.8] };
        out.leftGrip = { got: at([-0.0138, -0.0429, 0.18]), want: [715.9, 481.3] };
        out.rightGrip = { got: at([-0.0145, -0.0315, -0.098]), want: [756.3, 627.3] };
      }
      out.opponentHead = { got: px(new THREE.Vector3(0, 1.29, -21.15)), want: [640.0, 177.5] };
      out.tableCentre = { got: px(new THREE.Vector3(0, 0.75, -19.6)), want: [640.0, 370.6] };
      for (const k of ['muzzle', 'leftGrip', 'rightGrip', 'opponentHead', 'tableCentre']) {
        if (out[k] && out[k].got) out[k].delta = [Number((out[k].got[0] - out[k].want[0]).toFixed(1)), Number((out[k].got[1] - out[k].want[1]).toFixed(1))];
      }
      return out;
    };
    window.__gun = () => {
      const gun = scene.getObjectByName('heldWeapon');
      if (!gun) return { error: 'no gun' };
      gun.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(gun.matrixWorld).invert();
      const pts = [];
      gun.traverse((m) => {
        if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return;
        const pos = m.geometry.attributes.position;
        const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
        for (let i = 0; i < pos.count; i += 1) {
          pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(rel));
        }
      });
      const box = new THREE.Box3().setFromPoints(pts);
      const size = box.getSize(new THREE.Vector3());
      const axisName = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
      const slice = (from, to) => {
        const sel = pts.filter((v) => v[axisName] >= from && v[axisName] <= to);
        if (!sel.length) return null;
        const c = new THREE.Vector3();
        for (const v of sel) c.add(v);
        c.multiplyScalar(1 / sel.length);
        let maxR = 0;
        const radial = { x: 0, y: 0, z: 0 };
        for (const v of sel) {
          const d = v.clone().sub(c);
          maxR = Math.max(maxR, d.length());
          if (axisName !== 'x') radial.x += Math.abs(d.x);
          if (axisName !== 'y') radial.y += Math.abs(d.y);
          if (axisName !== 'z') radial.z += Math.abs(d.z);
        }
        const n = sel.length;
        return {
          n, centre: c.toArray().map((q) => Number(q.toFixed(4))),
          maxR: Number(maxR.toFixed(4)),
          meanAbs: [Number((radial.x / n).toFixed(4)), Number((radial.y / n).toFixed(4)), Number((radial.z / n).toFixed(4))],
        };
      };
      const lo = box.min[axisName];
      const hi = box.max[axisName];
      const w = 0.004;
      const ends = { atMin: slice(lo, lo + w), atMax: slice(hi - w, hi) };
      /* the muzzle is the thin end */
      const muzzleAtMax = (ends.atMax ? ends.atMax.maxR : 1) < (ends.atMin ? ends.atMin.maxR : 1);
      const sign = muzzleAtMax ? 1 : -1;
      const at = (d) => slice(muzzleAtMax ? hi - d - w : lo + d, muzzleAtMax ? hi - d : lo + d + w);
      const world = (d) => {
        const p3 = new THREE.Vector3();
        p3[axisName] = muzzleAtMax ? hi - d : lo + d;
        return gun.localToWorld(p3.clone()).toArray().map((q) => Number(q.toFixed(4)));
      };
      const originWorld = gun.getWorldPosition(new THREE.Vector3()).toArray().map((q) => Number(q.toFixed(4)));
      return {
        verts: pts.length,
        box: { min: box.min.toArray().map((q) => Number(q.toFixed(4))), max: box.max.toArray().map((q) => Number(q.toFixed(4))), size: size.toArray().map((q) => Number(q.toFixed(4))) },
        axis: axisName,
        muzzleAtMax,
        ends,
        s180: at(0.18),
        s300: at(0.30),
        world180: world(0.18),
        world300: world(0.30),
        originWorld,
      };
    };
    window.__hands = () => {
      const g = scene.getObjectByName('weaponHold');
      if (!g) return { error: 'no hold' };
      const rows = [];
      g.traverse((o2) => {
        if (!o2.isMesh) return;
        let root = o2;
        while (root.parent && root.parent !== g) root = root.parent;
        rows.push({
          name: o2.name || o2.type,
          root: root.name || root.type,
          type: o2.type,
          verts: o2.geometry && o2.geometry.attributes.position ? o2.geometry.attributes.position.count : 0,
          skinned: !!o2.isSkinnedMesh,
          bones: o2.isSkinnedMesh && o2.skeleton ? o2.skeleton.bones.length : null,
          mat: o2.material && o2.material.name ? o2.material.name : null,
          colour: o2.material && o2.material.color ? '#' + o2.material.color.getHexString() : null,
          world: o2.getWorldPosition(new THREE.Vector3()).toArray().map((n) => Number(n.toFixed(3))),
        });
      });
      return { count: rows.length, rows };
    };
    window.__check = () => {
      const g = scene.getObjectByName('weaponHold');
      const palm = scene.getObjectByName('palm');
      const gun = palm && (palm.getObjectByName('heldWeapon') || palm.getObjectByName('shotgun'));
      if (!g || !gun) return { error: 'no hold' };
      const W = window.innerWidth;
      const H = window.innerHeight;
      const scr = (v) => {
        const n = v.clone().project(camera);
        return [Math.round((n.x * 0.5 + 0.5) * W), Math.round((-n.y * 0.5 + 0.5) * H)];
      };
      const gw = g.getWorldPosition(new THREE.Vector3());
      const gunw = gun.getWorldPosition(new THREE.Vector3());
      const lb = new THREE.Box3();
      const inv = new THREE.Matrix4().copy(gun.matrixWorld).invert();
      gun.traverse((o2) => {
        if (!o2.isMesh || !o2.geometry) return;
        if (!o2.geometry.boundingBox) o2.geometry.computeBoundingBox();
        const bb = o2.geometry.boundingBox;
        const rel = new THREE.Matrix4().multiplyMatrices(inv, o2.matrixWorld);
        for (let i = 0; i < 8; i += 1) {
          const c = new THREE.Vector3(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
          lb.expandByPoint(c.applyMatrix4(rel));
        }
      });
      const size = lb.getSize(new THREE.Vector3());
      const axis = size.x >= size.y && size.x >= size.z ? new THREE.Vector3(1, 0, 0)
        : size.y >= size.z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      const gunQ = gun.getWorldQuaternion(new THREE.Quaternion());
      const dir = axis.clone().applyQuaternion(gunQ).normalize();
      const centre = lb.getCenter(new THREE.Vector3()).applyMatrix4(gun.matrixWorld);
      const half = axis.dot(size) * 0.5;
      const eA = centre.clone().addScaledVector(dir, half);
      const eB = centre.clone().addScaledVector(dir, -half);
      const near = eA.z > eB.z ? eA : eB;
      const far = eA.z > eB.z ? eB : eA;
      return {
        fov: camera.fov,
        aspect: Number(camera.aspect.toFixed(4)),
        pixelRatio: gl.getPixelRatio(),
        drawingBuffer: [gl.domElement.width, gl.domElement.height],
        viewport: [window.innerWidth, window.innerHeight],
        groupWorld: gw.toArray().map((n) => Number(n.toFixed(5))),
        gunWorld: gunw.toArray().map((n) => Number(n.toFixed(5))),
        camWorld: camera.position.toArray().map((n) => Number(n.toFixed(3))),
        stockScreen: scr(near), muzzleScreen: scr(far),
        length: Number(near.distanceTo(far).toFixed(3)),
      };
    };
    window.__chain = () => {
      const palm = scene.getObjectByName('palm');
      if (!palm) return { error: 'no palm' };
      const rows = [];
      let o2 = palm;
      while (o2) {
        const ws = o2.getWorldScale(new THREE.Vector3());
        const ls = o2.scale;
        const wm = o2.matrixWorld;
        const det = wm.determinant();
        rows.push({
          name: o2.name || o2.type,
          local: [ls.x, ls.y, ls.z].map((n) => Number(n.toFixed(4))),
          world: [ws.x, ws.y, ws.z].map((n) => Number(n.toFixed(4))),
          det: Number(det.toFixed(6)),
        });
        o2 = o2.parent;
      }
      const gun = palm.getObjectByName('heldWeapon') || palm.getObjectByName('shotgun');
      const meshes = [];
      if (gun) {
        gun.traverse((m) => {
          if (!m.isMesh) return;
          const d = m.matrixWorld.determinant();
          const side = m.material && m.material.side;
          const normals = [];
          const nAttr = m.geometry && m.geometry.getAttribute('normal');
          if (nAttr) {
            const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
            for (let i = 0; i < Math.min(3, nAttr.count); i += 1) {
              const v = new THREE.Vector3().fromBufferAttribute(nAttr, i).applyMatrix3(nm).normalize();
              normals.push(v.toArray().map((n) => Number(n.toFixed(2))));
            }
          }
          meshes.push({ name: m.name, det: Number(d.toFixed(6)), side, normals });
        });
      }
      const hand = scene.getObjectByName('hand_R');
      const handRows = [];
      if (hand) hand.traverse((m) => { if (m.isSkinnedMesh) handRows.push({ name: m.name, det: Number(m.matrixWorld.determinant().toFixed(6)), side: m.material && m.material.side }); });
      const g = scene.getObjectByName('weaponHold');
      const lights = [];
      if (g) {
        g.traverse((k) => {
          if (!k.isLight) return;
          const p3 = k.getWorldPosition(new THREE.Vector3());
          const lp = g.worldToLocal(p3.clone());
          lights.push({ type: k.type, local: lp.toArray().map((n) => Number(n.toFixed(2))), intensity: k.intensity, distance: k.distance });
        });
      }
      let gunLocal = null;
      if (gun && g) {
        const wp = gun.getWorldPosition(new THREE.Vector3());
        gunLocal = g.worldToLocal(wp.clone()).toArray().map((n) => Number(n.toFixed(3)));
      }
      return { chain: rows, meshes, hand: handRows, lights, gunLocal };
    };
    window.__mat = () => {
      const palm = scene.getObjectByName('palm');
      const gun = palm && (palm.getObjectByName('heldWeapon') || palm.getObjectByName('shotgun'));
      const out = { kids: palm ? palm.children.map((k) => k.name || k.type) : [] };
      if (gun) {
        out.gun = [];
        gun.traverse((o2) => {
          if (!o2.isMesh) return;
          const m = o2.material;
          out.gun.push({
            name: o2.name, type: o2.type, mat: m && m.type, matName: m && m.name,
            colour: m && m.color ? '#' + m.color.getHexString() : null,
            map: !!(m && m.map), metal: m && m.metalness, rough: m && m.roughness,
            emissive: m && m.emissive ? '#' + m.emissive.getHexString() : null,
            lights: m && m.lights,
          });
        });
      }
      out.sceneHands = [];
      scene.traverse((o2) => {
        if (/hand|rig|shotgun/i.test(o2.name || '')) out.sceneHands.push(`${o2.name}:${o2.type}`);
      });
      return out;
    };
    window.__pick = (sx, sy) => {
      const ray = new THREE.Raycaster();
      const ndc = new THREE.Vector2((sx / window.innerWidth) * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.intersectObjects(scene.children, true).slice(0, 5).map((h) => ({
        distance: Number(h.distance.toFixed(2)),
        type: h.object.type,
        name: h.object.name || '',
        geometry: h.object.geometry ? h.object.geometry.type : '',
        colour: h.object.material && h.object.material.color ? '#' + h.object.material.color.getHexString() : '',
        point: h.point.toArray().map((n) => Number(n.toFixed(2))),
      }));
    };
    /* __place - put the raised weapon where it should be read from, instead of
     * guessing at a hold transform. The stock end goes to a point in front of
     * the eye (side, down, back, in camera space) and the barrel's own axis is
     * turned onto the line from there to the other player's head, so the weapon
     * is aimed at the opponent by construction and the only numbers left are
     * how far out, how low and how far right it is held. */
    window.__place = (o = {}) => {
      const g = scene.getObjectByName('weaponHold');
      const w = scene.getObjectByName('heldWeapon');
      if (!g || !w) return { error: 'no weapon up' };
      const parent = g.parent;
      g.updateMatrixWorld(true);
      parent.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(w);
      const lb = new THREE.Box3();
      for (let i = 0; i < 8; i += 1) {
        const c = new THREE.Vector3(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        );
        lb.expandByPoint(parent.worldToLocal(c));
      }
      const lbHold = new THREE.Box3();
      for (let i = 0; i < 8; i += 1) {
        const c = new THREE.Vector3(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        );
        lbHold.expandByPoint(g.worldToLocal(c));
      }
      const zMin = lb.min.z;
      const zMax = lb.max.z;
      const spin = new THREE.Matrix3().setFromMatrix4(parent.matrixWorld).invert();
      const dirIn = (v) => v.clone().applyMatrix3(spin).normalize();
      const camPos = parent.worldToLocal(camera.position.clone());
      const right = dirIn(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0));
      const up = dirIn(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1));
      const fwd = dirIn(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2)).negate();
      const s = o.scale ?? 1;
      const B = camPos.clone()
        .addScaledVector(right, o.side ?? 0.22)
        .addScaledVector(up, -(o.down ?? 0.30))
        .addScaledVector(fwd, o.back ?? 0.35);
      const head = new THREE.Vector3(0, 1.29, 3.10);
      const dir = head.clone().sub(B).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      if (o.roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), o.roll));
      const pos = B.clone().sub(new THREE.Vector3(0, 0, zMin * s).applyQuaternion(q));
      g.scale.setScalar(s);
      g.quaternion.copy(q);
      g.position.copy(pos);
      g.updateMatrixWorld(true);
      const W = window.innerWidth;
      const H = window.innerHeight;
      const proj = (p) => {
        const v = p.clone().project(camera);
        return [Math.round((v.x + 1) / 2 * W), Math.round((1 - v.y) / 2 * H)];
      };
      const at = (z) => proj(g.localToWorld(new THREE.Vector3(0, 0, z)));
      return {
        position: pos.toArray().map((n) => Number(n.toFixed(3))),
        rotation: [q.x, q.y, q.z, q.w].map((n) => Number(n.toFixed(3))),
        euler: [g.rotation.x, g.rotation.y, g.rotation.z].map((n) => Number(n.toFixed(3))),
        scale: s,
        zMin: Number(zMin.toFixed(3)),
        zMax: Number(zMax.toFixed(3)),
        hands: ['rig_R', 'rig_L'].map((n) => {
          const o = scene.getObjectByName(n);
          if (!o) return null;
          const b = new THREE.Box3().setFromObject(o);
          const c = b.getCenter(new THREE.Vector3());
          const size = b.getSize(new THREE.Vector3());
          return {
            rig: n,
            centreHold: g.worldToLocal(c.clone()).toArray().map((v) => Number(v.toFixed(3))),
            size: size.toArray().map((v) => Number(v.toFixed(3))),
          };
        }),
        gunBox: {
          min: lbHold.min.toArray().map((n) => Number(n.toFixed(3))),
          max: lbHold.max.toArray().map((n) => Number(n.toFixed(3))),
        },
        onScreen: { stock: at(zMin), mid: at((zMin + zMax) / 2), muzzle: at(zMax), head: proj(parent.localToWorld(head.clone())) },
      };
    };
  }, [camera, scene]);
  return null;
}

/* Move the camera out to the counter and back.
 *
 * Eased in and out, so the move reads as a camera going somewhere rather than a
 * cut: out over SWING_MS, still for SWING_HOLD_MS while the number drops, back
 * over SWING_MS. When there is no swing the camera is the seat's own. */
function SwingCamera({ base, swing, counterAt, swingT = null }) {
  const { camera } = useThree();
  const from = useMemo(() => new THREE.Vector3(base.camera[0], base.camera[1], base.camera[2]), [base]);
  const at = useMemo(() => new THREE.Vector3(base.lookAt[0], base.lookAt[1], base.lookAt[2]), [base]);
  useEffect(() => {
    camera.position.copy(from);
    camera.lookAt(at);
    camera.updateProjectionMatrix();
  }, [camera, from, at]);
  useFrame(() => {
    if (!swing) {
      camera.position.copy(from);
      camera.lookAt(at);
      return;
    }
    /* the counter's own screen, in the room's coordinates. One object holds
       both blood values, so both seats swing to the same face rather than to a
       board of their own. */
    const board = new THREE.Vector3(
      DUEL_SPOT.x + counterAt.x,
      COUNTER_SCREEN.y,
      DUEL_SPOT.z + counterAt.z,
    );
    /* a step off that screen, square on to it, so the two numbers read flat
       across the frame; each seat stands off it a little differently so the
       move still reads as that player's own */
    const stand = new THREE.Vector3(
      board.x - 0.46,
      COUNTER_SCREEN.y + 0.10,
      board.z + (swing.seat === 0 ? 0.24 : -0.24),
    );
    /* a fixed elapsed time, for a capture that steps the move frame by frame
       instead of streaming it: same camera path, same easing, chosen instant */
    const t = swingT == null ? Date.now() - swing.started : swingT;
    const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
    const k = ease(Math.min(1, t / SWING_MS)) * (1 - ease(Math.max(0, (t - SWING_MS - SWING_HOLD_MS) / SWING_MS)));
    camera.position.lerpVectors(from, stand, k);
    camera.lookAt(at.clone().lerp(board, k));
  });
  return null;
}

function useRaisedWeapon(shot, seat) {
  const [raised, setRaised] = useState(null);
  const timer = useRef(null);
  const seen = useRef(null);
  useEffect(() => {
    if (!shot || shot.kind !== 'shot' || shot === seen.current) return undefined;
    seen.current = shot;
    const by = Number(shot.by);
    setRaised(by === Number(seat) ? 'mine' : 'theirs');
    /* the timer of an earlier shot must not put this one down: a shot inside
     * the hold of the one before it used to be cleared by the older timer,
     * which is a weapon that drops while it is still being fired */
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setRaised(null), SHOT_HOLD_MS);
    /* the hold outlives this effect run on purpose: the next shot clears it */
    return undefined;
  }, [shot, seat]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return raised;
}

export function DuelSeatView({
  seat = 0,
  table = 0,
  slots = [],
  over = false,
  onStand = null,
  panel = null,
  shot = null,
  items = ['beer', 'cigarettes', 'glass', 'saw'],
  /* the two life counts, seat 0 first, and their maximum: drawn on the boards
     beside the seats, not on the plate over the screen */
  life = null,
  lifeMax = null,
  counterAt: counterAtProp = null,
  /* a camera to use instead of the seat's own, for the raised framing */
  cam = null,
  lookAt = null,
  fov = null,
  /* a fixed instant of the damage move, in ms from the shot landing, so the
     move can be stepped for a capture; null lets it run on its own clock */
  swingT = null,
  swingSeat = 0,
  dpr = [1, 2],
  /* a development hook: what is under a point on the screen, so a slab in the
     frame can be named instead of guessed at */
  probe = false,
  pickupAt = null,
}) {
  /* the anchor of the table this match claimed, not the room's middle */
  const anchor = useMemo(() => seatAnchor(seat, table), [seat, table]);
  /* the seat across the table, where the other player sits */
  const far = useMemo(() => seatAnchor(1 - seat, table), [seat, table]);
  /* whose weapon is up right now, if anyone's: the shot event decides */
  const raised = useRaisedWeapon(shot, seat);
  /* which way the shot went decides which hold: across the table at the other
     player, or up under your own face */
  const selfAim = !!(shot && (shot.target === 'self' || shot.at === 'self'));
  /* The shot itself, in sound. It fires on the event the server resolved - the
   * one carrying a shell - and never on a synthetic one, so nothing is heard
   * for a shot that did not happen. A round that ends mid-shot cuts it. */
  const stopShot = useRef(null);
  const heardShot = useRef(null);
  useEffect(() => {
    if (!shot || shot.kind !== 'shot' || !shot.shell || shot === heardShot.current) return;
    heardShot.current = shot;
    if (stopShot.current) stopShot.current();
    stopShot.current = play.shot();
  }, [shot]);
  useEffect(() => {
    if (!over) return;
    if (stopShot.current) {
      stopShot.current();
      stopShot.current = null;
    }
  }, [over]);
  useEffect(() => () => { if (stopShot.current) stopShot.current(); }, []);
  const autoSwing = useDamageSwing(life);
  const swing = swingT == null ? autoSwing : { seat: swingSeat };
  const counterAt = counterAtProp || COUNTER_AT;
  if (!anchor) return null;
  return (
    <div className="duel-seat-view" role="dialog" aria-label="At the table">
      <Canvas
        dpr={dpr}
        shadows
        camera={{ position: cam || anchor.camera, fov: fov || 70, near: 0.05, far: 200 }}
        gl={{ antialias: true }}
      >
        {probe ? <PickProbe /> : null}
        <SwingCamera base={{ ...anchor, ...(cam ? { camera: cam } : {}), ...(lookAt ? { lookAt } : {}) }} swing={swing} counterAt={counterAt} swingT={swingT} />
        <color attach="background" args={['#0b0d10']} />
        <ambientLight intensity={0.32} />
        <RoomEnv />
        <HitBurst seat={seat} shot={shot} far={far} />
        <DuelRoom items={items} over={over} slots={slots} hideSeat={seat} hideGreeter hideProps={raised === 'mine' ? ['shotgun'] : null}>
          {/* the member's own hands, at their own seat: flat on the felt until
              their shot, and holding the weapon when it is their turn to fire */}
          {anchor && (
            <group
              position={[anchor.position[0] - DUEL_SPOT.x, 0, anchor.position[2] - DUEL_SPOT.z]}
              rotation={[0, anchor.facing, 0]}
            >
              <WeaponHands tint="#9a7558" up={raised === 'mine'} pose={selfAim ? 'self' : 'aim'} pickupAt={pickupAt} shot={shot} />
            </group>
          )}
          {life && (
            <CounterScreen mine={life[seat]} theirs={life[seat === 0 ? 1 : 0]} />
          )}
          {far && (
            <SeatedOpponent
              x={far.position[0] - DUEL_SPOT.x}
              z={far.position[2] - DUEL_SPOT.z}
              facing={far.facing}
              up={raised === 'theirs'}
            />
          )}
        </DuelRoom>
      </Canvas>
      {/* the card over the screen would sit across the board the camera is
          swinging to, so it steps out of the way while the move is running */}
      {swing ? null : panel}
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
        {onSit && (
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
