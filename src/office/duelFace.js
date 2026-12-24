/*
 * duelFace.js — the other player's face, as the file he approved.
 *
 * Not a prop: the props on the table are centred on their own base and listed in
 * the manifest, and a head is neither. It is loaded the way the hands are -
 * parsed once, cloned per mount, and never a throw - so a missing file leaves a
 * face-less chair rather than a broken seat, and the caller draws the code mask
 * until it lands.
 *
 * skull_mask_grime3.glb: one shell, 1182 vertices, one baked material. Its origin
 * is on the base of the jaw and its face is on its own -z.
 */
import { useEffect, useState } from 'react';
import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const FILE = 'skull_mask';

let parsed = null;
let promise = null;
const listeners = new Set();

function urlFor() {
  return new URL(`${import.meta.env.BASE_URL}models/duel/${FILE}.glb`, window.location.href).href;
}

export function loadFace() {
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
      urlFor(),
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

export function faceInstance() {
  if (!parsed) return null;
  const scene = cloneSkinned(parsed.scene);
  scene.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  return scene;
}

export function useFace() {
  const [face, setFace] = useState(() => faceInstance());
  useEffect(() => {
    let alive = true;
    const take = () => {
      if (!alive) return;
      const next = faceInstance();
      if (next) setFace(next);
    };
    if (faceInstance()) return () => { alive = false; };
    listeners.add(take);
    loadFace().then(take).catch(() => {});
    return () => {
      alive = false;
      listeners.delete(take);
    };
  }, []);
  return face;
}
