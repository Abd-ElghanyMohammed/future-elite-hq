/*
 * tt-pose.test.mjs — the player's animation, stepped at a fixed rate.
 *
 * The look of the figure is the part he judges, and this box renders at about
 * 0.7 fps, so it cannot be photographed at speed. What can be checked is that
 * the pose changes at the right moments: the arm travels when the paddle meets
 * the ball and settles back, the reaction turns the right way for a point won
 * or lost and fades, and the stance eases in at the table and out again.
 */
import { newPose, onHit, onPoint, stepPose, stepStance, swinging, swingAngle, SWING_DECAY, REACTION_SIZE } from '../src/office/ttPose.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); }
};

const DT = 1 / 60;
const near = (a, b, eps = 0.02) => Math.abs(a - b) <= eps;

// a fresh pose is still
let p = newPose();
check('a new pose is not swinging', !swinging(p) && p.reaction === 0);

// the swing starts on a hit, on the right arm, and does not touch the other
p = onHit(p, 0);
check('a hit starts the swing at 1', p.swing[0] === 1, JSON.stringify(p.swing));
check('a hit on player 0 leaves player 1 still', p.swing[1] === 0);
check('swinging() agrees', swinging(p));
p = onHit(newPose(), 1);
check('a hit on player 1 swings player 1', p.swing[1] === 1 && p.swing[0] === 0);

// it decays at the rate the component uses: gone in about a third of a second
let q = onHit(newPose(), 0);
let t = 0;
let atQuarter = null;
while (t < 1) {
  q = stepPose(q, DT);
  t += DT;
  if (atQuarter === null && t >= 0.25) atQuarter = q.swing[0];
}
check('the swing is over within a third of a second', q.swing[0] === 0, 'after 1s: ' + q.swing[0]);
check('the swing is still travelling a quarter of a second in', atQuarter > 0, String(atQuarter));
const oneStep = stepPose(onHit(newPose(), 0), 0.05).swing[0];
check('one 50 ms step removes 0.17 of the swing', near(oneStep, 1 - 0.05 * SWING_DECAY, 0.001), String(oneStep));

// a stall cannot make it jump: dt is clamped the way the match clamps it
const stalled = stepPose(onHit(newPose(), 0), 5).swing[0];
const clamped = stepPose(onHit(newPose(), 0), 0.05).swing[0];
check('a long frame is clamped to 50 ms', stalled === clamped, `${stalled} vs ${clamped}`);

// the reaction points the right way and fades
const won = onPoint(newPose(), 0);
const lost = onPoint(newPose(), 1);
check('winning a point reacts positive', won.reaction === REACTION_SIZE, String(won.reaction));
check('losing a point reacts negative', lost.reaction === -REACTION_SIZE, String(lost.reaction));
let r = won;
for (let i = 0; i < 60; i++) r = stepPose(r, DT);
check('a reaction is still visible after one second', r.reaction > 0.05, String(r.reaction));
for (let i = 0; i < 180; i++) r = stepPose(r, DT);
check('a reaction is gone after four seconds', r.reaction === 0, String(r.reaction));

// the arm's arc: no angle at the start or end of the swing, most at the middle
check('the arm starts at rest', swingAngle(0) === 0);
check('the arm is furthest through at the middle', near(swingAngle(0.5), 0.9, 0.001), String(swingAngle(0.5)));
check('the arm is back at rest at the end', near(swingAngle(1), 0, 1e-9), String(swingAngle(1)));

// the stance: in at the table, out away from it
let stance = 0;
for (let i = 0; i < 120; i++) stance = stepStance(stance, true, DT);
check('the stance settles in at the table', stance === 1, String(stance));
for (let i = 0; i < 120; i++) stance = stepStance(stance, false, DT);
check('the stance lets go when he walks away', stance === 0, String(stance));

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
