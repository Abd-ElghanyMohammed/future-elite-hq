/*
 * api.js — the one client for the Future Elite HQ API.
 *
 * The base URL is read at runtime from config.json next to the app, so
 * repointing at a new backend is a config edit, not a rebuild. The token lives
 * in localStorage; every call attaches it; every failure comes back as one
 * ApiError shape so screens never parse errors themselves.
 */

const TOKEN_KEY = 'fe.token.v1';
let base = '';
let baseSource = '';

export function getBase() {
  return base;
}

// The API host moves (the free tier hands out a new address when it expires),
// so the app follows a live copy of config.json instead of staying pinned to the
// address baked into the deployed page. A tab that has been open across a
// rotation heals itself: when a call fails at the network layer, the config is
// fetched again and the call is retried once against the new address.
const LIVE_CONFIG_URL = 'https://raw.githubusercontent.com/Abd-ElghanyMohammed/agent-office/main/config.json';
const LOCAL_CONFIG_TIMEOUT_MS = 5000;
const BASE_PROBE_TIMEOUT_MS = 5000;
const LIVE_CONFIG_TIMEOUT_MS = 2500;
const LIVE_CONFIG_RETRY_MS = 900;
// no request may hang a button forever
const REQUEST_TIMEOUT_MS = 12000;

export class ApiError extends Error {
  constructor(message, { code = 'error', status = 0, body = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.body = body;
  }
}

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode: keep it in memory only */
  }
}

async function fetchJson(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const bust = `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const res = await fetch(bust, { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// one in-flight live-config fetch at a time, so a burst of failing calls does
// not stampede the CDN
let liveConfigInFlight = null;

async function fetchLiveConfig() {
  if (liveConfigInFlight) return liveConfigInFlight;
  liveConfigInFlight = (async () => {
    let cfg = await fetchJson(LIVE_CONFIG_URL, LIVE_CONFIG_TIMEOUT_MS);
    if (!cfg) {
      // one retry shortly after the first failure, before giving up on it
      await new Promise((r) => setTimeout(r, LIVE_CONFIG_RETRY_MS));
      cfg = await fetchJson(LIVE_CONFIG_URL, LIVE_CONFIG_TIMEOUT_MS);
    }
    liveConfigInFlight = null;
    return cfg;
  })();
  return liveConfigInFlight;
}

async function fetchLocalConfig() {
  const root = (import.meta.env && import.meta.env.BASE_URL) || '/';
  // deadline and a busting query: a config served from a cache, or a CDN that
  // never answers, must not hold the page on the loading screen
  return fetchJson(`${root}config.json`, LOCAL_CONFIG_TIMEOUT_MS);
}

// a host that has expired answers 404 to every path; one that is alive answers
// under 400 to a real API path (401 and 403 mean it is there and talking).
// /health carries no CORS headers, so ask /api/meta.
function hostAlive(status) {
  return (status >= 200 && status < 400) || status === 401 || status === 403;
}

async function baseAnswers(b) {
  if (!b) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BASE_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${b}/api/meta?t=${Date.now()}`, { cache: 'no-store', signal: ctrl.signal });
    return hostAlive(res.status);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// The host moves about once an hour and the keep-alive agent rewrites both
// copies of config.json when it does. A page that is already open heals by
// itself: re-read the config, take the first address that really answers, and
// carry on. Shared and rate-limited, so a burst of failing polls costs one
// config read instead of one per call.
const HEAL_COOLDOWN_MS = 6000;
let healInFlight = null;
let lastHealAt = 0;

export function healConfig() {
  if (healInFlight) return healInFlight;
  if (Date.now() - lastHealAt < HEAL_COOLDOWN_MS) return Promise.resolve(base);
  healInFlight = loadConfig({ force: true }).finally(() => {
    healInFlight = null;
    lastHealAt = Date.now();
  });
  return healInFlight;
}

/**
 * Resolve the API base.
 * @param {{ force?: boolean }} opts force re-reads every source (rotation).
 */
let configLoaded = false;
let configP = null;

// One config read per page, not one per call. With an empty apiBase the base
// stays falsy, so every send used to re-read config.json: a cold sign-in fired
// a dozen of them before the first useful request went out.
export async function loadConfig(opts = {}) {
  if (!opts.force && (configLoaded || base)) return base;
  if (!configP) {
    configP = loadConfigOnce(opts).finally(() => {
      configLoaded = true;
      configP = null;
    });
  }
  return configP;
}

