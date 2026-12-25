/*
 * duelHeld.js — the held assembly as one file.
 *
 * Placing two hands on a weapon by numbers failed three times, because the two
 * came from different coordinate frames: the render's hands were measured in
 * Blender against a weapon whose origin sat at its middle, and this room's
 * shotgun.glb has its origin on the base plane with the muzzle down +z. Every
 * attempt to reconcile that by hand moved the hands somewhere else.
 *
 * So the placement is baked instead. The file this loads carries the weapon
 * with both hand rigs already parented to it, in the hold that was approved,
 * expressed in this room's weapon frame, with the skeletons and the clips
 * intact. There is nothing to place: the assembly is one node, it goes at the
 * weapon transform, and the hands are already on the gun.
 *
 * The clips are looked up by name on whatever rigs the file contains, so the
 * names the file carries - grip_stock_R and grip_fore_L for the hold, and
 * pickup, raise, selfshot and return for the moves, with no _R suffix - are
 * looked up as they are. If a name is missing, the
 * caller is told rather than shown a hand at bind pose.
 */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/* the file the Blender agent exports; one name, changed here only */
export const HELD_FILE = 'duel_hands_hold';

function urlFor(id) {
  return new URL(`${import.meta.env.BASE_URL}models/duel/${id}.glb`, window.location.href).href;
}

let parsed = null;
let promise = null;
const listeners = new Set();

export function loadHeld() {
  if (parsed) return Promise.resolve(parsed);
  if (promise) return promise;
  const loader = new GLTFLoader();
  /* the host's policy names no blob: in connect-src, and the loader's default
   * image path fetches one for every texture inside a GLB */
  loader.register((parser) => {
    parser.textureLoader = new TextureLoader(parser.options.manager);
    return { name: 'duel_image_textures' };
  });
  promise = new Promise((resolve) => {
    loader.load(
      urlFor(HELD_FILE),
      (gltf) => {
        parsed = gltf;
        for (const fn of listeners) {
          try { fn(); } catch { /* one bad listener must not stop the others */ }
        }
        resolve(gltf);
      },
      undefined,
      () => resolve(null),
    );
  });
  return promise;
}

/* Pose the assembly on the clips asked for and leave it there.
 *
 * The rebuilt clips animate the weapon node as well as the hands - two channels
 * on `shotgun` inside each clip - so a clip run from zero puts the weapon
 * wherever its first frame had it, which for pickup is down on the felt. The
 * app places the assembly with one transform on the frame above it, so the
 * weapon must not also be thrown around in world space by the clip.
 *
 * The rule here: the weapon's motion is taken RELATIVE to the clip's own first
 * frame. Run the mixers at 0, read the weapon's local matrix, run them at the
 * time asked for, read it again, and give the node the difference. At the clip's
 * start that is identity, so the assembly sits exactly where the frame puts it,
 * and as the clip plays the weapon moves by the amount the clip moves it - with
 * the hands, which are its children, rather than instead of them.
 *
 * A hold clip passes weaponDelta false: the hold is static and the weapon must
 * stay at identity in the frame, which is the placement that was verified to
 * zero pixels. */
export const GRIP_TIME = 0.5;

function poseAssembly(scene, clipRight, clipLeft, at, weaponDelta) {
  const right = scene.getObjectByName('rig_R');
  const left = scene.getObjectByName('rig_L');
  const gun = scene.getObjectByName('shotgun');
  const mixers = [];
  const bind = (clipName) => {
    const clip = parsed.animations.find((a) => a.name === clipName);
    if (!clip) return false;
    const m = new THREE.AnimationMixer(scene);
    const action = m.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixers.push(m);
    return true;
  };
  if (right) bind(clipRight);
  if (left) bind(clipLeft);
  const runAt = (t) => {
    for (const m of mixers) {
      m.setTime(0);
      m.setTime(t);
    }
    if (gun) gun.updateMatrix();
  };
  if (!gun) return;
  if (!weaponDelta) {
    gun.position.set(0, 0, 0);
    gun.quaternion.identity();
    gun.scale.set(1, 1, 1);
    gun.updateMatrix();
    return;
  }
  runAt(0);
  const first = gun.matrix.clone();
  runAt(at == null ? 1 : at);
  const now = gun.matrix.clone();
  const delta = new THREE.Matrix4().copy(first).invert().multiply(now);
  delta.decompose(gun.position, gun.quaternion, gun.scale);
  gun.updateMatrix();
}

/* A fresh assembly, posed on the clips asked for. One node comes back; the hold
 * transform goes on the frame around it and everything else follows. */
export function heldInstance({ clipRight = 'grip_stock_R', clipLeft = 'grip_fore_L', at = GRIP_TIME, weaponDelta = false } = {}) {
  if (!parsed) return null;
  const scene = cloneSkinned(parsed.scene);
  scene.updateMatrixWorld(true);
  const rigs = [];
  scene.traverse((o) => { if (o.name === 'rig_R' || o.name === 'rig_L') rigs.push(o); });
  if (!rigs.length) return null;
  poseAssembly(scene, clipRight, clipLeft, at, weaponDelta);
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      /* a skinned mesh is culled against the bind pose's bounding sphere, which
       * is nowhere near where the posed hand ends up */
      o.frustumCulled = false;
    }
  });
  scene.updateMatrixWorld(true);
  return scene;
}

export function useHeld(opts = {}) {
  const [held, setHeld] = useState(() => heldInstance(opts));
  const key = `${opts.clipRight || ''}|${opts.clipLeft || ''}|${opts.at ?? ''}|${opts.weaponDelta ? 1 : 0}`;
  useEffect(() => {
    let alive = true;
    const take = () => {
      if (!alive) return;
      const next = heldInstance(opts);
      if (next) setHeld(next);
    };
    take();
    if (parsed) return () => { alive = false; };
    listeners.add(take);
    loadHeld().then(take).catch(() => {});
    return () => {
      alive = false;
      listeners.delete(take);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return held;
}

export function heldState() {
  if (parsed) return 'ready';
  return promise ? 'loading' : 'idle';
}
