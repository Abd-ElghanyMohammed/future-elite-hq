/*
 * ttNet.js — the two packets a member match needs, and what they mean.
 *
 * The room socket carries table tennis frames between two members. There are
 * only two shapes, and both are built here so they can be checked without a
 * browser: the authority's ball packet (the ball, the score line, the games),
 * and the other side's paddle packet (where that player's paddle is), which
 * goes the other way so the side running the physics can put the opponent's
 * paddle where the opponent actually put it.
 *
 * Nothing here talks to a socket. It builds objects, and reads them back.
 */
import { scoreLine } from './tt.js';

const round = (n) => Math.round(n * 1000) / 1000;

/* The side that owns the physics, ten times a second. Null when there is no
 * ball in play: a dead ball has nothing worth sending. */
export function ballPacket(matchId, state) {
  if (!matchId || !state || !state.ball || !state.ball.live) return null;
  const p = state.ball.p;
  const v = state.ball.v;
  if (!Array.isArray(p) || !Array.isArray(v)) return null;
  const games = Array.isArray(state.gamesWon) ? state.gamesWon : [0, 0];
  return {
    type: 'tt_ball',
    match_id: matchId,
    p: [round(p[0]), round(p[1]), round(p[2])],
    v: [round(v[0]), round(v[1]), round(v[2])],
    hud: scoreLine(state),
    games: [Number(games[0]) || 0, Number(games[1]) || 0],
  };
}

/* The other side, ten times a second: only its paddle. It is not running the
 * ball, so it has no ball to send. */
export function paddlePacket(matchId, px) {
  if (!matchId) return null;
  if (typeof px !== 'number' || !Number.isFinite(px)) return null;
  return { type: 'tt_ball', match_id: matchId, px: round(px) };
}

/* What arrived, narrowed to the fields that are actually there. A packet from
 * an older client carries only p and v and still works. */
export function readBall(msg) {
  if (!msg || msg.type !== 'tt_ball') return null;
  const out = {};
  if (Array.isArray(msg.p) && msg.p.length === 3) {
    const p = msg.p.map(Number);
    if (p.every((n) => Number.isFinite(n))) out.p = p;
  }
  if (typeof msg.px === 'number' && Number.isFinite(msg.px)) out.px = msg.px;
  if (typeof msg.hud === 'string') out.hud = msg.hud;
  if (Array.isArray(msg.games) && msg.games.length === 2) {
    const g = msg.games.map(Number);
    if (g.every((n) => Number.isFinite(n))) out.games = g;
  }
  return Object.keys(out).length ? out : null;
}
