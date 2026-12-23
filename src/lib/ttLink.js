/*
 * ttLink.js — the table tennis messages that travel over the room socket.
 *
 * The room socket is opened once, in App, and it already carries positions.
 * Table tennis needs the same pipe: a challenge, an accept, the ball while a
 * match runs, and the result at the end. Rather than thread a socket through
 * every component, the two ends meet here: App hands the socket's send function
 * in, the game takes it out, and messages the server sends back arrive at
 * whoever is listening.
 *
 * Nothing is stored: with no socket attached, sendTt reports false and the game
 * stays local, which is exactly what the bot match is.
 */

let sender = null;
const listeners = new Set();

/* App calls this once the socket is open; the returned function unhooks it. */
export function attachTtSender(fn) {
  sender = fn;
  return () => {
    if (sender === fn) sender = null;
  };
}

/* True when the message actually went out. */
export function sendTt(payload) {
  if (!sender || !payload) return false;
  try {
    return sender(payload);
  } catch {
    return false;
  }
}

/* Listen for the server's table tennis messages; returns the unsubscribe. */
export function onTtMessage(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/* App hands every tt_* message it receives to this. */
export function dispatchTt(msg) {
  for (const fn of listeners) {
    try {
      fn(msg);
    } catch {
      /* one listener failing must not stop the others */
    }
  }
}

export function ttAttached() {
  return !!sender;
}
