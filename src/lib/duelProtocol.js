/*
 * duelProtocol.js — the words the duel speaks.
 *
 * One list of message types, the builders the client sends with, and the
 * parser it runs on what comes back. The server implements the same list; this
 * file is the client's copy of the contract, and docs/duel-foundation.md is the
 * prose version of it.
 *
 * Two rules hold on both sides:
 *   - the server never sends the tube's order, only its counts;
 *   - a client never sends what it wants to be true, only what it is doing
 *     (an action, an accept, a leave). Every outcome comes back as state.
 */

export const CLIENT = {
  INVITE: 'duel.invite',     // { to }            ask a member who is online
  ACCEPT: 'duel.accept',     // { challenge }     take an invite
  JOIN: 'duel.join',         // { game }          take the free seat at an open table
  DECLINE: 'duel.decline',   // { challenge }
  CANCEL: 'duel.cancel',     // { to }            take an invite of mine back
  READY: 'duel.ready',       // { game }          my character is at the table
  ACTION: 'duel.action',     // { game, action }  shoot, or use an item
  REMATCH: 'duel.rematch',   // { match }         yes to the rematch on offer
  LEAVE: 'duel.leave',       // { game }
  PING: 'duel.ping',
};

export const SERVER = {
  ONLINE: 'duel.online',     // { members }       who may be invited right now
  INVITED: 'duel.invited',   // { challenge }     somebody wants to play you
  STATE: 'duel.state',       // { match }         matchView: the score, the round, and the round redacted for the recipient
  EVENT: 'duel.event',       // { game, event }   one thing that happened, for sound and motion
  ENDED: 'duel.ended',       // { match, winner }
  WITHDRAWN: 'duel.withdrawn', // { challenge }   the invite you were shown is gone
  ERROR: 'duel.error',       // { code, detail }
  PONG: 'duel.pong',
};

/* A frame is small on purpose: everything that matters is state the server
 * already holds, so a client that sends a large body is doing something wrong. */
export const MAX_FRAME_BYTES = 2048;

export const ERRORS = {
  NOT_SEATED: 'not_seated',
  NOT_YOUR_TURN: 'not_your_turn',
  NOT_LEGAL: 'not_legal',
  NO_SUCH_GAME: 'no_such_game',
  NO_SUCH_MEMBER: 'no_such_member',
  ALREADY_IN_GAME: 'already_in_game',
  INVITE_EXPIRED: 'invite_expired',
  INVITE_DECLINED: 'invite_declined',
  RATE_LIMITED: 'rate_limited',
  TABLE_TAKEN: 'table_taken',
};

const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;

/* The client's side of the conversation. Each builder returns the object the
 * socket serialises, or null when the call is not worth sending - a bad id is
 * a bug in the caller, not a message to the server. */
export const build = {
  invite: (to) => (isId(to) ? { type: CLIENT.INVITE, to } : null),
  accept: (challenge) => (isId(challenge) ? { type: CLIENT.ACCEPT, challenge } : null),
  join: (game) => (isId(game) ? { type: CLIENT.JOIN, game } : null),
  decline: (challenge) => (isId(challenge) ? { type: CLIENT.DECLINE, challenge } : null),
  cancel: (to) => (isId(to) ? { type: CLIENT.CANCEL, to } : null),
  ready: (game) => (isId(game) ? { type: CLIENT.READY, game } : null),
  leave: (game) => (isId(game) ? { type: CLIENT.LEAVE, game } : null),
  rematch: (match) => (isId(match) ? { type: CLIENT.REMATCH, match } : null),
  ping: () => ({ type: CLIENT.PING }),
  /* One action, and only the shapes the model's legalActions can produce:
   *   { kind: 'shoot', at: 'self' | 'other' }
   *   { kind: 'item',  item: <an id from duel.js ITEMS> }
   * The server checks it against legalActions; this only refuses a body that
   * could never be legal, so a typo does not become a round trip. */
  action: (game, action) => {
    if (!isId(game) || !action || typeof action !== 'object') return null;
    if (action.kind === 'shoot' && (action.at === 'self' || action.at === 'other')) {
      return { type: CLIENT.ACTION, game, action: { kind: 'shoot', at: action.at } };
    }
    if (action.kind === 'item' && isId(action.item)) {
      return { type: CLIENT.ACTION, game, action: { kind: 'item', item: action.item } };
    }
    return null;
  },
};

/* ---- the redaction guard ------------------------------------------------ */

/* What a state frame must never carry, whatever the server does: the tube's
 * order. This is checked by shape and not by one key name, because a server
 * that renamed the field would still be leaking: any array of live/blank
 * strings anywhere in a frame is an order, and so is an array under a name that
 * means one. A `tube` object carrying counts is what a view is supposed to
 * have, and it passes.
 *
 * The client refusing the frame rather than showing part of it is deliberate.
 * A server bug then looks like a game that does not start - loud, and nobody
 * wins anything by it - instead of a game whose shells are visible to one
 * player and not the other. */
const ORDER_KEYS = /^(stack|order|deck|shells|chambered)$/i;
const SHELLS = new Set(['live', 'blank']);

export function findHidden(value, path = '') {
  if (Array.isArray(value)) {
    if (value.length > 1 && value.every((v) => SHELLS.has(v))) return `${path}[]`;
    for (let i = 0; i < value.length; i += 1) {
      const hit = findHidden(value[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  for (const [key, child] of Object.entries(value)) {
    const here = path ? `${path}.${key}` : key;
    if (ORDER_KEYS.test(key) && Array.isArray(child)) return here;
    const hit = findHidden(child, here);
    if (hit) return hit;
  }
  return null;
}

/* What came back. Anything that is not a well-formed message from the list
 * above is null, so a server bug or a stray frame cannot reach the UI as a
 * half-parsed object. */
export function parseServer(raw) {
  let msg = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_FRAME_BYTES * 64) return null;
    try {
      msg = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return null;
  const known = Object.values(SERVER);
  if (!known.includes(msg.type)) return null;
  if (msg.type === SERVER.ONLINE && !Array.isArray(msg.members)) return null;
  if (msg.type === SERVER.INVITED && (!msg.challenge || !isId(msg.challenge.id))) return null;
  if (msg.type === SERVER.STATE && (!msg.match || findHidden(msg))) return null;
  if (msg.type === SERVER.EVENT && (!msg.event || typeof msg.event.kind !== 'string' || findHidden(msg))) return null;
  if (msg.type === SERVER.ENDED && (!msg.match || findHidden(msg))) return null;
  if (msg.type === SERVER.ERROR && typeof msg.code !== 'string') return null;
  return msg;
}

/* A frame this client is about to send, as the string the socket carries. */
export function encode(message) {
  if (!message || typeof message.type !== 'string') return null;
  const body = JSON.stringify(message);
  return body.length > MAX_FRAME_BYTES ? null : body;
}
