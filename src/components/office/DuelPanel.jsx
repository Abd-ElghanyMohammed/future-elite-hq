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

export default function DuelPanel({ active = false, me = null, onMatch = null }) {
  const [state, setState] = useState(EMPTY);
  const socket = useRef(null);
  const self = me && me.id ? me.id : null;

  useEffect(() => {
    if (!active) return undefined;
    const client = openDuelSocket({
      onOpen: () => setState((prev) => ({ ...prev, connected: true })),
      onOnline: (members) => setState((prev) => reduce(prev, { type: 'duel.online', members })),
      onInvited: (challenge) => setState((prev) => reduce(prev, { type: 'duel.invited', challenge })),
      onState: (match) => setState((prev) => reduce(prev, { type: 'duel.state', match })),
      onEnded: (match, winner) => setState((prev) => reduce(prev, { type: 'duel.ended', match, winner })),
      onError: (code, detail) => setState((prev) => reduce(prev, { type: 'duel.error', code, detail })),
      onClose: () => setState((prev) => ({ ...prev, connected: false })),
    });
    socket.current = client;
    return () => {
      client.close();
      socket.current = null;
      setState((prev) => close(prev));
    };
  }, [active]);

  const send = (message) => {
    if (!message || !socket.current) return false;
    return socket.current.send(message);
  };

  /* The room draws the case a match ends on, and the room is a different
   * canvas, so the match's phase goes up to whoever mounts both. */
  useEffect(() => {
    if (onMatch) onMatch(state.match);
  }, [state.match, onMatch]);

  const matchId = state.match && state.match.id ? state.match.id : null;
  const handlers = useMemo(
    () => ({
      onInvite: (member) => send(build.invite(member.id)),
      onAccept: (invite) => send(build.accept(invite.id)),
      onDecline: (invite) => send(build.decline(invite.id)),
      onReady: () => send(build.ready(matchId)),
      onLeave: () => send(build.leave(matchId)),
      onShoot: (at) => send(build.action(matchId, { kind: 'shoot', at })),
      onItem: (item) => send(build.action(matchId, { kind: 'item', item })),
    }),
    // matchId is the only value the handlers close over
    [matchId],
  );

  return (
    <>
      {/* the table's own layer: the item card, the plate, the shot, the totals */}
      <DuelHud match={state.match} lastEvent={state.lastEvent} />
      <DuelInvite
      mode={panelMode(state, self)}
      online={state.online}
      invite={state.invite}
      match={state.match}
      error={state.error}
      self={self}
        {...handlers}
      />
    </>
  );
}
