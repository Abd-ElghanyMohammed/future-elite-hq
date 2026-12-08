/*
 * MeetingRoom.jsx — the room panel under the roster.
 *
 * Live app parity: a transcript, a prompt box and a Send button, with the
 * Call buttons on the roster feeding it. Here the messages are real: they come
 * from the API's rooms, so what is said survives a reload.
 */
import { useEffect, useRef, useState } from 'react';
import { cleanBody } from '../lib/summons.js';
import { cleanMeeting, isMicNote, isBoardNote } from '../lib/meeting.js';

export default function MeetingRoom({ store, me, draft, live, liveRoomId }) {
  const [rooms, setRooms] = useState([]);
  const [roomId, setRoomId] = useState('');
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await store.listRooms();
        if (!alive) return;
        setRooms(list);
        setRoomId((current) => current || (list[0] && list[0].id) || '');
      } catch (e) {
        if (alive) setError(e.message || 'Could not load the rooms.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [store]);

  useEffect(() => {
    if (!roomId) return;
    let alive = true;
    (async () => {
      try {
        const list = await store.listMessages(roomId);
        if (!alive) return;
        setMessages(list);
        setError('');
      } catch (e) {
        if (alive) setError(e.message || 'Could not load the messages.');
      }
    })();
    return () => {
      alive = false;
    };
  }, [store, roomId]);

  useEffect(() => {
    if (live && roomId && roomId === liveRoomId) setMessages(live);
  }, [live, liveRoomId, roomId]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy || !roomId) return;
    setBusy(true);
    setError('');
    try {
      const msg = await store.sendMessage(roomId, body);
      setMessages((m) => [...m, msg]);
      setText('');
    } catch (e) {
      setError(e.message || 'Could not send that.');
    } finally {
      setBusy(false);
    }
  };

  const room = rooms.find((r) => r.id === roomId);

  return (
    <section className="meeting">
      <div className="meeting-head">
        <h2>MEETING ROOM</h2>
        {rooms.length > 1 && (
          <select value={roomId} onChange={(e) => setRoomId(e.target.value)} aria-label="Room">
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.unread ? ` (${r.unread})` : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="meeting-log" ref={listRef}>
        {messages.length === 0 && !error && (
          <p className="muted small">
            Welcome to the office. Call someone to a meeting with a Call button, or just write here.
          </p>
        )}
        {messages.filter((m) => !isMicNote(m.body) && !isBoardNote(m.body)).map((m) => (
          <div key={m.id} className={`meeting-msg${me && m.author && m.author.id === me.id ? ' mine' : ''}`}>
            <strong>{m.author ? m.author.display_name : 'Someone'}</strong>
            <span>{cleanMeeting(cleanBody(m.body))}</span>
          </div>
        ))}
        {error && <p className="error-bar">{error}</p>}
      </div>

      <div className="meeting-composer">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send();
          }}
          placeholder={draft || 'Try: "call the security analyst" — then just talk'}
          aria-label="Message the room"
        />
        <button className="primary" onClick={send} disabled={!text.trim() || busy}>
          {busy ? 'Sending...' : 'Send'}
        </button>
      </div>
      {room && <div className="muted small meeting-foot">{room.kind === 'direct' ? 'Direct room' : 'Team room'}</div>}
    </section>
  );
}
