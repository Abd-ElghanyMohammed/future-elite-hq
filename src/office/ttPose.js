/*
 * ttPose.js — what the figure is doing at the table, as numbers.
 *
 * The match draws the player, and what the player looks like is the part he
 * judges: a stance over the table, the arm travelling with the paddle on a hit,
 * a reaction when a point lands. Those are three values that rise and fall on
 * their own clocks, so they live here as plain functions with no three.js and no
 * React in them. The component reads them; the tests step them.
 *
 *   swing    0..1 per player, 1 the moment the paddle meets the ball
 *   reaction -1..1, positive when you won the point, negative when you lost it
 *   stance   0..1, how far into the table stance the player is
 */

export const SWING_DECAY = 3.4;   // a swing is over in about 0.3 s
export const REACTION_DECAY = 1.6; // a reaction fades in about two seconds
export const REACTION_SIZE = 0.9;

export function newPose() {
  return { swing: [0, 0], reaction: 0, stance: 0 };
}

/* The paddle meets the ball: the arm starts travelling now. */
export function onHit(pose, player) {
  const swing = [pose.swing[0], pose.swing[1]];
  swing[player === 1 ? 1 : 0] = 1;
  return { ...pose, swing };
}

/* A point landed. `who` is 0 for this player, 1 for the other side. */
export function onPoint(pose, who) {
  return { ...pose, reaction: who === 0 ? REACTION_SIZE : -REACTION_SIZE };
}

/* One frame. dt is seconds, and is clamped the way the match clamps it, so a
 * machine that stalls cannot make the animation jump. */
export function stepPose(pose, dt) {
  const d = Math.min(0.05, Math.max(0, dt || 0));
  const swing = [
    Math.max(0, pose.swing[0] - d * SWING_DECAY),
    Math.max(0, pose.swing[1] - d * SWING_DECAY),
  ];
  const reaction = pose.reaction * Math.max(0, 1 - d * REACTION_DECAY);
  return { ...pose, swing, reaction: Math.abs(reaction) < 0.01 ? 0 : reaction };
}

/* The stance eases in when he is at the table and out when he is not. */
export function stepStance(stance, atTable, dt) {
  const d = Math.min(0.05, Math.max(0, dt || 0));
  const want = atTable ? 1 : 0;
  const next = stance + (want - stance) * Math.min(1, d * 6);
  return Math.abs(next - want) < 0.01 ? want : next;
}

/* Is the arm travelling right now, and how far through the swing. */
export function swinging(pose) {
  return pose.swing[0] > 0 || pose.swing[1] > 0;
}

/* The angle the arm is drawn at: the sine arc the paddle follows. */
export function swingAngle(amount) {
  const a = Math.max(0, Math.min(1, amount || 0));
  return Math.sin(a * Math.PI) * 0.9;
}
