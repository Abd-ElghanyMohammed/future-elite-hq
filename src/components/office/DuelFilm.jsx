/*
 * DuelFilm.jsx — the camera that films the room.
 *
 * This is not the game's first-person camera. That one belongs to the match
 * piece and is driven by where a seat is; this is a presentation rig that walks
 * a viewer in through the door, over the table and down into the near seat, so
 * the atmosphere can be shown before any of the match exists.
 *
 * Mount it inside the office canvas - one line, `<DuelFilmRig />` - and it takes
 * the camera for DUEL_FILM.seconds, then puts it back exactly where it found it.
 * It draws nothing and decides nothing; the room and the props are the subject.
 *
 * The path is the shot list: the doorway, the lamp, the props on the table, and
 * the view across at the empty chair opposite.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { DUEL_SEATS, DUEL_SPOT } from '../../office/duelPlan.js';

/* The flag. The rig may only take the camera when the page was opened to film,
 * so a member who walks into the room during a match can never lose their view
 * to it: `?duel=film` in the URL, and nothing else, turns it on. */
export const DUEL_FILM_PARAM = 'duel';
export const DUEL_FILM_VALUE = 'film';

export function filmMode(search = typeof location !== 'undefined' ? location.search : '') {
  try {
    return new URLSearchParams(search).get(DUEL_FILM_PARAM) === DUEL_FILM_VALUE;
  } catch {
    return false;
  }
}

const SOUTH = DUEL_SPOT.z + 4.3;   // the wall the door is in
const TABLE = DUEL_TABLE_TOP();

function DUEL_TABLE_TOP() {
  return 0.75;
}

/* Each keyframe is a moment: where the camera is and what it is looking at. The
 * times are fractions of the clip, so changing DUEL_FILM.seconds changes the
 * length and not the shot. */
export const DUEL_FILM = {
  seconds: 20,
  shots: [
    /* outside, on the path, the doorway ahead */
    { at: 0.0, from: [DUEL_SPOT.x, 1.58, SOUTH + 2.6], look: [DUEL_SPOT.x, 1.15, SOUTH - 1.2] },
    /* at the threshold */
    { at: 0.18, from: [DUEL_SPOT.x, 1.56, SOUTH + 0.35], look: [DUEL_SPOT.x, 1.1, SOUTH - 2.2] },
    /* inside, the lamp and the table in one frame */
    { at: 0.38, from: [DUEL_SPOT.x, 1.5, DUEL_SPOT.z + 3.1], look: [0, DUEL_TABLE_TOP() + 0.2, DUEL_SPOT.z] },
    /* low over the table: the props, the coin, the grain of the wood */
    { at: 0.56, from: [DUEL_SPOT.x + 0.15, 1.34, DUEL_SPOT.z + 1.85], look: [0, DUEL_TABLE_TOP() + 0.06, DUEL_SPOT.z - 0.1] },
    /* into the near seat, and across at the chair opposite */
    { at: 0.78, from: DUEL_SEATS[0].camera, look: DUEL_SEATS[0].lookAt },
    /* hold: the other chair, the lamp above it, the dark around both */
    { at: 1.0, from: DUEL_SEATS[0].camera, look: DUEL_SEATS[0].lookAt },
  ],
};

const ease = (t) => t * t * (3 - 2 * t);

function sample(fraction) {
  const shots = DUEL_FILM.shots;
  let a = shots[0];
  let b = shots[shots.length - 1];
  for (let i = 0; i < shots.length - 1; i += 1) {
    if (fraction >= shots[i].at && fraction <= shots[i + 1].at) {
      a = shots[i];
      b = shots[i + 1];
      break;
    }
  }
  const span = Math.max(0.0001, b.at - a.at);
  const t = ease(Math.min(1, Math.max(0, (fraction - a.at) / span)));
  const mix = (p, q) => [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
    p[2] + (q[2] - p[2]) * t,
  ];
  return { from: mix(a.from, b.from), look: mix(a.look, b.look) };
}

/* The rig itself. `active` lets a caller hold it still, and `onDone` fires once
 * when the clip has played out, so a page can stop it without polling. */
export function DuelFilmRig({ active = true, onDone = null, loop = false } = {}) {
  const { camera, set, size, gl } = useThree();
  const started = useRef(null);
  const shot = useRef(null);
  const done = useRef(false);

  /* The office canvas is ORTHOGRAPHIC. A camera walked inside a room under an
   * ortho frustum can leave the room outside what it shows, which is a black
   * frame however correct the position is. So film mode swaps the default
   * camera for a perspective one of its own for the length of the clip, and
   * puts the ortho camera back on the way out. */
  useEffect(() => {
    const before = camera;
    const persp = new THREE.PerspectiveCamera(48, 1, 0.05, 400);
    shot.current = persp;
    set({ camera: persp });
    return () => {
      shot.current = null;
      set({ camera: before });
      before.updateProjectionMatrix();
    };
  }, []);

  /* And the chrome: the header, the prompts and the bottom bar are DOM around
   * the canvas, not part of the room. Every sibling of the canvas's ancestors
   * is hidden for the clip and restored exactly as it was, so no class name has
   * to be guessed and nothing stays hidden if film mode ends. */
  useEffect(() => {
    const canvasEl = gl.domElement;
    const hidden = new Map();
    const hideSiblings = () => {
      let node = canvasEl;
      while (node && node.parentElement && node !== document.body) {
        const parent = node.parentElement;
        for (const child of Array.from(parent.children)) {
          if (child === node || child.contains(canvasEl) || hidden.has(child)) continue;
          hidden.set(child, child.style.display);
          child.style.display = 'none';
        }
        node = parent;
      }
    };
    hideSiblings();
    /* The shell keeps drawing after the clip starts - a prompt appears when the
     * member walks near a desk, a panel opens - so the hiding is kept up rather
     * than done once. Anything new that is not the canvas is hidden too. */
    const watch = new MutationObserver(hideSiblings);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      for (const [el, was] of hidden) el.style.display = was;
      hidden.clear();
    };
  }, [gl]);

  useFrame(() => {
    if (!active || !shot.current) return;
    const now = performance.now();
    if (started.current === null) started.current = now;
    const elapsed = (now - started.current) / 1000;
    let fraction = elapsed / DUEL_FILM.seconds;
    if (fraction >= 1) {
      if (loop) {
        started.current = now;
        fraction = 0;
      } else {
        fraction = 1;
        if (!done.current) {
          done.current = true;
          onDone && onDone();
        }
      }
    }
    const { from, look } = sample(fraction);
    /* never let the eye go below the table top: under it the frame is a flat
     * black however the room is lit */
    from[1] = Math.max(1.05, from[1]);
    const cam = shot.current;
    cam.aspect = size.width / Math.max(1, size.height);
    cam.position.set(from[0], from[1], from[2]);
    cam.lookAt(new THREE.Vector3(look[0], look[1], look[2]));
    cam.updateProjectionMatrix();
  });

  return null;
}

export default DuelFilmRig;
