/*
 * TasksPanel.jsx — the tasks room.
 *
 * The four calls live in lib/tasks.js. The panel always opens: a failed read
 * says so in a plain line instead of leaving an empty screen, and a failed
 * claim or submit keeps the row where it was and says why.
 */
import { useCallback, useEffect, useState } from 'react';
import { listTasks, submitTask, dueState } from '../lib/tasks.js';
import VoiceNote from './VoiceNote.jsx';

function who(person) {
  return (person && person.display_name) || 'someone';
}

function due(iso) {
  if (!iso) return 'no due date';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 'no due date';
  return `due ${new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export default function TasksPanel({ me, onClose }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  // submitting is work, not a click: a note, a file, or both, and nothing goes
  // out until there is something in it
  const [openFor, setOpenFor] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const myId = me && me.id;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listTasks();
      const list = Array.isArray(data) ? data : (data && (data.items || data.tasks)) || [];
      setTasks(list);
      setError('');
    } catch (err) {
      setTasks([]);
      setError(err && err.message ? err.message : 'Could not load the tasks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const act = async (fn, id) => {
    setBusy(id);
    setError('');
    try {
      await fn(id);
      await load();
      setOpenFor('');
      setNote('');
      setFile(null);
    } catch (err) {
      setError(err && err.message ? err.message : 'That did not go through');
    } finally {
      setBusy('');
    }
  };

  // the API's own groups: assigned (to you or to someone else), handed in, and
  // missed. There is no unassigned task and no claim step in this product.
  const live = tasks.filter((t) => t.status !== 'done');
  const mine = live.filter((t) => t.status === 'assigned' && t.assignee_id === myId);
  const others = live.filter((t) => t.status === 'assigned' && t.assignee_id !== myId);
  const waiting = live.filter((t) => t.status === 'submitted');
  const missed = live.filter((t) => t.status === 'missed');

  const row = (t, action) => {
    const when = dueState(t);
    return (
      <li key={t.id} className={'task-row' + (when === 'overdue' ? ' is-overdue' : when === 'soon' ? ' is-soon' : '')}>
        <div className="task-title">{t.title}</div>
        {t.description ? <div className="task-note">{t.description}</div> : null}
        <div className="task-meta">
          <span>{who(t.creator)} posted it</span>
          <span>{t.assignee ? `for ${who(t.assignee)}` : 'for nobody yet'}</span>
          <span>{due(t.due_at)}</span>
          {when === 'overdue' ? <span className="task-flag late">overdue</span> : null}
          {when === 'soon' ? <span className="task-flag soon">due soon</span> : null}
          {t.status === 'submitted' ? <span>waiting for the leader</span> : null}
          {t.submission_count ? <span>{t.submission_count} submission{t.submission_count > 1 ? 's' : ''}</span> : null}
        </div>
        {action}
      </li>
    );
  };

  return (
    <aside className="tasks-overlay" aria-label="Tasks">
      <div className="tasks-head">
        <strong>TASKS</strong>
        <button className="tasks-x" onClick={onClose} aria-label="Close tasks">×</button>
      </div>
      {error ? <div className="error-bar tasks-error">{error}</div> : null}
      {loading && !tasks.length ? <div className="muted small">Loading the tasks...</div> : null}
      {!loading && !error && !live.length ? <div className="muted small">Nothing open. The room is clear.</div> : null}
      {mine.length ? (
        <section className="tasks-group">
          <div className="dr-label">YOURS</div>
          <ul>{mine.map((t) => row(t, openFor === t.id ? (
            <div className="task-submit">
              <textarea
                className="task-submit-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="What did you do? (a note, a file, or both)"
                aria-label="Submission note"
                rows={2}
              />
              <div className="task-submit-row">
                <input
                  className="task-submit-file"
                  type="file"
                  onChange={(e) => setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
                  aria-label="Attach a file"
                />
                <VoiceNote
                  onRecorded={(blobFile) => setFile(blobFile)}
                  onCleared={() => setFile(null)}
                />
                <button
                  className="primary task-act"
                  disabled={busy === t.id || (!note.trim() && !file)}
                  onClick={() => act((id) => submitTask(id, { text: note.trim(), file }), t.id)}
                >
                  {busy === t.id ? 'Sending...' : 'Send it'}
                </button>
                <button className="ghost task-act" onClick={() => { setOpenFor(''); setNote(''); setFile(null); }}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button className="primary task-act" onClick={() => { setOpenFor(t.id); setNote(''); setFile(null); }}>
              Submit
            </button>
          )))}</ul>
        </section>
      ) : null}
      {others.length ? (
        <section className="tasks-group">
          <div className="dr-label">IN SOMEONE ELSE'S HANDS</div>
          <ul>{others.map((t) => row(t, null))}</ul>
        </section>
      ) : null}
      {waiting.length ? (
        <section className="tasks-group">
          <div className="dr-label">WAITING</div>
          <ul>{waiting.map((t) => row(t, null))}</ul>
        </section>
      ) : null}
      {missed.length ? (
        <section className="tasks-group">
          <div className="dr-label">MISSED</div>
          <ul>{missed.map((t) => row(t, null))}</ul>
        </section>
      ) : null}
    </aside>
  );
}
