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
  try {
    const res = await fetch(`${root}config.json`, { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch {
    /* offline or missing: fall through */
  }
  return null;
}

/**
 * Resolve the API base.
 * @param {{ force?: boolean }} opts force re-reads every source (rotation).
 */
export async function loadConfig({ force = false } = {}) {
  if (base && !force) return base;

  const local = await fetchLocalConfig();
  const localBase = local && typeof local.apiBase === 'string' ? local.apiBase.trim() : '';

  // A deployment served by the API host itself carries an empty apiBase and is
  // same-origin: do not chase the live copy from there.
  if (localBase === '') {
    base = '';
    baseSource = 'same-origin';
    return base;
  }

  const live = await fetchLiveConfig();
  const liveBase = live && typeof live.apiBase === 'string' ? live.apiBase.trim() : '';
  if (liveBase) {
    base = liveBase;
    baseSource = 'live';
  } else if (localBase) {
    base = localBase;
    baseSource = 'local';
  }
  return base;
}

export function configSource() {
  return baseSource;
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
  try {
    res = await withDeadline(
      (signal) => fetch(url, { method, headers, body: payload, signal }),
      REQUEST_TIMEOUT_MS,
    );
  } catch (e) {
    // A host rotation looks exactly like a dead network here. Re-read the
    // config once, and if the address moved, retry the same call against it.
    if (!retried) {
      const before = base;
      await loadConfig({ force: true });
      if (base && base !== before) {
        return send(path, { method, body, auth, formData, retried: true });
      }
    }
    if (e && e.name === 'AbortError') {
      throw new ApiError('The server is not answering. Try again in a moment.', { code: 'timeout' });
    }
    throw new ApiError('Cannot reach the server. Check your connection.', { code: 'network' });
  }

  // a gateway error is how a moved host answers, so treat it the same way
  if ((res.status === 502 || res.status === 503 || res.status === 504) && !retried) {
    const before = base;
    await loadConfig({ force: true });
    if (base && base !== before) {
      return send(path, { method, body, auth, formData, retried: true });
    }
  }

  if (res.status === 204) return null;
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

export const request = send;

export const api = {
  meta: () => send('/api/meta', { auth: false }),
  login: (username, password) => send('/api/auth/login', { method: 'POST', body: { username, password }, auth: false }),
  me: () => send('/api/me'),
  members: () => send('/api/members'),
  adminMembers: () => send('/api/admin/members'),
  createMember: (payload) => send('/api/admin/members', { method: 'POST', body: payload }),
  deleteMember: (id) => send(`/api/admin/members/${id}`, { method: 'DELETE' }),
  resetPassword: (id) => send(`/api/admin/members/${id}/reset-password`, { method: 'POST' }),
  posts: () => send('/api/posts'),
  addPost: (text) => send('/api/posts', { method: 'POST', body: { text } }),
  deletePost: (id) => send(`/api/posts/${id}`, { method: 'DELETE' }),
  react: (postId, emoji, mine) =>
    send(`/api/posts/${postId}/reactions/${encodeURIComponent(emoji)}`, { method: mine ? 'DELETE' : 'PUT' }),
  boardSummary: () => send('/api/board/summary'),
  markSeen: (postId) => send('/api/board/seen', { method: 'POST', body: postId ? { post_id: postId } : {} }),
  rooms: () => send('/api/rooms'),
  messages: (roomId) => send(`/api/rooms/${roomId}/messages`),
  sendMessage: (roomId, body) => send(`/api/rooms/${roomId}/messages`, { method: 'POST', body: { body } }),
  meetings: () => send('/api/meetings'),
  updateProfile: (payload) => send('/api/me/profile', { method: 'PATCH', body: payload }),
  changePassword: (currentPassword, newPassword) =>
    send('/api/me/password', { method: 'PATCH', body: { current_password: currentPassword, new_password: newPassword } }),
};
