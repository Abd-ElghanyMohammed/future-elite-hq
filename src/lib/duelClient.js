/*
 * duelClient.js — what the client does with the duel's messages.
 *
 * The socket (duelSocket.js) moves frames; this turns them into the little bit
 * of state a screen needs, and it is a pure function so the rules of that state
 * can be tested without a browser or a socket: one message in, one state out.
 *
 * Three things it decides, and nothing else:
 *   - who may be invited: everybody online except you, and nobody at all while
 *     you are in a match;
 *   - what the panel is offering: an invite to answer, a table to sit at, or a
 *     round to play;
 *   - what the player may do: the server's own `legal` list for your seat, and
 *     never anything the server did not offer.
 */
import { SERVER } from './duelProtocol.js';

export const EMPTY = {
  connected: false,
  self: null,       // the member this socket is signed in as, from the server
  online: [],
  tables: [],       // matches with a seat free, each its own game
  slots: [],        // every table in the room: open, or taken and by whom
  invite: null,       // { id, from, name, expires } while somebody is asking
  match: null,        // the last match_view the server sent for you
  error: null,        // { code, detail } until the next message clears it
  lastEvent: null,    // the newest event, for sound and motion
};

/* Who is worth showing in the panel: everybody else who is online. A member who
 * is already at a table is not offerable, and the server refuses them anyway. */
export function inviteable(state, self = null) {
  if (state.match && state.match.phase !== 'over') return [];
  return state.online.filter((m) => m && m.id && m.id !== self);
}

/* What the room's panel should say right now. One of:
 *   'offline'  - the socket is not up yet
 *   'invited'  - somebody is asking you to play
 *   'table'    - you are seated at a match, playing or waiting for a ready
 *   'idle'     - nothing happening: show who is online and let you invite
 */
export function panelMode(state, self = null) {
  if (!state.connected) return 'offline';
  if (state.invite) return 'invited';
  if (state.match) return 'table';
  return 'idle';
}

export function reduce(state, message, { self = null } = {}) {
  if (!message || typeof message.type !== 'string') return state;
  switch (message.type) {
    case SERVER.ONLINE:
      return {
        ...state,
        connected: true,
        self: message.me || state.self || null,
        online: Array.isArray(message.members) ? message.members : [],
        tables: Array.isArray(message.tables) ? message.tables : [],
        slots: Array.isArray(message.slots) ? message.slots : [],
        error: null,
      };
    case SERVER.INVITED:
      return { ...state, invite: message.challenge || null, error: null };
    case SERVER.WITHDRAWN:
      /* the host took the invite back: the seat it offered is not there any
       * more, so stop offering it */
      if (message.challenge && (!state.invite || state.invite.id !== message.challenge)) return state;
      return { ...state, invite: null };
    case SERVER.STATE:
      return { ...state, connected: true, match: message.match || null, invite: null, error: null };
    case SERVER.ENDED:
      /* The match is over: keep the result on screen but stop offering moves,
       * and drop the table so the panel goes back to the online list. */
      return { ...state, match: message.match ? { ...message.match, phase: 'over' } : null, invite: null, error: null };
    case SERVER.EVENT:
      return { ...state, lastEvent: message.event || null };
    case SERVER.ERROR:
      return { ...state, error: { code: message.code, detail: message.detail || '' } };
    default:
      return state;
  }
}

/* The actions the panel may draw, straight from the server's list. A client that
 * invents one is refused by the server anyway; this keeps the screen honest. */
export function myActions(state, self = null) {
  const match = state.match;
  if (!match || !match.game) return [];
  if (match.you === null || match.you === undefined) return [];
  return Array.isArray(match.game.legal) ? match.game.legal : [];
}

export function myTurn(state) {
  const match = state.match;
  if (!match || !match.game) return false;
  return match.game.turn === match.you && match.game.phase === 'turn';
}

export function close(state) {
  return { ...EMPTY, online: state.online };
}
