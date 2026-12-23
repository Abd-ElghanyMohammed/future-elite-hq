/*
 * tt-net.test.mjs — the two packets a member match sends.
 *
 * The authority sends the ball with its score and games; the other side sends
 * its paddle. These are the shapes the server forwards, so what is checked here
 * is that a packet carries exactly what the far side needs and nothing it could
 * be tricked by, and that an older packet with only p and v still reads.
 */
import { ballPacket, paddlePacket, readBall } from '../src/office/ttNet.js';
import { newMatch, serve, scorePoint } from '../src/office/tt.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); }
};

// the authority's packet: ball, score line, games
let s = serve(newMatch({ server: 0 }));
const packet = ballPacket('match-1', s);
check('a live ball produces a packet', !!packet);
check('the packet names the match', packet.match_id === 'match-1');
check('the packet carries the ball position', Array.isArray(packet.p) && packet.p.length === 3, JSON.stringify(packet.p));
check('the packet carries the velocity', Array.isArray(packet.v) && packet.v.length === 3);
check('the packet carries the score line', typeof packet.hud === 'string' && packet.hud.includes('-'), packet.hud);
check('the packet carries the games', Array.isArray(packet.games) && packet.games.length === 2, JSON.stringify(packet.games));

// the games in the packet are the authority's, not the receiver's
let g = newMatch({ server: 0 });
for (let i = 0; i < 11; i++) g = scorePoint(g, 0);
check('a won game shows in the packet', ballPacket('m', serve(g)).games[0] === 1, JSON.stringify(ballPacket('m', serve(g)).games));

// a dead ball has nothing worth sending
check('no packet without a match id', ballPacket('', s) === null);
check('no packet for a dead ball', ballPacket('m', { ...s, ball: { ...s.ball, live: false } }) === null);
check('no packet without a ball', ballPacket('m', newMatch()) === null);

// the far side's packet: its paddle, and nothing else
const pp = paddlePacket('match-1', 0.42);
check('the paddle packet carries px', pp && pp.px === 0.42, JSON.stringify(pp));
check('the paddle packet carries no ball', pp && pp.p === undefined && pp.v === undefined);
check('the paddle packet is a tt_ball frame', pp.type === 'tt_ball');
check('a missing paddle makes no packet', paddlePacket('match-1', NaN) === null);
check('a missing match id makes no packet', paddlePacket('', 0.2) === null);

// reading what arrived
const got = readBall({ type: 'tt_ball', match_id: 'm', p: [0, 1, 2], px: -0.3, hud: '1-0', games: [1, 0] });
check('the ball is read back', JSON.stringify(got.p) === '[0,1,2]');
check('the paddle is read back', got.px === -0.3, String(got.px));
check('the score line is read back', got.hud === '1-0');
check('the games are read back', JSON.stringify(got.games) === '[1,0]');
check('an older packet with only p and v still reads', !!readBall({ type: 'tt_ball', p: [0, 0, 0], v: [0, 0, 0] }));
check('a message of another type reads as nothing', readBall({ type: 'tt_start' }) === null);
check('an empty frame reads as nothing', readBall({ type: 'tt_ball' }) === null);
check('a malformed ball is dropped', readBall({ type: 'tt_ball', p: ['a', 'b', 'c'] }) === null);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
