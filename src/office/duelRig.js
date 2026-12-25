/*
 * duelRig.js — the rigged hands, with the weapon bound to the palm.
 *
 * hands_rigged.glb is the same pair of rigs as hands.glb (rig_R, rig_L, a
 * `palm` bone on each, hand_R / hand_L carrying the skinned mesh) with the four
 * grip clips plus pickup_R, raise_R, return_R and selfshot_R, all 24 fps.
 *
 * The binding is the point of this file. Until now the weapon and the hands
 * were three independent transforms in the hold's frame, held together by
 * arithmetic that had to be redone whenever the weapon moved - which is why the
 * hands floated beside the stock no matter what numbers went in. The weapon is
 * now a child of the palm bone of rig_R, at the local transform the Blender
 * agent solved, and the hand carries it: wherever the hand goes, the weapon
 * goes, and the clips move the hand.
 *
 * The left hand is never parented. It is placed against the fore-end of the
 * weapon, which is the one placement that has to be computed here, and it plays
 * grip_fore_L.
 *
 * Everything is cloned per mount with SkeletonUtils: a plain clone shares the
 * skeleton, so posing one copy poses both.
 */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const RIG = 'hands_rigged';

function urlFor(id) {
  return new URL(`${import.meta.env.BASE_URL}models/duel/${id}.glb`, window.location.href).href;
}

let parsed = null;
let promise = null;
const listeners = new Set();

export function loadRig() {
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
      urlFor(RIG),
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

/* Play one clip on a rig and stop it there.
 *
 * The action is left applied on purpose: stopping it, or uncaching the root,
 * makes the mixer restore every bone's original transform and the hand snaps
 * back to the bind pose. The bones keep their last written values once the
 * mixer is dropped.
 *
 * `at` is the frame to hold, or null for the end of the clip. */
function playAt(scene, rigName, clipName, at = null) {
  const rig = scene.getObjectByName(rigName);
  if (!rig) return null;
  const clip = parsed.animations.find((a) => a.name === clipName);
  if (clip) {
    const mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const t = at == null ? clip.duration : Math.min(clip.duration, at);
    mixer.update(t);
  }
  rig.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      /* a skinned mesh is culled against the bind pose's bounding sphere, which
       * is nowhere near where the posed hand ends up */
      o.frustumCulled = false;
    }
  });
  return rig;
}

/* A fresh pair, posed on the clips asked for. */
export function rigInstance({ clipRight = 'grip_stock_R', clipLeft = 'grip_fore_L', at = null } = {}) {
  if (!parsed) return null;
  const scene = cloneSkinned(parsed.scene);
  scene.updateMatrixWorld(true);
  const right = playAt(scene, 'rig_R', clipRight, at);
  const left = playAt(scene, 'rig_L', clipLeft, at);
  if (!right || !left) return null;
  right.parent && right.parent.remove(right);
  left.parent && left.parent.remove(left);
  return { right, left };
}

export function useRig(opts = {}) {
  const [rig, setRig] = useState(() => rigInstance(opts));
  const key = `${opts.clipRight || ''}|${opts.clipLeft || ''}|${opts.at ?? ''}`;
  useEffect(() => {
    let alive = true;
    const take = () => {
      if (!alive) return;
      const next = rigInstance(opts);
      if (next) setRig(next);
    };
    take();
    if (parsed) return () => { alive = false; };
    listeners.add(take);
    loadRig().then(take).catch(() => {});
    return () => {
      alive = false;
      listeners.delete(take);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return rig;
}

export function rigState() {
  if (parsed) return 'ready';
  return promise ? 'loading' : 'idle';
}
