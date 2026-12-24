/*
 * duelShots.js — the film's shot list, in plain numbers.
 *
 * Out of DuelFilm.jsx so a test can walk it. The camera used to fly through the
 * furniture at about ten seconds: a path that cannot be checked is a path that
 * will do it again the next time a chair or a prop grows, so the list lives here
 * and tools/duel-film-clearance.mjs marches it against the room's real bounds.
 *
 * Times are fractions of DUEL_FILM.seconds, so changing the length of the clip
 * changes nothing about the shot.
 */
import { DUEL_SEATS, DUEL_SPOT, DUEL_TABLE } from './duelPlan.js';

const SOUTH = DUEL_SPOT.z + 4.3;   // the wall the door is in
const TOP = DUEL_TABLE.h;

export const DUEL_FILM = {
  seconds: 20,
  shots: [
    /* outside, on the path, the doorway ahead */
    { at: 0.0, from: [DUEL_SPOT.x, 1.58, SOUTH + 2.6], look: [DUEL_SPOT.x, 1.15, SOUTH - 1.2] },
    /* at the threshold */
    { at: 0.18, from: [DUEL_SPOT.x, 1.56, SOUTH + 0.35], look: [DUEL_SPOT.x, 1.1, SOUTH - 2.2] },
    /* inside: the lamp, the table and the felt, from over the near chair. The
     * eye is high enough here to see the felt across the chair's back. */
    { at: 0.38, from: [DUEL_SPOT.x, 1.52, DUEL_SPOT.z + 2.55], look: [0, TOP + 0.2, DUEL_SPOT.z] },
    /* down on the felt, level with the near edge: the props fill the frame and
     * the felt runs off the near and side edges, which is the shot the room is
     * built for. Clearance to the rail is 0.3 m; see the clearance test. */
    { at: 0.56, from: [DUEL_SPOT.x + 0.08, 1.16, DUEL_SPOT.z + 1.15], look: [0, TOP + 0.1, DUEL_SPOT.z - 0.9] },
    /* back up and over the near chair's back, so the descent into the seat
     * passes above it instead of through it */
    { at: 0.68, from: [DUEL_SPOT.x, 1.42, DUEL_SPOT.z + 1.95], look: [0, TOP + 0.1, DUEL_SPOT.z - 0.2] },
    /* into the near seat, and across at the chair opposite */
    { at: 0.78, from: seatCam(), look: seatLook() },
    /* hold: the other chair, the lamp above it, the dark around both */
    { at: 1.0, from: seatCam(), look: seatLook() },
  ],
};

function seatCam() {
  const c = DUEL_SEATS[0].camera;
  return [c.x, c.y, c.z];
}

function seatLook() {
  const l = DUEL_SEATS[0].lookAt;
  return [l.x, l.y, l.z];
}

/* The camera's eye at a moment of the clip, eased the way the rig eases it, so
 * the test walks the path the renderer actually takes. */
const ease = (t) => t * t * (3 - 2 * t);

export function shotAt(fraction) {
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
