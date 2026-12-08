/*
 * MeetingPanel.jsx — starting a meeting and the card for one that is running.
 *
 * A meeting is real in the sense that every page sees it: it lives in a message
 * in the team room. What it cannot be is a call, because the backend has no
 * audio or signalling channel, so the microphone switches are local controls
 * and the activity over a head is an indicator, not a recording of a voice.
 */
import { useEffect, useState } from 'react';
import { DURATIONS, ROOM_NAMES } from '../lib/meeting.js';

function outOfMeetings(usage) {
  if (!usage || !usage.cap) return 'Meetings this month: not available yet';
  const used = usage.used || 0;
  const cap = usage.cap;
  if (cap - used <= 0) return `Meetings this month: all ${cap} used, none left`;
  return `Meetings this month: ${used} of ${cap} used, ${cap - used} left`;
}

function noMeetingsLeft(usage) {
  return !!(usage && usage.cap && (usage.used || 0) >= usage.cap);
}

export function StartMeeting({ draft, onCancel, onStart, usage = null, error = '' }) {
  const [minutes, setMinutes] = useState(30);
  const [room, setRoom] = useState(draft.room || 0);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState('');
  // a meeting spends one of the month's slots the moment it starts, so the
  // button asks once before it does that
  const [asking, setAsking] = useState(false);
  const people = draft.people || [];
  const value = custom ? Math.max(1, Math.min(240, Number(custom) || 0)) : minutes;

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal meet-modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>START A MEETING</h2>
          <button className="icon-btn" onClick={onCancel} aria-label="Close">
            ×
          </button>
        </header>
        <div className="meet-body">
          <p className="muted small">
            {people.length === 1 ? 'Just you' : `${people.length} people`} in {ROOM_NAMES[room]}
          </p>
          <p className="muted small">
            {usage && usage.cap ? outOfMeetings(usage) : 'Meetings this month: not available yet'}
          </p>
          {error && <p className="error-bar">{error}</p>}
          <h3 className="meet-label">HOW LONG</h3>
          <div className="meet-chips">
            {DURATIONS.map((d) => (
              <button
                key={d}
                className={`chip${!custom && minutes === d ? ' on' : ''}`}
                onClick={() => {
                  setMinutes(d);
                  setCustom('');
                }}
              >
                {d} min
              </button>
            ))}
            <input
              className="meet-custom"
              inputMode="numeric"
              placeholder="other"
              value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/[^0-9]/g, ''))}
              aria-label="Minutes"
            />
          </div>
          <h3 className="meet-label">ROOM</h3>
          <div className="meet-chips">
            {ROOM_NAMES.map((r, i) => (
              <button key={r} className={`chip${room === i ? ' on' : ''}`} onClick={() => setRoom(i)}>
                {r}
              </button>
            ))}
          </div>
          <h3 className="meet-label">WHO</h3>
          <div className="meet-people">
            {people.map((p) => (
              <span key={p.id} className="meet-person">
                {p.display_name}
              </span>
            ))}
          </div>
        </div>
        <footer className="meet-foot">
          <button className="ghost-btn" onClick={onCancel}>
            Cancel
          </button>
          {noMeetingsLeft(usage) ? (
            <button className="primary" disabled>
              No meetings left this month
            </button>
          ) : (
            // one press starts the meeting: a second confirmation step left the
            // panel open with nothing obviously happening
            <button
              className="primary"
              disabled={busy || !value}
              onClick={async () => {
                setBusy(true);
                await onStart(value, room);
                setBusy(false);
              }}
            >
              {busy ? 'Starting...' : `Start · ${value || 0} min`}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

export function MeetingCard({ meeting, members, me, onEnd, onRejoin, onJoin, joined = true, canEnd = true, hasLeft = false, mics = {}, onToggleMic, isHost = false, voice = null, usage = null, board = [], onBoardWrite = null, canWrite = false }) {
  const [left, setLeft] = useState('');
  useEffect(() => {
    const tick = () => {
      const ms = meeting.endsAt - Date.now();
      if (ms <= 0) return setLeft('finishing');
      const m = Math.floor(ms / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      setLeft(m > 0 ? `${m}:${String(s).padStart(2, '0')} left` : `${s}s left`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [meeting.endsAt]);

  const byId = new Map((members || []).map((m) => [m.id, m]));
  const host = byId.get(meeting.host);
  return (
    <section className="meeting live-meet">
      <div className="meeting-head">
        <h2>IN A MEETING</h2>
        <span className="muted small">{left}</span>
      </div>
      <div className="live-meet-body">
        <div className="muted small">
          {ROOM_NAMES[meeting.room] || ROOM_NAMES[0]} · started by {host ? host.display_name : 'someone'}
        </div>
        <div className={`voice-state${joined && voice && voice.status === 'live' ? ' on' : ''}`}>
          {!joined
            ? 'You are invited. Press Join to take your seat.'
            : hasLeft
              ? 'You left this meeting'
              : voice && voice.status === 'live'
                ? 'Live audio'
                : voice && voice.status === 'connecting'
                  ? 'Connecting audio...'
                  : 'No live audio: the microphones are indicators'}
        </div>
        {voice && voice.error && <div className="muted small">{voice.error}</div>}
        {usage && usage.cap ? <div className="muted small">{outOfMeetings(usage)}</div> : null}
        {joined && (
          <div className="meet-board">
            <div className="dr-label">MEETING BOARD</div>
            {board.length === 0 && <div className="muted small">Nothing on the board yet</div>}
            {board.slice(-6).map((e) => (
              <div key={e.id} className="meet-board-row">{e.text}</div>
            ))}
            {canWrite && <BoardWrite onWrite={onBoardWrite} />}
          </div>
        )}
        {joined && <div className="meet-mics">
          {meeting.people.map((id) => {
            const m = byId.get(id);
            const open = mics[id] === 'open';
            const mine = !!(me && me.id === id);
            const maySet = isHost || mine;
            return (
              <div key={id} className={`meet-mic${open ? ' on' : ''}`}>
                <span className="meet-mic-name">
                  {m ? m.display_name : 'Someone'}
                  {me && me.id === id ? ' (you)' : ''}
                </span>
                <button
                  className={`mic-btn${open ? ' on' : ''}`}
                  onClick={() => onToggleMic && onToggleMic(id)}
                  aria-pressed={open}
                  disabled={!maySet}
                  title={
                    !maySet
                      ? 'Only the host opens other microphones'
                      : open
                        ? 'Mute this microphone'
                        : 'Open this microphone'
                  }
                >
                  <span className={`mic-dot${open ? ' on' : ''}`} />
                  {open ? 'Mic on' : 'Muted'}
                </button>
              </div>
            );
          })}
        </div>}
      </div>
      {!joined ? (
        <button className="end-meet join-meet" onClick={onJoin}>
          Join meeting
        </button>
      ) : hasLeft ? (
        <button className="end-meet rejoin" onClick={onRejoin}>
          Rejoin meeting
        </button>
      ) : (
        <button className="end-meet" onClick={onEnd}>
          {canEnd ? 'End meeting' : 'Leave meeting'}
        </button>
      )}
    </section>
  );
}


/* Only the team leader writes to the board; everyone else reads it. */
function BoardWrite({ onWrite }) {
  const [text, setText] = useState('');
  const send = () => {
    const clean = text.trim();
    if (!clean) return;
    setText('');
    if (onWrite) onWrite(clean);
  };
  return (
    <div className="meet-board-write">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
        placeholder="Write on the board"
        maxLength={240}
      />
      <button type="button" className="primary" onClick={send} disabled={!text.trim()}>
        Add
      </button>
    </div>
  );
}
