/*
 * session.js — where this tab keeps its session, and nowhere else.
 *
 * The token used to live in localStorage under one key for the whole origin,
 * and so did a copy of the roster. Two consequences, both real: any script on
 * the page could read a bearer token, and two accounts in one browser shared
 * that single key, so the last write won and a reload could come back as
 * somebody else. A member signing in as themselves on a shared laptop got the
 * previous person's session.
 *
 * A token belongs to the tab that signed in, so it lives in sessionStorage,
 * which the browser drops when the tab closes, and in memory when even that is
 * unavailable. The roster snapshot follows the same rule. Nothing here is
 * readable after the tab is gone, and signing out clears both plus whatever a
 * previous version of the app left behind in localStorage.
 *
 * The stronger fix is an httpOnly cookie set by the API, which no script can
 * read at all; that needs a server change, so this is the client half of it.
 */

const TOKEN_KEY = 'fe.token.v1';
const CACHE_KEY = 'fe.cache.v2';
const LEGACY_KEYS = ['fe.token.v1', 'fe.cache.v1', 'fe.cache.v2'];
/* The demo build wrote a bearer token per person under proof.<name> - the
 * leader's and Karim's were still sitting in browsers weeks later. Two account
 * tokens in one profile is this file's whole complaint in another drawer, and
 * nothing in the app reads or writes them, so they go too. */
const LEGACY_PREFIXES = ['proof.', 'hq:'];

let memToken = '';
let memCache = null;

function tab() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/* A browser that has run an older build still carries a token and a roster in
 * localStorage. Wipe them on boot: nothing reads them any more, and leaving a
 * bearer token behind is the thing this file exists to stop. The demo build's
 * own keys go too (hq:my-spot and the like): they are what made a signed-out
 * browser look like a returning member. */
export function purgeLegacy() {
  try {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    const stale = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && LEGACY_PREFIXES.some((prefix) => key.startsWith(prefix))) stale.push(key);
    }
    stale.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* no storage at all: nothing to purge */
  }
}

export function getToken() {
  const s = tab();
  try {
    const v = s && s.getItem(TOKEN_KEY);
    if (v) return v;
  } catch {
    /* fall through to memory */
  }
  return memToken;
}

export function setToken(token) {
  memToken = token || '';
  const s = tab();
  try {
    if (token) s.setItem(TOKEN_KEY, token);
    else s.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: memory is the session */
  }
}

export function getCache() {
  const s = tab();
  try {
    const raw = s && s.getItem(CACHE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* a corrupt snapshot is the same as none */
  }
  return memCache;
}

export function setCache(value) {
  memCache = value || null;
  const s = tab();
  try {
    if (value) s.setItem(CACHE_KEY, JSON.stringify(value));
    else s.removeItem(CACHE_KEY);
  } catch {
    /* memory is enough */
  }
}

/* Signing out: the token, the snapshot, and anything an older build left. */
export function clearSession() {
  setToken('');
  setCache(null);
  purgeLegacy();
}
