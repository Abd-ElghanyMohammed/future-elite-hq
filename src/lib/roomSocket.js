/*
 * roomSocket.js — the live room link.
 *
 * The poll told everyone where people were every 1.5s, which is slow and made
 * movement look stepped. This is the socket version: one connection per room,
 * a full snapshot on connect, small deltas after that, and a "gone" message
 * when someone leaves. It is deliberately disposable: if the socket cannot
 * open or keeps closing, the caller keeps using the poll path, so a proxy that
 * refuses sockets costs nothing but the old latency.
 */

import { getBase, getToken } from './api.js';

const SEND_GAP_MS = 100;      // the server's limit: at most ten a second
const SEND_EPS = 0.01;        // ignore a position that has not really moved
// The first attempts are quick: a phone that opens the app should be on the
// socket in about a second, not after a long ladder. It stretches only when
// the socket really will not open.
const BACKOFF_MS = [400, 900, 1800, 3600, 8000, 15000];
// The proxy in front of the room holds server frames until the client sends
// something, so a socket that opens and stays quiet receives nothing - not even
// the snapshot. A small ping on open and every two seconds keeps the pipe
// flowing for a member who is standing perfectly still.
const PING_MS = 2000;

export function openRoomSocket({ roomId, onSnapshot, onDelta, onGone, onOpen, onClose, onFail, onMessage }) {
  let ws = null;
  let closedByUs = false;
  let tries = 0;
  let retry = null;
  let lastSentAt = 0;
  let lastSent = null;
  let pingTimer = null;
  let pingsSent = 0;
  let lastCode = 0;
  let lastReason = '';

  const url = () => {
    let base = getBase();
    if (!base && typeof location !== 'undefined') base = location.origin;
    const wsBase = base.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${wsBase}/ws/rooms/${encodeURIComponent(roomId)}?token=${encodeURIComponent(getToken())}`;
  };

  const plan = () => {
    if (closedByUs) return;
    const wait = BACKOFF_MS[Math.min(tries, BACKOFF_MS.length - 1)];
    tries += 1;
    retry = setTimeout(connect, wait);
  };

  const handle = (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'snapshot' && Array.isArray(msg.members)) {
      onSnapshot && onSnapshot(msg.members, msg.stale_after_seconds);
      return;
    }
    if (msg.type === 'delta' && Array.isArray(msg.members)) {
      onDelta && onDelta(msg.members);
      return;
    }
    if (msg.type === 'gone' && Array.isArray(msg.member_ids)) {
      onGone && onGone(msg.member_ids);
      return;
    }
    // anything else that starts with tt_ belongs to the table tennis game:
    // the socket carries it and the game decides what to do with it
    if (typeof msg.type === 'string' && msg.type.startsWith('tt_') && onMessage) {
      onMessage(msg);
    }
  };

  function connect() {
    if (closedByUs) return;
    let sock;
    try {
      sock = new WebSocket(url());
    } catch {
      plan();
      return;
    }
    ws = sock;
    sock.onopen = () => {
      tries = 0;
      // first frame out of the door is a ping, before anything else: without it
      // the proxy may never release the snapshot it is holding
      ping();
      clearInterval(pingTimer);
      pingTimer = setInterval(ping, PING_MS);
      onOpen && onOpen();
    };
    sock.onmessage = (ev) => handle(ev.data);
    sock.onerror = () => { /* the close handler owns the retry */ };
    sock.onclose = (ev) => {
      clearInterval(pingTimer);
      pingTimer = null;
      if (ws === sock) ws = null;
      // the code is the only evidence a member can give us for a socket that
      // never opens, so it is carried out rather than swallowed
      lastCode = (ev && ev.code) || 0;
      lastReason = (ev && ev.reason) || '';
      onClose && onClose(lastCode, lastReason);
      onFail && onFail(lastCode, lastReason);
      plan();
    };
  }

  // the smallest frame that makes the proxy flush: no position, no state change
  function ping() {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify({ type: 'ping' }));
      pingsSent += 1;
      return true;
    } catch {
      return false;
    }
  }

  // returns true when the point actually went out
  const send = (p) => {
    if (!ws || ws.readyState !== 1 || !p) return false;
    const now = Date.now();
    if (now - lastSentAt < SEND_GAP_MS) return false;
    const last = lastSent;
    if (last
      && Math.abs(last.x - p.x) < SEND_EPS
      && Math.abs(last.y - p.y) < SEND_EPS
      && Math.abs(last.heading - p.heading) < 0.5) return false;
    lastSentAt = now;
    lastSent = { x: p.x, y: p.y, heading: p.heading };
    try {
      ws.send(JSON.stringify({ type: 'pos', x: p.x, y: p.y, heading: p.heading }));
      return true;
    } catch {
      return false;
    }
  };

  // a whole message, not a position: the game's own frames (challenge, ball,
  // result) are not rate limited here, the server has its own limits
  const sendJson = (payload) => {
    if (!ws || ws.readyState !== 1 || !payload) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  };

  const close = () => {
    closedByUs = true;
    clearTimeout(retry);
    clearInterval(pingTimer);
    pingTimer = null;
    try { ws && ws.close(); } catch { /* going away anyway */ }
    ws = null;
  };

  const isOpen = () => !!ws && ws.readyState === 1;
  const pings = () => pingsSent;
  /* Try again now instead of waiting out the backoff. A phone that came back
   * from the lock screen, a network that just returned, or a host that moved
   * all leave a socket sitting on a timer; this is the nudge that ends it. */
  const retryNow = () => {
    if (closedByUs || isOpen()) return;
    clearTimeout(retry);
    tries = 0;
    connect();
  };
  const lastFailure = () => ({ code: lastCode, reason: lastReason });

  connect();

  return { send, sendJson, close, isOpen, pings, retryNow, lastFailure };
}
