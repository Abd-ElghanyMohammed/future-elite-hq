/*
 * duelSocket.js — the duel's own socket, built the way the room socket is.
 *
 * The room socket is the transport ping pong proved: one connection, a token in
 * the query string, a small ping so a proxy in front of the API releases what
 * it is holding, a backoff ladder, and a socket that failing costs nothing but
 * latency. This is the same discipline on a second endpoint, because a duel is
 * not a room: it has one connection per member, it is addressed by game rather
 * than by room, and the frames are actions and state rather than positions.
 *
 * The caller owns the state it is given; this file only moves messages.
 */

import { getBase, getToken } from './api.js';
import { build, encode, parseServer, SERVER } from './duelProtocol.js';

const BACKOFF_MS = [400, 900, 1800, 3600, 8000, 15000];
const PING_MS = 2000;

export function openDuelSocket({
  onOnline, onInvited, onWithdrawn, onState, onEvent, onEnded, onError, onOpen, onClose,
} = {}) {
  let ws = null;
  let closedByUs = false;
  let tries = 0;
  let retry = null;
  let pingTimer = null;
  let lastFailure = { code: 0, reason: '' };

  const url = () => {
    let base = getBase();
    if (!base && typeof location !== 'undefined') base = location.origin;
    const wsBase = base.replace(/^http/i, 'ws').replace(/\/+$/, '');
    return `${wsBase}/ws/duel?token=${encodeURIComponent(getToken())}`;
  };

  const plan = () => {
    if (closedByUs) return;
    const wait = BACKOFF_MS[Math.min(tries, BACKOFF_MS.length - 1)];
    tries += 1;
    retry = setTimeout(connect, wait);
  };

  const handle = (raw) => {
    const msg = parseServer(raw);
    if (!msg) return;
    switch (msg.type) {
      /* the whole message, not just the names: it carries `tables` and
         `slots`, and handing only `members` to the panel dropped the room's
         table state on the floor. Every reader of the table state - the room's
         drawing and the sit gate - has been looking at an empty list ever
         since. */
      case SERVER.ONLINE: onOnline && onOnline(msg); break;
      case SERVER.INVITED: onInvited && onInvited(msg.challenge); break;
      case SERVER.WITHDRAWN: onWithdrawn && onWithdrawn(msg.challenge); break;
      case SERVER.STATE: onState && onState(msg.match); break;
      case SERVER.EVENT: onEvent && onEvent(msg.event, msg.match); break;
      case SERVER.ENDED: onEnded && onEnded(msg.match, msg.winner); break;
      case SERVER.ERROR: onError && onError(msg.code, msg.detail || ''); break;
      default: break;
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
      lastFailure = { code: (ev && ev.code) || 0, reason: (ev && ev.reason) || '' };
      onClose && onClose(lastFailure.code, lastFailure.reason);
      plan();
    };
  }

  function ping() {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(build.ping()));
      return true;
    } catch {
      return false;
    }
  }

  /* Send one message. Returns false when the socket is not open or the message
   * could not be encoded - the caller decides whether that is worth retrying;
   * an action that did not go out is never replayed behind the player's back,
   * because a replayed trigger pull is a second shot. */
  const send = (message) => {
    const body = encode(message);
    if (!body || !ws || ws.readyState !== 1) return false;
    try {
      ws.send(body);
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
  const retryNow = () => {
    if (closedByUs || isOpen()) return;
    clearTimeout(retry);
    tries = 0;
    connect();
  };

  connect();

  return { send, close, isOpen, retryNow, lastFailure: () => lastFailure };
}
