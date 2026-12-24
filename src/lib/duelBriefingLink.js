/*
 * duelBriefingLink.js — the two things the briefing and the table have to say to
 * each other.
 *
 * The briefing is the greeter's; the table, the invite and the two-player gate
 * are the match's. They are drawn by different pieces and neither owns the
 * other, so they talk through one small channel rather than by reaching into
 * each other's state:
 *
 *   the player's answer at the door   'skip'  - straight to the table
 *                                     'leave' - the fork said امشي
 *   the other player walked out       a name, so the one still here is told why
 *                                     they are being sent back
 *
 * The match side only has to listen: when it hears a 'skip' it seats the player,
 * and when it hears a 'leave' it tells the server the pair is broken and sends
 * both of them back. When the server says the other seat left, it calls
 * announcePeerLeft so this side can say so out loud.
 */
const CHOICE = 'fe:duel-briefing';
const PEER = 'fe:duel-briefing-peer';

function fire(name, detail) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
    /* an environment without CustomEvent is an environment without a room */
  }
}

function listen(name, fn) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {};
  const handler = (e) => fn(e && e.detail ? e.detail : null);
  window.addEventListener(name, handler);
  return () => window.removeEventListener(name, handler);
}

/* What the player chose at the door. */
export function announceChoice(choice) {
  fire(CHOICE, { choice });
}

export function onChoice(fn) {
  return listen(CHOICE, fn);
}

/* The other player is gone: say who, so the one still standing is told. */
export function announcePeerLeft(name = '') {
  fire(PEER, { name });
}

export function onPeerLeft(fn) {
  return listen(PEER, fn);
}
