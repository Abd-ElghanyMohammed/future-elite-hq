/*
 * tt.js — table tennis: the rules, the ball and the bot, with no drawing in it.
 *
 * Everything here is a pure function of state, so a whole match can be played
 * in a few milliseconds in a test instead of on a screen. The scene draws what
 * this returns; it never decides a point.
 *
 * The rules are the ones the shipped game already used and the ones he wants:
 * a game to 11, won by 2, best of 3, the serve changing every 2 points and
 * every point once both are at 10-10.
 *
 * Measurements are real table tennis in metres: a 2.74 x 1.525 table at 0.76,
 * a 0.1525 net. The scene scales them; the physics does not care.
 */

export const TABLE = { l: 2.74, w: 1.525, h: 0.76, net: 0.1525 };
export const RULES = { to: 11, margin: 2, bestOf: 3, servesEach: 2 };

const G = 9.81;
const BALL_R = 0.02;

/* A paddle reach: how far from the end of the table a player can return a ball,
 * and how far sideways they can reach from where they stand. */
export const REACH = { z: 0.55, x: 0.62, y0: 0.45, y1: 1.45 };

export function newMatch({ server = 0, rules = RULES, first = null } = {}) {
  return {
    rules,
    score: [0, 0],
    games: [],
    gamesWon: [0, 0],
    server,
    serveCount: 0,
    phase: 'serve', // serve | rally | point | match
    winner: null,
    lastPointBy: null,
    ball: null,
    serveTo: first === null ? server : first,
    rally: 0,
  };
}

/* Who serves the next point: every servesEach points, and every point once
 * both players are one short of the game. */
export function serverOf(state) {
  const { servesEach } = state.rules;
  const total = state.score[0] + state.score[1];
  const both = state.score[0] >= state.rules.to - 1 && state.score[1] >= state.rules.to - 1;
  if (both) return (state.server + total) % 2;
  return (state.server + Math.floor(total / servesEach)) % 2;
}

/* A point. Returns a new state; a game or the match may end inside it. */
export function scorePoint(state, by) {
  // a finished match does not score: nothing after the last point changes it
  if (state.phase === 'match') return state;
  const next = { ...state, score: [...state.score] };
  next.score[by] += 1;
  next.lastPointBy = by;
  const { to, margin, bestOf } = next.rules;
  const [a, b] = next.score;
  const won = (a >= to || b >= to) && Math.abs(a - b) >= margin;
  if (!won) {
    next.phase = 'point';
    return next;
  }
  next.gamesWon = [...next.gamesWon];
  next.gamesWon[by] += 1;
  next.games = [...next.games, { score: [a, b] }];
  const need = Math.ceil(bestOf / 2);
  if (next.gamesWon[by] >= need) {
    next.phase = 'match';
    next.winner = by;
    return next;
  }
  // a new game: the score goes back to nothing and the serve passes to the
  // player who did not serve the last point of the game
  next.score = [0, 0];
  next.server = (next.server + 1) % 2;
  next.phase = 'point';
  return next;
}

/* The score as the board and the result line want it. */
export function scoreLine(state) {
  const games = state.games.map((g) => `${g.score[0]}-${g.score[1]}`);
  const live = state.phase === 'match' ? [] : [`${state.score[0]}-${state.score[1]}`];
  return games.concat(live).join(', ');
}

/* Put the ball in play. The serve is a slow lob that must bounce on the
 * server's side first: it is aimed so it lands on their half and crosses. */
export function serve(state) {
  const who = serverOf(state);
  const dir = who === 0 ? -1 : 1; // 0 is the near end (z negative)
  const next = { ...state, phase: 'rally', rally: 0 };
  next.ball = {
    p: [0, TABLE.h + 0.18, dir * (TABLE.l / 2 - 0.08)],
    v: [0, 2.2, -dir * 3.4],
    lastHitBy: who,
    bounced: { self: false, other: false },
    live: true,
  };
  return next;
}

function inTableXZ(x, z) {
  return Math.abs(x) <= TABLE.w / 2 && Math.abs(z) <= TABLE.l / 2;
}

/* One step of the ball. Returns { state, event } where event is one of
 * 'bounce', 'net', 'point' or null, so the scene can play a sound and the
 * score can be settled in one place. */
export function stepBall(state, dt) {
  if (!state.ball || !state.ball.live) return { state, event: null };
  const ball = { ...state.ball, p: [...state.ball.p], v: [...state.ball.v] };
  const step = Math.min(dt, 0.05);
  ball.v[1] -= G * step;
  ball.p[0] += ball.v[0] * step;
  ball.p[1] += ball.v[1] * step;
  ball.p[2] += ball.v[2] * step;

  // the net: crossing the middle below its top is a fault by whoever hit it
  const crossed = Math.sign(ball.p[2]) !== Math.sign(state.ball.p[2]);
  if (crossed && ball.p[1] < TABLE.h + TABLE.net) {
    const next = { ...state, ball: { ...ball, live: false } };
    return { state: next, event: 'net' };
  }

  // the table: a bounce on the surface
  if (ball.p[1] <= TABLE.h && inTableXZ(ball.p[0], ball.p[2]) && ball.v[1] < 0) {
    ball.p[1] = TABLE.h;
    ball.v[1] = -ball.v[1] * 0.78;
    const side = ball.p[2] < 0 ? 0 : 1;
    const hit = ball.lastHitBy;
    const bounced = { ...ball.bounced };
    if (side === hit) bounced.self = true;
    else bounced.other = true;
    ball.bounced = bounced;
    return { state: { ...state, ball }, event: 'bounce' };
  }

  // gone past the end of the table and below it: the rally is over
  if (ball.p[1] < 0.15 || Math.abs(ball.p[2]) > TABLE.l / 2 + 0.9 || Math.abs(ball.p[0]) > TABLE.w / 2 + 0.9) {
    return { state: { ...state, ball: { ...ball, live: false } }, event: 'point' };
  }
  return { state: { ...state, ball }, event: null };
}

