/*
 * loginClips.js — the voice clips the sign-in screen plays, and when.
 *
 * He re-ordered these himself on 30 Dec 2026 by listening to the recordings,
 * not by their file names: the third wrong attempt plays the file called
 * welcome.ogg, and the file called wrong-b.ogg plays on a good sign-in. The old
 * first clip (wrong-a.ogg) is gone from the tree, not moved.
 *
 * Nothing here remembers anything. The attempt number comes from
 * lib/loginAttempts.js, which counts only what happens in this page.
 */
import wrongB from '../assets/login/wrong-b.ogg';
import wrongC from '../assets/login/wrong-c.ogg';
import wrongD from '../assets/login/wrong-d.ogg';
import welcomeClip from '../assets/login/welcome.ogg';

/* One clip per wrong attempt, in the order he chose: first, second, third. The
 * fourth wrong attempt has no clip of its own — the server answers 429 there and
 * the form closes. */
const WRONG_CLIPS = [wrongC, wrongD, welcomeClip];

/* The clip for a good sign-in. */
export const SUCCESS_CLIP = wrongB;

export function clipForAttempt(n) {
  return WRONG_CLIPS[n - 1] || null;
}

/* The mute preference outlives a reload, under the key the shipped screen used
 * so a member who muted it before stays muted now. */
export const MUTE_KEY = 'fe.login.muted.v1';

export function isMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

let player = null;

/** Play one clip. Muted is silent, and a refused play is never an error. */
export function playClip(src, muted = isMuted()) {
  if (!src || muted) return;
  try {
    if (!player) player = new Audio();
    player.pause();
    player.currentTime = 0;
    player.src = src;
    player.play().catch(() => {});
  } catch {
    /* no audio is a soft failure */
  }
}
