/*
 * tt-rally.test.mjs — a rally driven the way the match drives it.
 *
 * The match component steps the ball from requestAnimationFrame with a clamped
 * dt, and turns pointer position into a paddle. This runs the same calls at a
 * fixed 1/60 step, without a browser or a GPU, so the ball's flight, the net,
 * the bounces, the hits and the point scoring are proven even where the render
 * is too slow to photograph. It is the physics and the flow, not the look.
 */
import { newMatch, serve, stepBall, canHit, hit, scorePoint, pointWinner, scoreLine, RULES } from '../src/office/tt.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); }
};

const DT = 1 / 60;
const paddle = [0, 0];
let s = newMatch({ rules: RULES });
let hits = 0, points = 0, crossings = 0, bounces = 0, nets = 0;
let lastZ = null;

for (let i = 0; i < 60 * 20; i++) {
  if (!s.ball || !s.ball.live) { s = serve(s); lastZ = s.ball.p[2]; }
  // both players keep the paddle under the ball, the way a player who is
  // paying attention would; this is a rally, not a test of the bot
  paddle[0] = s.ball.p[0];
  paddle[1] = s.ball.p[0];
  const { state: stepped, event } = stepBall(s, DT);
  s = stepped;
  if (s.ball && lastZ !== null && Math.sign(s.ball.p[2]) !== Math.sign(lastZ)) crossings++;
  if (s.ball) lastZ = s.ball.p[2];
  if (event === 'bounce') bounces++;
  if (event === 'net') { nets++; s = scorePoint(s, s.ball.lastHitBy === 0 ? 1 : 0); points++; }
  if (event === 'point') { s = scorePoint(s, pointWinner(s)); points++; }
  for (const p of [0, 1]) {
    const contact = canHit(s, p, paddle[p]);
    if (contact) { const r = hit(s, p, contact); if (r.event) hits++; s = r.state; }
  }
}

check('the ball crosses the net more than once', crossings > 1, 'crossings=' + crossings);
check('the ball bounces on the table', bounces > 0, 'bounces=' + bounces);
check('both players return the ball', hits >= 3, 'hits=' + hits);
check('a point is scored', points > 0, 'points=' + points);
check('a scored point shows in the score', s.score[0] + s.score[1] > 0, JSON.stringify(s.score));
check('the games line is a string the HUD can print', typeof scoreLine(s) === 'string', String(scoreLine(s)));

// a dead ball is never stepped into a live one
const dead = { ...s, ball: s.ball ? { ...s.ball, live: false } : null };
const r = stepBall(dead, DT);
check('a dead ball does not move', r.event === null && r.state === dead);

// the serve starts at the server's own end: player 0 is the near end, z negative
const t = newMatch({ rules: RULES, server: 0 });
const firstServeZ = serve(t).ball.p[2];
check('the serve starts at the server\'s end', firstServeZ < 0, String(firstServeZ));
const far = serve(newMatch({ rules: RULES, server: 1 })).ball.p[2];
check('the other server serves from the far end', far > 0, String(far));

console.log(`${pass} passed, ${fail} failed  (hits=${hits} bounces=${bounces} crossings=${crossings} points=${points})`);
process.exit(fail ? 1 : 0);
