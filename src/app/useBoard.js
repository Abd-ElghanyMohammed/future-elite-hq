/*
 * useBoard.js — the team board: the notes on the wall, the unread count, and
 * the entries a meeting writes.
 *
 * The board is two lists that look like one. The notes are posts from the API,
 * pulled every six seconds; the meeting entries are lines in the lounge
 * transcript. Both are returned here, and the shell renders whichever screen
 * is open.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { boardBody, extractBoard } from '../lib/meeting.js';

export function useBoard({ store, me, meeting, liveMessages, applyMessages, loungeRef }) {
  const [unread, setUnread] = useState(0);
  // the board on the wall shows the real posts, so the shell keeps the list
  const [posts, setPosts] = useState([]);

  // the entries a meeting writes ride in the lounge transcript, not the API
  const entries = useMemo(() => extractBoard(liveMessages, meeting), [liveMessages, meeting]);

  const addEntry = useCallback(
    async (text) => {
      const clean = String(text || '').trim();
      if (!clean || !meeting || !me || !me.is_admin) return;
      const entryId = 'b' + Date.now().toString(36);
      try {
        await store.sendMessage(loungeRef.current, boardBody(meeting.id, entryId, me.id, clean));
        const list = await store.listMessages(loungeRef.current);
        applyMessages(list);
      } catch {
        /* the reconnecting banner already says the room is offline */
      }
    },
    [meeting, me, store, applyMessages, loungeRef],
  );

  useEffect(() => {
    if (!store || !me) return undefined;
    let alive = true;
    let timer;
    const pull = async () => {
      try {
        const list = await store.listPosts();
        if (!alive) return;
        setPosts(Array.isArray(list) ? list : []);
        const s = await store.boardSummary();
        if (alive && s) setUnread(s.unseen);
      } catch {
        /* the reconnecting banner already says so */
      }
      if (alive) timer = setTimeout(pull, 6000);
    };
    pull();
    return () => { alive = false; clearTimeout(timer); };
  }, [store, me && me.id]);

  // reading on the board clears the count, exactly like opening the panel did
  const markRead = useCallback(() => {
    setUnread(0);
    if (store && store.markSeen) store.markSeen().catch(() => {});
  }, [store]);

  return { posts, unread, setUnread, entries, addEntry, markRead };
}

export default useBoard;
