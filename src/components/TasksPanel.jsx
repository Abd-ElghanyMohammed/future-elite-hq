/*
 * TasksPanel.jsx — the tasks room.
 *
 * The four calls live in lib/tasks.js. The panel always opens: a failed read
 * says so in a plain line instead of leaving an empty screen, and a failed
 * claim or submit keeps the row where it was and says why.
 */
import { useCallback, useEffect, useState } from 'react';
import { listTasks, claimTask, submitTask, TASK_STATUS } from '../lib/tasks.js';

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
    } catch (err) {
      setError(err && err.message ? err.message : 'That did not go through');
    } finally {
      setBusy('');
    }
  };

  const live = tasks.filter((t) => t.status !== 'done');
  const mine = live.filter((t) => t.status === 'claimed' && t.assigned_to && t.assigned_to.id === myId);
  const open = live.filter((t) => t.status === 'open' || !t.assigned_to);
  const others = live.filter((t) => t.status === 'claimed' && !(t.assigned_to && t.assigned_to.id === myId));
  const waiting = live.filter((t) => t.status === 'submitted');

  const row = (t, action) => (
    <li key={t.id} className="task-row">
      <div className="task-title">{t.title}</div>
      {t.description ? <div className="task-note">{t.description}</div> : null}
      <div className="task-meta">
        <span>{who(t.created_by)} posted it</span>
        <span>{t.assigned_to ? `${who(t.assigned_to)} holds it` : 'nobody holds it'}</span>
        <span>{due(t.due_at)}</span>
        {t.status === 'submitted' ? <span>waiting for the leader</span> : null}
      </div>
      {action}
    </li>
  );

  return (
    <aside className="tasks-overlay" aria-label="Tasks">
      <div className="tasks-head">
        <strong>TASKS</strong>
        <button className="tasks-x" onClick={onClose} aria-label="Close tasks">×</button>
      </div>
      {error ? <div className="error-bar tasks-error">{error}</div> : null}
      {loading && !tasks.length ? <div className="muted small">Loading the tasks...</div> : null}
      {!loading && !error && !live.length ? <div className="muted small">Nothing open. The room is clear.</div> : null}
      {open.length ? (
        <section className="tasks-group">
          <div className="dr-label">OPEN</div>
          <ul>{open.map((t) => row(t, (
            <button className="primary task-act" disabled={busy === t.id} onClick={() => act(claimTask, t.id)}>
              {busy === t.id ? 'Claiming...' : 'Claim'}
            </button>
          )))}</ul>
        </section>
      ) : null}
      {mine.length ? (
        <section className="tasks-group">
          <div className="dr-label">YOURS</div>
          <ul>{mine.map((t) => row(t, (
            <button className="primary task-act" disabled={busy === t.id} onClick={() => act(submitTask, t.id)}>
              {busy === t.id ? 'Sending...' : 'Submit'}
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
    </aside>
  );
}
