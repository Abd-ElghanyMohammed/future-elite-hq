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

/* A task is always for someone: the API requires an assignee, so the leader
 * assigns it when it is created. There is no claim step in this product. */
export function createTask({ title, description, due_at, assignee_id, assigned_to }) {
  const body = { title: String(title || '').trim() };
  if (description) body.description = description;
  if (due_at) body.due_at = due_at;
  const who = assignee_id || assigned_to;
  if (!who) throw new Error('Choose who the task is for');
  body.assignee_id = who;
  return call('/api/admin/tasks', { method: 'POST', body });
}

/* Submitting is multipart: a note, a file, or both. */
export async function submitTask(id, { text = '', file = null } = {}) {
  const base = await getBase();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const form = new FormData();
  if (text) form.append('text', text);
  if (file) form.append('file', file);
  const headers = { accept: 'application/json' };
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`${base}/api/tasks/${encodeURIComponent(id)}/submissions`, {
      method: 'POST',
      headers,
      body: form,
      signal: ctrl.signal,
    });
    const raw = await res.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const detail = data && (data.detail || data.message || data.error);
      const err = new Error(typeof detail === 'string' && detail ? detail : `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('The server did not answer in time');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* The statuses the API uses. */
export const TASK_STATUS = { assigned: 'Assigned', submitted: 'Waiting', missed: 'Missed', done: 'Done' };

const SOON_MS = 24 * 3600 * 1000;

/* How a due date should read. Overdue is the API's own answer where it has one
 * (is_overdue, or the server's own missed), so the screen and the server cannot
 * disagree about whether something is late. */
export function dueState(task, now = Date.now()) {
  if (!task) return 'none';
  // the server's own answers first: it calls a task missed when the deadline
  // went by, and is_overdue while it is still assigned and late
  if (task.status === 'missed' || task.is_overdue) return 'overdue';
  // work already handed in or closed is not late, whatever the date says
  if (task.status === 'submitted' || task.status === 'done') return 'none';
  const at = task.due_at ? new Date(task.due_at).getTime() : NaN;
  if (!Number.isFinite(at)) return 'none';
  if (at - now <= 0) return 'overdue';
  if (at - now <= SOON_MS) return 'soon';
  return 'due';
}
