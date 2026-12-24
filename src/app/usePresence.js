/*
 * usePresence.js - the team on the floor.
 *
 * Who is on the roster, whether each of them is here right now, and the reads
 * that keep that answer fresh. The roster is the only list of people the office
 * draws, so it lives in one place and every screen reads it from here.
 *
 * The socket is deliberately not here. A socket that dies and a roster that
 * will not load look identical from the floor, and they must not be able to
 * hide behind each other when something breaks, so they are kept apart.
 *
 * The roster's first value comes from the device: the shell owns that cache,
 * and this hook takes it as `cached` rather than reading storage itself.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { withinBudget } from '../lib/budget.js';

export function usePresence({ store, me, cached, onOnline }) {
  const [members, setMembers] = useState(cached && cached.members ? cached.members : []);
  const [clock, setClock] = useState(Date.now());

  /* The caller's "a roster landed" callback, held in a ref so an inline arrow
   * from the shell does not restart the retry loop on every render. */
  const onlineRef = useRef(onOnline);
  onlineRef.current = onOnline;

  // presence is a minute-fresh answer, so the tick that ages it runs on the
  // same minute as the read below
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // One roster read at a time, for the whole page. Four callers used to ask at
  // once, and behind a slow server each answer landed after the next question
  // had already gone out: a 2.5s roster took eight seconds to reach the floor.
  // Whoever asks joins the read already in flight.
  const rosterReq = useRef(null);
  const readRoster = useCallback((s, { budget = 0 } = {}) => {
    if (!s) return Promise.resolve(null);
    if (!rosterReq.current) {
      rosterReq.current = Promise.resolve()
        .then(() => s.listMembers())
        .then((list) => {
          const ok = Array.isArray(list) && list.length ? list : null;
          // the answer is applied here, not by whoever asked: a caller that
          // runs out of patience must never be the reason a roster that did
          // arrive is thrown away
          if (ok) setMembers(ok);
          return ok;
        })
        .catch(() => null)
        .finally(() => { rosterReq.current = null; });
    }
    const p = rosterReq.current;
    return budget ? withinBudget(p, budget) : p;
  }, []);

  // An empty room on a signed-in client is not a state to sit in: while there
  // is a session and no roster, ask again every few seconds instead of waiting
  // for the once-a-minute presence refresh.
  useEffect(() => {
    if (!store || !me || members.length) return undefined;
    let alive = true;
    let tries = 0;
    const t = setInterval(async () => {
      if (!alive) return;
      tries += 1;
      const list = await readRoster(store, { budget: 2000 });
      if (alive && list) {
        setMembers(list);
        if (onlineRef.current) onlineRef.current();
      }
    }, Math.min(15000, 1500 * Math.min(4, tries + 1)));
    return () => { alive = false; clearInterval(t); };
  }, [store, me && me.id, members.length, readRoster]);

  const refreshRoster = useCallback(async () => {
    if (!store) return;
    await readRoster(store, { budget: 3000 });
  }, [store, readRoster]);

  // presence goes stale in a minute: one roster read a minute, and only while
  // the tab is visible, so nobody looks online from a page they left open
  useEffect(() => {
    if (!store || !me) return undefined;
    const t = setInterval(() => {
      if (document.hidden) return;
      refreshRoster();
      setClock(Date.now());
    }, 60000);
    return () => clearInterval(t);
  }, [store, me && me.id, refreshRoster]);

  const presence = useMemo(() => {
    // the roster carries is_online and last_seen_at for everyone now; fall back
    // to the timestamp alone if a build only has that
    const known = members.some((m) => m.is_online !== null && m.is_online !== undefined) ||
      members.some((m) => m.last_seen_at !== undefined);
    const online = new Set();
    if (known) {
      members.forEach((m) => {
        if (m.is_online === true) {
          online.add(m.id);
          return;
        }
        if (m.is_online === false) return;
        const at = Date.parse(m.last_seen_at || '');
        if (at && clock - at < 300000) online.add(m.id);
      });
    }
    return { known, online };
  }, [members, clock]);

  return { members, setMembers, presence, readRoster, refreshRoster };
}

export default usePresence;
