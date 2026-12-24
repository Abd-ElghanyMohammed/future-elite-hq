/*
 * useMessages.js - the room's messages and what they say.
 *
 * Every client reads the same lounge transcript, and the transcript is the
 * authority: the meeting, who may speak in it, and the summonses are all lines
 * in it. This hook pulls those out of a poll and keeps them together, so the
 * shell asks for the state once instead of tracking five pieces of it.
 *
 * It owns the meeting and the microphone list only as data. Joining, leaving
 * and muting are the shell's calls, so the setters come back with the state.
 */
import { useCallback, useRef, useState } from 'react';
import { extractSummons } from '../lib/summons.js';
import { extractMeeting, extractMics } from '../lib/meeting.js';
import { play } from '../lib/sound.js';

export function useMessages() {
  const [liveMessages, setLiveMessages] = useState(null);
  const [summons, setSummons] = useState([]);
  const [meeting, setMeeting] = useState(null);
  const [mics, setMics] = useState({});
  const [leftMeeting, setLeftMeeting] = useState('');
  const seenSummons = useRef(null);
  // which meeting the microphone list belongs to, so a new meeting starts from
  // everyone muted instead of inheriting the last meeting's open microphones
  const micMeeting = useRef('');
  /* Meeting ids the server has said are over. The room message that describes
   * a meeting outlives the meeting itself, so the next poll would otherwise
   * bring the card back a few seconds after it was dropped. */
  const deadMeetings = useRef(new Set());

  // the team room is read every few seconds; a call in it sends both people to the meeting room
  const applyMessages = useCallback((list) => {
    const found = extractSummons(list);
    setLiveMessages(list);
    setSummons(found);
    const next = extractMeeting(list);
    const gone = next && (deadMeetings.current.has(next.id) || (next.serverId && deadMeetings.current.has(next.serverId)));
    setMeeting(gone ? null : next);
    // who may speak travels in hidden notes in the room, so every client and
    // every joiner reads the same list; the newest note for a member wins
    const live = gone ? null : next;
    if (live && micMeeting.current !== live.id) {
      micMeeting.current = live.id;
      setMics(extractMics(list, live));
    } else if (live) {
      const notes = extractMics(list, live);
      setMics((cur) => {
        let changed = false;
        const out = { ...cur };
        Object.keys(notes).forEach((id) => {
          if (out[id] !== notes[id]) {
            out[id] = notes[id];
            changed = true;
          }
        });
        return changed ? out : cur;
      });
    } else if (micMeeting.current) {
      micMeeting.current = '';
      setMics({});
    }
    setLeftMeeting((cur) => (cur && !(list || []).some((m) => /mtg:/.test(m.body || '') && (m.body || '').includes(cur)) ? '' : cur));
    if (seenSummons.current === null) {
      seenSummons.current = new Set(found.map((s) => s.id));
    } else {
      const fresh = found.filter((s) => !seenSummons.current.has(s.id));
      fresh.forEach((s) => seenSummons.current.add(s.id));
      if (fresh.length) play.join();
    }
  }, []);

  return {
    liveMessages, summons, meeting, setMeeting, mics, setMics,
    leftMeeting, setLeftMeeting, deadMeetings, applyMessages,
  };
}

export default useMessages;
