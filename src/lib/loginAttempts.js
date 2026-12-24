/*
 * loginAttempts.js — how many times this browser has got the password wrong.
 *
 * Recovered on 14 Dec 2026 from the build that is live at
 * https://abd-elghanyMohammed.github.io/agent-office/ , by reading the shipped
 * bundle directly. Until now this lived only inside that bundle, patched in by
 * hand on the night of 9-10 December, so a rebuild from this repo would have
 * reset the count on every refresh and handed an attacker unlimited tries.
 * The storage keys, the decay bucket, the forget window and the level minutes
 * below are exactly what the live app uses.
 */

export const TRIES_KEY = 'fe.login.tries.v1';
export const LAST_FAIL_KEY = 'fe.login.lastfail.v1';
export const UNTIL_KEY = 'fe.login.until.v1';
export const LEVEL_KEY = 'fe.login.level.v1';

/* A wrong attempt ages out one count every half hour, and the whole history is
 * forgotten after a day, so a member who fat-fingers a password twice tonight
 * is not still carrying it next week. */
const DECAY_MS = 30 * 60 * 1000;
const FORGET_MS = 24 * 60 * 60 * 1000;

/* Minutes the older client-side lock waited at each level. The server owns the
 * ladder now; these stay so a lock written by an older build is still read. */
const LEVEL_MINUTES = [15, 30, 60];

function read(key) {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* a browser with storage blocked still signs in, it just cannot remember */
  }
}

export function levelMinutes(level) {
  const i = Math.min(Math.max(1, level || 1), LEVEL_MINUTES.length) - 1;
  return LEVEL_MINUTES[i];
}

/** Wrong attempts that still count right now, after decay. */
export function liveTries(now = Date.now()) {
  const tries = read(TRIES_KEY);
  if (!tries) return 0;
  const lastFail = read(LAST_FAIL_KEY);
  if (!lastFail) return 0;
  const age = Math.max(0, now - lastFail);
  if (age >= FORGET_MS) return 0;
  return Math.max(0, tries - Math.floor(age / DECAY_MS));
}

/** A good password wipes the history. */
export function clearAttempts() {
  write(TRIES_KEY, 0);
  write(LAST_FAIL_KEY, 0);
}

/* The client-side lock. It is read but never armed by this build: the server
 * answers 429 and the screen counts that down instead. */
export function localLock(now = Date.now()) {
  const until = read(UNTIL_KEY);
  const level = read(LEVEL_KEY);
  return { until, level, locked: false, left: Math.max(0, until - now), minutes: levelMinutes(level) };
}

/** Count one wrong attempt and return the new total. */
export function recordFailedAttempt(now = Date.now()) {
  const tries = liveTries(now) + 1;
  write(TRIES_KEY, tries);
  write(LAST_FAIL_KEY, now);
  return { ...localLock(now), tries, attempt: tries };
}

/** mm:ss, for the lock card. */
export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * What the sign-in screen should show after a failed login.
 *
 * `kind` is 'wrong', 'throttled' or 'locked'. `wait` is the number of seconds
 * the server asked us to wait (retry_after_seconds), which the screen counts
 * down. A wrong password is the only case that touches the stored count.
 */
export function moodFromLoginError(error, currentAttempts = 0, now = Date.now()) {
  const body = (error && error.body) || {};
  const code = body.code || (error && error.code) || '';
  const wait = Number(body.retry_after_seconds) || 0;
  const kind = code === 'account_locked' ? 'locked' : code === 'too_many_attempts' ? 'throttled' : 'wrong';

  if (kind === 'wrong') {
    const next = recordFailedAttempt(now);
    return { kind, n: next.attempt, wait, at: now, lock: next };
  }
  return { kind, n: currentAttempts + 1, wait, at: now };
}