async function loadConfigOnce({ force = false } = {}) {
  if (base && !force) return base;

  const local = await fetchLocalConfig();
  const localBase = local && typeof local.apiBase === 'string' ? local.apiBase.trim() : '';

  // A deployment served by the API host itself carries an empty apiBase and is
  // same-origin: do not chase the live copy from there.
  if (local && typeof local.apiBase === 'string' && localBase === '') {
    base = '';
    baseSource = 'same-origin';
    return base;
  }
  if (!local) {
    // no config.json at all: the demo build, no backend
    base = '';
    baseSource = 'none';
    return base;
  }

  const live = await fetchLiveConfig();
  const liveBase = live && typeof live.apiBase === 'string' ? live.apiBase.trim() : '';

  // the host is replaced about once an hour, and the two copies of config.json
  // can disagree for a while: pick one that actually answers rather than the
  // one that is listed first, so a stale copy never leaves the page loading
  const candidates = [];
  if (liveBase) candidates.push(['live', liveBase]);
  if (localBase && localBase !== liveBase) candidates.push(['local', localBase]);
  for (const [src, b] of candidates) {
    if (await baseAnswers(b)) {
      base = b;
      baseSource = src;
      setOnline(true);
      return base;
    }
  }
  if (candidates.length) {
    // none answers: keep the first address so the page can say the host is down
    // and retry on its own, instead of sitting on a loading screen
    base = candidates[0][1];
    baseSource = candidates[0][0];
    setOnline(false);
  }
  return base;
}

export function configSource() {
  return baseSource;
}

/* ---- connection state -------------------------------------------------- */
// The backend host is replaced about once an hour. When it goes, the page has
// to say so and keep trying on its own, rather than sit on a dead request or
// look like the member's own mistake.
const connListeners = new Set();
let online = true;
// when the host last answered: a request that started before that and failed
// afterwards says nothing about the host now, so it must not re-flag it
let onlineSince = 0;

function setOnline(next) {
  if (online === next) return;
  online = next;
  if (next) onlineSince = Date.now();
  connListeners.forEach((fn) => {
    try {
      fn(next);
    } catch {
      /* a listener must never break a request */
    }
  });
}

export function onConnectionChange(fn) {
  connListeners.add(fn);
  return () => connListeners.delete(fn);
}

export function isOnline() {
  return online;
}

/** Ask the host directly. Any answer below 500 means it is alive and serving;
 *  a host that expired answers 404 to every path, and /health does not carry
 *  the CORS headers the page needs, so the probe uses a real API path. */
