/*
 * tasks.js — the tasks room API, exactly the four calls the backend publishes.
 *
 *   GET  /api/tasks                 every task the team can still act on
 *   POST /api/tasks                 {title, description?, due_at?, assigned_to?}
 *   POST /api/tasks/{id}/claim      the caller becomes the holder (409 if taken)
 *   POST /api/tasks/{id}/submit     holder or leader only (403 / 409)
 *
 * The base comes from api.js, so the runtime config.json still decides where
 * the app talks. Nothing here invents fields: a row is read as it comes back.
 */
import { getBase, getToken, healConfig } from './api.js';

const TIMEOUT_MS = 12000;

async function call(path, { method = 'GET', body = null, retry = true } = {}) {
  const base = await getBase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const headers = { accept: 'application/json' };
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== null) headers['content-type'] = 'application/json';
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body === null ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      // the backend sends a plain detail string on 403/409; show that, not a code
      const detail = data && (data.detail || data.message || data.error);
      const err = new Error(typeof detail === 'string' && detail ? detail : `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    // the host rotates; one heal-and-retry, then the error stands
    if (retry && err && err.name === 'TypeError') {
      await healConfig();
      return call(path, { method, body, retry: false });
    }
    if (err && err.name === 'AbortError') throw new Error('The server did not answer in time');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function listTasks() {
  return call('/api/tasks');
}

export function createTask({ title, description, due_at, assigned_to }) {
  const body = { title: String(title || '').trim() };
  if (description) body.description = description;
  if (due_at) body.due_at = due_at;
  if (assigned_to) body.assigned_to = assigned_to;
  return call('/api/tasks', { method: 'POST', body });
}

export function claimTask(id) {
  return call(`/api/tasks/${encodeURIComponent(id)}/claim`, { method: 'POST' });
}

export function submitTask(id) {
  return call(`/api/tasks/${encodeURIComponent(id)}/submit`, { method: 'POST' });
}

export const TASK_STATUS = { open: 'Open', claimed: 'Claimed', submitted: 'Waiting', done: 'Done' };
