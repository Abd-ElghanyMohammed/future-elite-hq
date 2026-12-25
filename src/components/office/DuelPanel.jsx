/*
 * DuelPanel.jsx — the panel with a socket behind it.
 *
 * DuelInvite draws the panel from state and calls handlers; this owns the
 * socket, folds every message through duelClient.reduce, and turns a click into
 * one of the messages duelProtocol builds. It opens when the member is in the
 * duel room and closes when they walk out, so a member who never goes in never
 * holds a second connection.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { build } from '../../lib/duelProtocol.js';
import { openDuelSocket } from '../../lib/duelSocket.js';
import { EMPTY, close, panelMode, reduce } from '../../lib/duelClient.js';
import DuelInvite from './DuelInvite.jsx';
import DuelHud from './DuelHud.jsx';

/* The socket and everything that hangs off it, owned above the two views.
 *
 * It used to live inside the panel component, and the panel was mounted once by
 * the seated view and once by the standing view. Passing the same element to
 * both did not help: React reconciles by position in the tree, so a sit or a
 * stand unmounted the panel, closed the duel socket and opened a new one. A
 * third member caught mid-reconnect had no table state, which is how a member
 * ended up seated at a table two people were playing at.
 *
 * The room calls this once, keeps the result for as long as the member is in the
 * room, and hands it to whichever view is drawing. */
