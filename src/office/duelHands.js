/*
 * duelHands.js — the hands, posed once, as a file.
 *
 * The seat view drew two boxes for hands. The modelled hands are one GLB with
 * two rigs in it - rig_R and rig_L, each a skinned hand of 1,288 vertices on a
 * 15-joint skeleton (a palm, four fingers of three joints, a thumb of two) -
 * and four clips: grip_stock_R, grip_fore_R, grip_stock_L, grip_fore_L. Each
 * clip is the pose that hand takes on that part of the gun.
 *
 * Two things this file exists to get right, both learned the hard way:
 *
 *   - the pose is applied once, at load, and then the mixer is thrown away. A
 *     grip does not move; running a mixer every frame to hold a still pose is
 *     work for nothing.
 *   - the clips are played to the end and clamped. An action left to loop is
 *     sampled at time % duration, so at exactly the duration it wraps to frame
 *     zero and the hand reads as unposed - a working clip looking inert.
 *
 * Instances are cloned with SkeletonUtils, not scene.clone(): a plain clone
 * shares the skeleton, so posing one copy poses both. The parsed file is kept
 * and cloned per mount, which is the same rule the props follow.
 */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/* the same file the props come from, named the same way */
const HANDS = 'hands';

function urlFor(id) {
  return new URL(`${import.meta.env.BASE_URL}models/duel/${id}.glb`, window.location.href).href;
}

let parsed = null;
let promise = null;
const listeners = new Set();

/* The parsed file, once. Resolves to null if it cannot be had: a missing hand
 * is a code hand, not a broken seat. */
export function loadHands() {
  if (parsed) return Promise.resolve(parsed);
  if (promise) return promise;
  const loader = new GLTFLoader();
  /* the host's policy names no blob: in connect-src, and the loader's default
   * image path fetches one for every texture inside a GLB; img-src does allow
   * it, so the same bytes are read through the image loader */
  loader.register((parser) => {
    parser.textureLoader = new TextureLoader(parser.options.manager);
    return { name: 'duel_image_textures' };
  });
  promise = new Promise((resolve) => {
    loader.load(
      urlFor(HANDS),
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

/* How far each finger's first joint turns toward the middle of the hand, in
 * radians: the index comes in hardest, the pinky the other way, so four rods
 * close into one wrapped shape. */
const SPREAD = { index: 0.13, middle: 0.03, ring: -0.06, pinky: -0.16 };

/* A posed instance: { right, left } as two groups ready to place, or null. */
export function handsInstance() {
  if (!parsed) return null;
  const scene = cloneSkinned(parsed.scene);
  scene.updateMatrixWorld(true);

  const pose = (rigName, clipName) => {
    const rig = scene.getObjectByName(rigName);
    if (!rig) return null;
    const clip = parsed.animations.find((a) => a.name === clipName);
    if (clip) {
      const mixer = new THREE.AnimationMixer(scene);
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.update(clip.duration);
      /* the action is left applied on purpose. Stopping it, or uncaching the
       * root, makes the mixer restore every bone's original transform - the
       * hand snaps back to the bind pose, fingers straight, and reads as a
       * hand that was never posed. The bones keep their last written values
       * once the mixer is dropped. */
    }
    /* The clips close the fingers themselves - every key of every clip holds
     * the grip, so any sample time gives a closed hand. Nothing is posed here
     * beyond the clip: a hand closed by code could never be animated later. */
    const findBone = (n) => {
      let hit = null;
      rig.traverse((o) => {
        if (hit || !o.isBone) return;
        if (o.name === n || o.name === `${n}_1` || o.name === `${n}_2`) hit = o;
      });
      return hit;
    };
    /* The fingers arrive as four separate rods with daylight between them. A
     * wrapped grip reads as one mass, so the first joint of each finger turns a
     * few degrees toward the middle of the hand and the gaps close. Only the
     * spread changes - the curl is still the clip's, joint for joint. */
    for (const [finger, spread] of Object.entries(SPREAD)) {
      const bone = findBone(`${finger}_1`);
      if (!bone) continue;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), spread);
      bone.quaternion.multiply(q);
    }

    rig.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    /* detached from the file's own tree: each rig is placed on its own */
    rig.parent && rig.parent.remove(rig);
    return rig;
  };

  const right = pose('rig_R', 'grip_stock_R');
  const left = pose('rig_L', 'grip_fore_L');
  if (!right || !left) return null;
  return { right, left };
}

/* What a component uses. Null on the first frame, the hands once the file is
 * parsed, and never a throw. */
export function useHands() {
  const [hands, setHands] = useState(() => handsInstance());
  useEffect(() => {
    let alive = true;
    const take = () => {
      if (!alive) return;
      const next = handsInstance();
      if (next) setHands(next);
    };
    if (handsInstance()) return () => { alive = false; };
    listeners.add(take);
    loadHands().then(take).catch(() => {});
    return () => {
      alive = false;
      listeners.delete(take);
    };
  }, []);
  return hands;
}

/* For a check or a diagnostic. */
export function handsState() {
  if (parsed) return 'ready';
  return promise ? 'loading' : 'idle';
}
