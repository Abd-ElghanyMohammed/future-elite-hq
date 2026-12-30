/*
 * loginAttempts.js — how many times this visit has got the password wrong.
 *
 * It is a page-visit counter and nothing more: leaving the screen or reloading
 * starts again at zero, and nothing is written to the browser's storage. He
 * asked for that on 30 Dec 2026, after a counter that lived for a day made a
 * late clip play on his first try.
 *
 * The ladder itself belongs to the server and is untouched: four failures
 * within fifteen minutes and it answers 429 with a cooldown, ten and it locks
 * the account. This file only says which clip the third try gets.
 */

let tries = 0;

/** Wrong attempts made on this page, this visit. */
export function liveTries() {
  return tries;
}

/** A good password starts the visit over. */
export function clearAttempts() {
  tries = 0;
}

/* The old client-side lock went with the storage it read. The server owns the
 * ladder now; this stays so a caller that asks is told the truth. */
export function localLock() {
  return { locked: false, left: 0 };
}

/** Count one wrong attempt and return the new total for this visit. */
export function recordFailedAttempt() {
  tries += 1;
  return tries;
}

/**
 * What the sign-in screen should do after a failed login.
 *
 * `kind` is 'wrong', 'throttled' or 'locked'. `wait` is the number of seconds
 * the server asked us to wait (retry_after_seconds). A wrong password is the
 * only case that touches the count.
 */
export function moodFromLoginError(error) {
  const body = (error && error.body) || {};
  const code = body.code || (error && error.code) || '';
  const wait = Number(body.retry_after_seconds) || 0;
  const kind = code === 'account_locked' ? 'locked' : code === 'too_many_attempts' ? 'throttled' : 'wrong';

  if (kind === 'wrong') {
    return { kind, n: recordFailedAttempt(), wait, at: Date.now() };
  }
  return { kind, n: 0, wait, at: Date.now() };
}
