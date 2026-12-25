/*
 * duelModels.js — the props as files, loaded once and instantiated many times.
 *
 * The props were built from primitives in code, which got them on the table and
 * no further: a gun made of boxes reads as boxes at the distance the game is
 * played at. They are modelled now - one GLB per prop, PBR materials, origin at
 * the centre of the base, forward +Z - and served as files from
 * public/models/duel/, so they are copied beside the bundle rather than inlined
 * into it.
 *
 * Two rules this file keeps:
 *   - parse each file once. A GLB is parsed into geometry and materials and then
 *     cloned per instance; three's clone shares geometry and materials by
 *     reference, so eleven props on a table are eleven objects and one upload.
 *   - never leave a slot empty. Until a model has loaded - and if it fails to
 *     load - the caller draws the code-built prop instead, so the room is
 *     furnished at every moment of the load.
 *
 * Materials come from the GLB and are not touched here. If a model reads wrong
 * under the room's lamp, the model gets fixed, not this file.
 */
import { useEffect, useState } from 'react';
import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/* The ids, in the order they were swapped in: the worst-reading code prop
 * first. A prop in this set draws its model when the model has loaded and its
 * code version until then; a prop missing from it always draws code. That is
 * the flag - take an id out and that prop goes back to primitives. */
export const DUEL_MODEL_IDS = [
  'shotgun',
  'saw',
  'shells',
  'counter',
  'cuffs',
  'beer',
  'cigarettes',
  'pills',
  'magnifier',
  'adrenaline',
  'phone',
  'inverter',
  'jammer',
  'coin',
];

export const USE_MODELS = new Set(DUEL_MODEL_IDS);

const FOLDER = 'models/duel/';

/* url -> { state: 'loading' | 'ready' | 'failed', scene } */
const cache = new Map();
const listeners = new Set();

function urlFor(id) {
  return new URL(`${import.meta.env.BASE_URL}${FOLDER}${id}.glb`, window.location.href).href;
}

function announce() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      /* a listener that throws must not stop the others */
    }
  }
}

/* Load one prop. Resolves to the parsed scene, or null if it cannot be had: a
 * missing or broken model is a prop drawn from code, not a broken room. */
export function loadModel(id) {
  if (!USE_MODELS.has(id)) return Promise.resolve(null);
  const url = urlFor(id);
  const hit = cache.get(url);
  if (hit) {
    if (hit.state === 'ready') return Promise.resolve(hit.scene);
    if (hit.state === 'loading') return hit.promise;
    return Promise.resolve(null);
  }
  const entry = { state: 'loading', scene: null, promise: null };
  cache.set(url, entry);
  const loader = new GLTFLoader();
  /* The textures are inside the GLB, and three's loader decodes those by
   * fetching a blob: URL it builds itself. The host serves a policy whose
   * connect-src names no blob:, so that fetch is refused, every map comes back
   * null, and a screen shows the raw white factors it was modelled with - a
   * white rectangle instead of the readout. img-src does allow blob:, so the
   * image loader reads the same bytes and the maps survive. */
  loader.register((parser) => {
    parser.textureLoader = new TextureLoader(parser.options.manager);
    return { name: 'duel_image_textures' };
  });
  entry.promise = new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        entry.state = 'ready';
        entry.scene = gltf.scene;
        announce();
        resolve(gltf.scene);
      },
      undefined,
      () => {
        entry.state = 'failed';
        announce();
        resolve(null);
      },
    );
  });
  return entry.promise;
}

/* A fresh instance of a loaded prop, or null while there is none. The clone
 * shares geometry and materials with the parsed original - that is the point -
 * so nothing is parsed or uploaded twice. */
export function modelFor(id) {
  if (!USE_MODELS.has(id)) return null;
  const entry = cache.get(urlFor(id));
  if (!entry || entry.state !== 'ready' || !entry.scene) return null;
  const copy = entry.scene.clone(true);
  copy.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return copy;
}

/* What a component uses. It renders the code prop on the first frame, the model
 * on the frame after the file lands, and nothing about it throws. */
export function useDuelModel(id) {
  const [model, setModel] = useState(() => modelFor(id));
  useEffect(() => {
    let alive = true;
    const take = () => {
      if (!alive) return;
      const next = modelFor(id);
      if (next) setModel(next);
    };
    take();
    listeners.add(take);
    /* a component that mounts before anybody is near the room draws its code
     * prop and asks for nothing; wantDuelModels(true) is what starts the fetch,
     * and the listener above is how it hears about it */
    if (modelFor(id) || wanted) loadModel(id).then(take).catch(() => {});
    return () => {
      alive = false;
      listeners.delete(take);
    };
  }, [id]);
  return model;
}

/* Nothing is fetched until somebody is near the room.
 *
 * The props are 1.6 MB of GLB and most visits never walk to that end of the
 * floor, so the files are not asked for on load: the caller turns this on when
 * the member is near or inside the room, and off is the default. Once a model
 * is in the cache it stays there for the session, so walking in and out costs
 * nothing after the first time. Failures are ignored as everywhere: the code
 * prop covers them. */
let wanted = false;

export function wantDuelModels(on = true) {
  const next = !!on;
  if (next === wanted) return;
  wanted = next;
  if (next) preloadModels();
}

/* Load every prop ahead of the room being opened, so the table is furnished the
 * first time somebody looks at it. */
export function preloadModels() {
  if (!wanted) return;
  for (const id of DUEL_MODEL_IDS) loadModel(id).catch(() => {});
}

/* For a check or a diagnostic: what is in the cache, and in what state. */
export function modelStates() {
  const out = {};
  for (const id of DUEL_MODEL_IDS) {
    const entry = cache.get(urlFor(id));
    out[id] = entry ? entry.state : 'idle';
  }
  return out;
}