/* Whose point a dead ball is: the player who did NOT hit it last, unless the
 * ball never reached their side, in which case the hitter lost it. */
export function pointWinner(state) {
  const ball = state.ball;
  if (!ball) return null;
  const hitter = ball.lastHitBy;
  const landedOnOther = ball.bounced.other;
  const faulted = !landedOnOther;
  return faulted ? (hitter === 0 ? 1 : 0) : hitter;
}

/* A return. The contact point is where the ball met the paddle, in -1..1 across
 * and up, which is what gives the shot its direction and its spin. */
export function hit(state, player, contact = { x: 0, y: 0 }) {
  const ball = state.ball;
  if (!ball || !ball.live) return { state, event: null };
  const toward = player === 0 ? 1 : -1;
  const speed = 4.6 + Math.min(2.4, (state.rally || 0) * 0.18);
  const next = {
    ...state,
    rally: (state.rally || 0) + 1,
    ball: {
      p: [...ball.p],
      v: [
        (contact.x || 0) * 2.6,
        1.35 + (contact.y || 0) * 0.5,
        toward * speed,
      ],
      lastHitBy: player,
      bounced: { self: false, other: false },
      live: true,
    },
  };
  return { state: next, event: 'hit' };
}

/* Can this player return the ball right now, and with what contact? */
export function canHit(state, player, paddleX) {
  const ball = state.ball;
  if (!ball || !ball.live) return null;
  const endZ = player === 0 ? -1 : 1;
  const towardPlayer = player === 0 ? ball.v[2] < 0 : ball.v[2] > 0;
  if (!towardPlayer) return null;
  const near = Math.abs(ball.p[2] - endZ * (TABLE.l / 2 + 0.18)) < REACH.z;
  const across = Math.abs(ball.p[0] - paddleX) < REACH.x;
  const height = ball.p[1] > REACH.y0 && ball.p[1] < REACH.y1;
  if (!near || !across || !height) return null;
  return { x: (ball.p[0] - paddleX) / REACH.x, y: (ball.p[1] - TABLE.h) / 0.6 };
}

/* The bot: it moves its paddle toward where the ball will cross its end and
 * returns it with a little error, so a decent player can beat it. */
export function botStep(state, dt, paddle, skill = 0.8) {
  const ball = state.ball;
  let x = paddle;
  if (ball && ball.live) {
    const endZ = TABLE.l / 2 + 0.18;
    const toward = ball.v[2] > 0;
    if (toward) {
      const t = Math.max(0, (endZ - ball.p[2]) / (ball.v[2] || 0.001));
      const predict = ball.p[0] + ball.v[0] * t;
      x += (Math.max(-TABLE.w / 2, Math.min(TABLE.w / 2, predict)) - x) * Math.min(1, dt * 6);
    }
  }
  return x;
}

/* A whole match against the bot, in plain JavaScript: no screen, no clock
 * beyond the fixed step. Used by the tests to prove the rules. */
export function playBotMatch({ rules = RULES, skill = 0.8, human = 0.72, seed = 1, maxSeconds = 600 } = {}) {
  let state = newMatch({ rules });
  let paddle = [0, 0];
  const dt = 1 / 60;
  let t = 0;
  // mulberry32: a small, well-behaved generator. The usual multiply-and-modulo
  // one loses its low bits past 2^53 and deals the same number every time.
  let rng = seed >>> 0;
  const rand = () => {
    rng = (rng + 0x6d2b79f5) >>> 0;
    let t2 = rng;
    t2 = Math.imul(t2 ^ (t2 >>> 15), t2 | 1);
    t2 ^= t2 + Math.imul(t2 ^ (t2 >>> 7), t2 | 61);
    return ((t2 ^ (t2 >>> 14)) >>> 0) / 4294967296;
  };
  while (state.phase !== 'match' && t < maxSeconds) {
    if (state.phase === 'serve' || state.phase === 'point') {
      state = serve(state);
    }
    const { state: s1, event } = stepBall(state, dt);
    state = s1;
    if (event === 'point' || event === 'net') {
      const who = event === 'net' ? (state.ball.lastHitBy === 0 ? 1 : 0) : pointWinner(state);
      state = scorePoint(state, who);
      t += 1;
      continue;
    }
    // player 0 is the bot's opponent, played by the same simple rule
    for (const p of [0, 1]) {
      const contact = canHit(state, p, paddle[p]);
      if (contact) {
        const miss = rand() > (p === 0 ? human : skill);
        if (!miss) {
          const { state: s2 } = hit(state, p, contact);
          state = s2;
        }
      }
    }
    paddle = [botStep(state, dt, paddle[0], skill), botStep(state, dt, paddle[1], skill)];
    t += dt;
  }
  return { state, seconds: t };
}
