/*
 * DeskComputer.jsx — the screen on the desk, seen from the chair.
 *
 * He asked for the tasks to live on the desk computer rather than in a panel
 * that floats over the office: sit down, and the screen in front of you is the
 * tasks room. This is that screen. It is a frame around the tasks room that
 * already exists - the same TasksPanel, the same lib/tasks.js calls - so there
 * is one tasks API and one set of rules, not a second copy for the monitor.
 *
 * The leader posts a task from here: what it is, who it is for and when it is
 * due, all on the screen. A task is always for someone, which is why the
 * assignee is a required choice and not a text field.
 */
import { useMemo, useState } from 'react';
import TasksPanel from './TasksPanel.jsx';
import { createTask } from '../lib/tasks.js';

export default function DeskComputer({ me, members, onClose }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  // the panel loads once when it mounts, so a new task is shown by mounting it
  // again rather than by keeping a second copy of the list here
  const [round, setRound] = useState(0);
  const leader = !!(me && me.is_admin);

  const people = useMemo(
    () => (members || []).filter((m) => m && m.id).slice().sort((a, b) => String(a.display_name || '').localeCompare(String(b.display_name || ''))),
    [members],
  );

  const post = async (e) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || !assignee || busy) return;
    setBusy(true);
    setNote('');
    try {
      await createTask({ title: clean, description: description.trim() || null, due_at: dueAt || null, assignee_id: assignee });
      setTitle('');
      setDescription('');
      setAssignee('');
      setDueAt('');
      setRound((n) => n + 1);
      setNote('Posted. It is on the list below.');
    } catch (err) {
      setNote(err && err.message ? err.message : 'The task was not posted');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="desk-screen" role="dialog" aria-label="Your desk computer">
      <div className="desk-screen-head">
        <span className="desk-screen-title">YOUR DESK</span>
        <button type="button" className="ghost" onClick={onClose} aria-label="Close the screen">×</button>
      </div>

      {leader && (
        <form className="desk-screen-new" onSubmit={post}>
          <input
            className="desk-screen-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What needs doing"
            aria-label="Task title"
          />
          <input
            className="desk-screen-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Details (optional)"
            aria-label="Task details"
          />
          <select
            className="desk-screen-input desk-screen-who"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            aria-label="Who it is for"
          >
            <option value="">Who is it for?</option>
            {people.map((m) => (
              <option key={m.id} value={m.id}>{m.display_name || m.username || m.id}</option>
            ))}
          </select>
          <input
            className="desk-screen-input desk-screen-due"
            type="date"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            aria-label="Due date"
          />
          <button type="submit" className="primary" disabled={busy || !title.trim() || !assignee}>
            {busy ? 'Posting…' : 'Post task'}
          </button>
          {note ? <span className="muted small desk-screen-note">{note}</span> : null}
        </form>
      )}

      <div className="desk-screen-body">
        <TasksPanel key={round} me={me} onClose={onClose} />
      </div>
    </div>
  );
}
