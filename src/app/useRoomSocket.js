/*
 * useRoomSocket.js - the live pipe to the room.
 *
 * The socket carries a snapshot when it opens and small deltas after that, so a
 * step shows up in the other window at once instead of on the next poll. It
 * also carries table tennis, whose frames are dispatched to the game.
 *
 * It is kept apart from the roster on purpose: a socket that dies and a roster
 * that will not load look identical from the floor, and one must never be able
 * to hide behind the other when something breaks. The poll that stands in when
 * the socket is down stays in the shell, and reads this hook's state.
 *
 * Positions are merged, not applied one by one: a delta every 100 ms used to
 * re-render the whole page ten times a second.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { openRoomSocket } from '../lib/roomSocket.js';
import { attachTtSender, dispatchTt } from '../lib/ttLink.js';
import { onConnectionChange } from '../lib/api.js';

export function useRoomSocket({ store, me, loungeId, myPos }) {
  const [peerPos, setPeerPosNow] = useState({});
  // Socket deltas land every 100 ms and each one used to re-render the whole
  // page, roster and panel included, ten times a second. They are merged into
  // one update per ~180 ms instead: the glide between updates is what the eye
  // reads anyway, and the page stops doing pointless work while it moves.
  const posQueue = useRef([]);
  const posTimer = useRef(null);
  const setPeerPos = useCallback((updater) => {
    posQueue.current.push(updater);
    if (posTimer.current) return;
    posTimer.current = setTimeout(() => {
      posTimer.current = null;
      const queue = posQueue.current;
      posQueue.current = [];
      if (!queue.length) return;
      setPeerPosNow((prev) => queue.reduce((acc, fn) => fn(acc), prev));
    }, 180);
  }, []);
  // which pipe the room is coming down right now, for the connection readout
  const [link, setLink] = useState({ kind: 'connecting', at: 0, deltas: 0, why: '' });
  const linkRef = useRef(link);
  linkRef.current = link;
  const sockRef = useRef(null);
  // when the room last showed us our own row back. A socket that opens but
  // never records a member would otherwise swallow every move in silence.
  const selfSeenAt = useRef(0);

  // The live room: a socket carries a snapshot on connect and small deltas
  // after that, so a step shows up in the other window at once instead of on
  // the next poll. If the socket will not open or keeps closing, the poll below
  // takes over and nothing breaks.
  useEffect(() => {
    if (!store || !me || !loungeId) return undefined;
    let alive = true;
    const applyMembers = (list, full) => {
      setPeerPos((prev) => {
        let changed = full ? Object.keys(prev).length > 0 : false;
        const next = full ? {} : { ...prev };
        list.forEach((m) => {
          const id = m && (m.member_id || m.id);
          if (!id || id === me.id) return;          // his own row never drives his own figure
          const x = Number(m.x);
          const z = Number(m.y !== undefined ? m.y : m.z);
          if (!Number.isFinite(x) || !Number.isFinite(z)) return;
          const rad = (Number.isFinite(m.heading) ? m.heading : 0) * (Math.PI / 180);
          const sceneYaw = Math.atan2(Math.sin(rad), -Math.cos(rad));
          const at = m.ts ? Date.parse(m.ts) : Date.now();
          const was = next[id];
          // a message that arrives late must never drag a member backwards
          if (was && at && was.at && at <= was.at) return;
          if (was && Math.abs(was.x - x) < 0.005 && Math.abs(was.z - z) < 0.005 && Math.abs(was.yaw - sceneYaw) < 0.01) return;
          next[id] = { x, z, yaw: sceneYaw, at };
          changed = true;
        });
        return changed ? next : prev;
      });
    };
    // the room's own word that it has us: our row in a snapshot or a delta
    const markSelfSeen = (list) => {
      if (Array.isArray(list) && list.some((m) => m && (m.member_id || m.id) === me.id)) selfSeenAt.current = Date.now();
    };
    const sock = openRoomSocket({
      roomId: loungeId,
      // table tennis rides the same socket: the game listens for its own types
      onMessage: (msg) => dispatchTt(msg),
      onOpen: () => {
        if (!alive) return;
        setLink((l) => ({ ...l, kind: 'socket', at: Date.now() }));
        // start the clock: from here the room has five seconds to show us back
        selfSeenAt.current = Date.now();
        // the room learns where he stands the moment the pipe is up, even if he
        // has not moved since the page loaded
        if (myPos.current && sockRef.current) {
          sockRef.current.send({ x: myPos.current.x, y: myPos.current.z, heading: myPos.current.heading });
        }
      },
      onClose: () => { if (alive) setLink((l) => ({ ...l, kind: 'poll' })); },
      // a socket that never opens is the one failure nobody can see. Keep its
      // close code so the panel can say why instead of just "no socket".
      onFail: (code, reason) => {
        if (!alive) return;
        const why = code ? `code ${code}${reason ? ` ${reason}` : ''}` : 'no close code';
        setLink((l) => ({ ...l, kind: 'poll', why }));
      },
      onSnapshot: (list) => {
        if (!alive) return;
        markSelfSeen(list);
        applyMembers(list, true);
        setLink((l) => ({ ...l, kind: 'socket', at: Date.now() }));
      },
      onDelta: (list) => {
        if (!alive) return;
        markSelfSeen(list);
        applyMembers(list, false);
        setLink((l) => ({ ...l, kind: 'socket', at: Date.now(), deltas: l.deltas + 1 }));
      },
      onGone: (ids) => {
        if (!alive) return;
        setPeerPos((prev) => {
          let changed = false;
          const next = { ...prev };
          (ids || []).forEach((id) => { if (next[id]) { delete next[id]; changed = true; } });
          return changed ? next : prev;
        });
        setLink((l) => ({ ...l, at: Date.now() }));
      },
    });
    sockRef.current = sock;
    // the game sends its challenge, ball and result frames through this socket
    const detachTt = attachTtSender((payload) => sock.sendJson(payload));
    return () => {
      alive = false;
      detachTt();
      sockRef.current = null;
      sock.close();
    };
  }, [store, me && me.id, loungeId]);

  /* A socket can sit on a long backoff after a phone was locked, a network
   * dropped or the API host moved, and nothing on screen would ever say so.
   * Every event that means "conditions changed" asks it to try again now, and
   * a slow watchdog covers the cases no event reports. */
  useEffect(() => {
    if (!store || !me) return undefined;
    const nudge = () => {
      if (linkRef.current.kind !== 'socket') sockRef.current?.retryNow?.();
    };
    const onVisible = () => {
      if (document.hidden) return;
      nudge();
    };
    window.addEventListener('online', nudge);
    document.addEventListener('visibilitychange', onVisible);
    const off = onConnectionChange((ok) => {
      if (ok) nudge();
    });
    const watch = setInterval(nudge, 30000);
    return () => {
      window.removeEventListener('online', nudge);
      document.removeEventListener('visibilitychange', onVisible);
      off();
      clearInterval(watch);
    };
  }, [store, me && me.id]);

  return { peerPos, setPeerPos, link, linkRef, sockRef, selfSeenAt };
}

export default useRoomSocket;