export function useDuelSession({ active = false, me = null, onMatch = null, onExit = null, onTables = null, onSeat = null, onShot = null }) {
  const [state, setState] = useState(EMPTY);
  /* Who this member has asked to the table. The server tells the invitee; the
   * host is told nothing until the invite is taken, so the name is kept here for
   * the waiting line and dropped the moment a match exists. */
  const [waiting, setWaiting] = useState(null);
  const socket = useRef(null);
  const self = me && me.id ? me.id : null;

  useEffect(() => {
    if (!active) return undefined;
    const client = openDuelSocket({
      onOpen: () => setState((prev) => ({ ...prev, connected: true })),
      /* the socket hands over the whole online message; keep every part of it,
         including the table state */
      onOnline: (msg) => setState((prev) => reduce(
        prev,
        Array.isArray(msg) ? { type: 'duel.online', members: msg } : { type: 'duel.online', ...(msg || {}) },
      )),
      onInvited: (challenge) => setState((prev) => reduce(prev, { type: 'duel.invited', challenge })),
      /* the inviter took it back: without this the invite stayed on screen with
       * a live-looking Accept on an invite the server had already dropped */
      onWithdrawn: (challenge) => setState((prev) => reduce(prev, { type: 'duel.withdrawn', challenge })),
      onState: (match) => setState((prev) => reduce(prev, { type: 'duel.state', match })),
      /* the things that happened inside a round - a shot, a toss, a load, an
       * item - arrive as their own message and were being dropped here: the
       * socket client has always forwarded them, the panel never listened. So
       * lastEvent stayed null and nothing that hangs off it could ever fire. */
      onEvent: (event) => setState((prev) => reduce(prev, { type: 'duel.event', event })),
      onEnded: (match, winner) => setState((prev) => reduce(prev, { type: 'duel.ended', match, winner })),
      onError: (code, detail) => {
        /* an invite that failed is over: the panel goes back to the list, so a
         * bad socket costs one click and not a reload */
        setWaiting(null);
        setState((prev) => reduce(prev, { type: 'duel.error', code, detail }));
        /* An invite can be gone without anybody withdrawing it: a socket that
         * drops makes the server forget every invite it was holding, and the
         * press then answers invite_expired. Leaving the card up put a live
         * looking Accept over an invite that no longer existed. */
        if (code === 'invite_expired') {
          setState((prev) => (prev.invite ? { ...prev, invite: null } : prev));
        }
      },
      onClose: () => setState((prev) => ({ ...prev, connected: false })),
    });
    socket.current = client;
    return () => {
      client.close();
      socket.current = null;
      setState((prev) => close(prev));
    };
  }, [active]);

  /* A press that cannot go out must say so. send() returning false used to be
   * invisible: the button looked live, nothing happened, and nothing said why -
   * which is what a dead Accept looks like from the outside. */
  const send = (message) => {
    if (!message || !socket.current) {
      setState((prev) => ({ ...prev, error: { code: 'not_connected', detail: 'Not connected to the table. Reconnecting - try again in a moment.' } }));
      if (socket.current && socket.current.retryNow) socket.current.retryNow();
      return false;
    }
    const ok = socket.current.send(message);
    if (!ok) {
      setState((prev) => ({ ...prev, error: { code: 'not_connected', detail: 'Not connected to the table. Reconnecting - try again in a moment.' } }));
      if (socket.current.retryNow) socket.current.retryNow();
    }
    return ok;
  };

  /* An accept is the one press worth holding on to: the member has already
   * decided, and losing the press to a reconnect makes them press again at a
   * button that looks broken. It goes out as soon as the socket is back. */
  const heldAccept = useRef(null);
  useEffect(() => {
    if (!state.connected || !heldAccept.current) return;
    const challenge = heldAccept.current;
    heldAccept.current = null;
    if (socket.current && socket.current.send) socket.current.send(build.accept(challenge));
  }, [state.connected]);

  /* The room draws the case a match ends on, and the room is a different
   * canvas, so the match's phase goes up to whoever mounts both. */
  /* the shot the match already sends is what raises the weapon: the figure is
     wired to the moment, not to the seat, so a man is masked at the table until
     he fires and holds a gun only while he is firing */
  useEffect(() => {
    if (onShot && state.lastEvent) onShot(state.lastEvent);
  }, [state.lastEvent, onShot]);

  useEffect(() => {
    if (onMatch) onMatch(state.match);
  }, [state.match, onMatch]);

  useEffect(() => {
    if (state.match) setWaiting(null);
  }, [state.match]);

  /* The room draws the tables, and the room is a different canvas, so what each
   * table is doing goes up to whoever mounts both. */
  useEffect(() => {
    if (onTables) onTables(state.slots || []);
  }, [state.slots, onTables]);

  /* A match that ended because somebody walked out: the other seat is told, and
   * goes back to the office rather than being left at an empty table. */
  useEffect(() => {
    const match = state.match;
    if (!match || match.phase !== 'over' || match.cancelledBy === null || match.cancelledBy === undefined) {
      return undefined;
    }
    if (match.cancelledBy === match.you) return undefined;
    const timer = setTimeout(() => {
      if (onExit) onExit();
    }, 2600);
    return () => clearTimeout(timer);
  }, [state.match, onExit]);

  const matchId = state.match && state.match.id ? state.match.id : null;
  const handlers = useMemo(
    () => ({
      onInvite: (member) => {
        const ok = send(build.invite(member.id));
        if (ok) setWaiting({ id: member.id, name: (member && member.name) || 'them' });
        return ok;
      },
      onCancel: () => {
        if (waiting) send(build.cancel(waiting.id));
        setWaiting(null);
      },
      onAccept: (invite) => {
        const ok = send(build.accept(invite.id));
        if (!ok && invite && invite.id) heldAccept.current = invite.id;
        return ok;
      },
      onJoin: (openTable) => send(build.join(openTable.id)),
      onDecline: (invite) => send(build.decline(invite.id)),
      onReady: () => {
        send(build.ready(matchId));
        /* the member who clicked Sit down is at the table: the camera goes with
           them, so the round is played from the seat and not from the door */
        if (onSeat) onSeat();
      },
      onRematch: () => send(build.rematch(matchId)),
      onLeave: () => send(build.leave(matchId)),
      onShoot: (at) => send(build.action(matchId, { kind: 'shoot', at })),
      onItem: (item) => send(build.action(matchId, { kind: 'item', item })),
    }),
    // matchId and the invite waiting on an answer are what the handlers close over
    [matchId, waiting, onSeat],
  );

  return { state, waiting, setWaiting, handlers, self };
}

export default function DuelPanel({ session = null, active = false, me = null, onMatch = null, onExit = null, onTables = null, onSeat = null, onShot = null }) {
  /* A panel given a session by the room draws from it; one mounted on its own
     opens its own, so the component still works wherever it is used alone. */
  const own = useDuelSession({ active: session ? false : active, me, onMatch, onExit, onTables, onSeat, onShot });
  const { state, waiting, handlers, self } = session || own;

  return (
    <>
      {/* the table's own layer: the item card, the plate, the shot, the totals */}
      <DuelHud match={state.match} lastEvent={state.lastEvent} />
      <DuelInvite
      mode={panelMode(state, self)}
      online={state.online}
      tables={state.tables}
      invite={state.invite}
      match={state.match}
      error={state.error}
      self={self}
      socketSelf={state.self}
      waitingFor={waiting ? waiting.name : ''}
        {...handlers}
      />
    </>
  );
}