export async function probeConnection() {
  if (!base) await loadConfig({ force: true });
  if (!base) {
    // demo build or same-origin deployment: there is no host to probe
    setOnline(true);
    return true;
  }
  const ping = async () => {
    try {
      const token = getToken();
      const res = await withDeadline(
        (signal) => fetch(`${base}/api/meta`, {
          cache: 'no-store',
          signal,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
        6000,
      );
      return hostAlive(res.status);
    } catch {
      return false;
    }
  };
  let ok = await ping();
  if (!ok) {
    // the address itself may have moved: re-read the config before calling the
    // host dead, and probe whatever it now says
    const before = base;
    await healConfig();
    ok = base !== before ? await ping() : false;
    if (!ok) ok = await ping();
  }
  setOnline(ok);
  return ok;
}

function withDeadline(promiseFactory, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return promiseFactory(ctrl.signal).finally(() => clearTimeout(timer));
}

async function send(path, { method = 'GET', body = null, auth = true, formData = null, retried = false } = {}) {
  if (!base) await loadConfig();
  if (base === '' && baseSource !== 'same-origin') await loadConfig();
  const url = `${base}${path}`;

  const headers = {};
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let payload;
  if (formData) payload = formData;
  else if (body !== null) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  const startedAt = Date.now();
  try {
    res = await withDeadline(
      (signal) => fetch(url, { method, headers, body: payload, signal }),
      REQUEST_TIMEOUT_MS,
    );
  } catch (e) {
    // A host rotation looks exactly like a dead network here. Re-read the
    // config, and retry the same call against whatever answers now: the member
    // should not have to refresh, and the banner should only appear when the
    // second attempt fails too.
    if (!retried) {
      await healConfig();
      if (base) return send(path, { method, body, auth, formData, retried: true });
    }
    if (e && e.name === 'AbortError') {
      if (startedAt >= onlineSince) setOnline(false);
      throw new ApiError('The server is not answering. Try again in a moment.', { code: 'timeout' });
    }
    if (startedAt >= onlineSince) setOnline(false);
    throw new ApiError('Cannot reach the server. Check your connection.', { code: 'network' });
  }

  // a gateway error is how a moved host answers, so treat it the same way
  if ((res.status === 502 || res.status === 503 || res.status === 504) && !retried) {
    await healConfig();
    if (base) return send(path, { method, body, auth, formData, retried: true });
  }

  // an expired host answers 404 to every path, so a read that comes back 404
  // is worth one config re-read before it is reported as a real 404
  if (res.status === 404 && method === 'GET' && !retried) {
    const before = base;
    await healConfig();
    if (base && base !== before) return send(path, { method, body, auth, formData, retried: true });
  }

  if (res.status === 204) return null;
  // anything but a gateway error means the host is answering again
  if (res.status !== 502 && res.status !== 503 && res.status !== 504) setOnline(true);
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const detail = data && (data.detail || data.message);
    const message =
      typeof detail === 'string'
        ? detail
        : res.status === 401
          ? 'Your session expired. Sign in again.'
          : res.status === 403
            ? 'You are not allowed to do that.'
            : res.status === 404
              ? 'That is gone already.'
              : `The server answered ${res.status}.`;
    throw new ApiError(message, { code: 'http', status: res.status, body: data });
  }
  return data;
}

// Two parts of the page often want the same read at the same moment. Sharing
// one request instead of sending two is what stops the duplicate meta and
// board summary on every sign-in.
const ttl = new Map();
function once(key, ms, fn) {
  const hit = ttl.get(key);
  if (hit && (hit.p || Date.now() - hit.t < ms)) return hit.p || Promise.resolve(hit.v);
  const entry = { t: 0, v: undefined, p: null };
  entry.p = fn()
    .then((v) => {
      entry.t = Date.now();
      entry.v = v;
      entry.p = null;
      return v;
    })
    .catch((e) => {
      ttl.delete(key);
      throw e;
    });
  ttl.set(key, entry);
  return entry.p;
}

// a write makes the reads it affects stale, so drop them here rather than
// waiting for the window to run out
function dropCache(prefix) {
  for (const k of [...ttl.keys()]) if (k.startsWith(prefix)) ttl.delete(k);
}

export const request = send;

export const api = {
  meta: () => once('meta', 30000, () => send('/api/meta', { auth: false })),
  login: (username, password) => send('/api/auth/login', { method: 'POST', body: { username, password }, auth: false }),
  me: () => send('/api/me'),
  members: () => send('/api/members'),
  adminMembers: () => send('/api/admin/members'),
  createMember: (payload) => send('/api/admin/members', { method: 'POST', body: payload }),
  deleteMember: (id) => send(`/api/admin/members/${id}`, { method: 'DELETE' }),
  resetPassword: (id) => send(`/api/admin/members/${id}/reset-password`, { method: 'POST' }),
  posts: () => send('/api/posts'),
  // The API's canonical names are IMPORTANT / ATTENTION / NORMAL, so the tone
  // goes out as that and not as our internal key. A refusal is shown to him as
  // it is: nothing is retried behind his back, because a retry could post his
  // note twice or quietly lose the colour he chose.
  addPost: (text, color) =>
    send('/api/posts', { method: 'POST', body: { text, ...(color ? { color } : {}) } }),
  deletePost: (id) => send(`/api/posts/${id}`, { method: 'DELETE' }),
  react: (postId, emoji, mine) =>
    send(`/api/posts/${postId}/reactions/${encodeURIComponent(emoji)}`, { method: mine ? 'DELETE' : 'PUT' }),
  // shared while in flight only: marking the board read must show at once
  boardSummary: () => once('board', 4000, () => send('/api/board/summary')),
  markSeen: (postId) => {
    dropCache('board');
    return send('/api/board/seen', { method: 'POST', body: postId ? { post_id: postId } : {} });
  },
  rooms: () => once('rooms', 3000, () => send('/api/rooms')),
  messages: (roomId) => once(`msg:${roomId}`, 1200, () => send(`/api/rooms/${roomId}/messages`)),
  // where people are standing. One row per member, replaced on every move.
  positions: (roomId) => send(`/api/rooms/${roomId}/positions`),
  putPosition: (roomId, p) => send(`/api/rooms/${roomId}/position`, { method: 'POST', body: p }),
  clearPosition: (roomId) => send(`/api/rooms/${roomId}/position`, { method: 'DELETE' }),
  sendMessage: (roomId, body) => {
    dropCache(`msg:${roomId}`);
    dropCache('rooms');
    return send(`/api/rooms/${roomId}/messages`, { method: 'POST', body: { body } });
  },
  meetings: () => send('/api/meetings'),
  startMeeting: (payload) => send('/api/meetings/start', { method: 'POST', body: payload || {} }),
  endMeeting: (meetingId) => send('/api/meetings/end', { method: 'POST', body: { meeting_id: meetingId } }),
  meetingUsage: () => send('/api/meetings/usage'),
  updateMe: (payload) => send('/api/me', { method: 'PATCH', body: payload }),
  updateProfile: (payload) => send('/api/me/profile', { method: 'PATCH', body: payload }),
  changePassword: (currentPassword, newPassword) =>
    send('/api/me/password', { method: 'PATCH', body: { current_password: currentPassword, new_password: newPassword } }),
};
