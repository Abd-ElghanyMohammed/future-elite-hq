/*
 * DeskComputer.jsx — the screen on the desk, seen from the chair.
 *
 * He asked for the tasks to live on the desk computer rather than in a panel
 * that floats over the office: sit down, and the screen in front of you is the
 * tasks room. This is that screen. It is a frame around the tasks room that
 * already exists - the same TasksPanel, the same lib/tasks.js calls - so there
 * is one tasks API and one set of rules, not a second copy for the monitor.
 *
 * The leader gets a line to post a task from here; everyone else sees the list
 * they already have, with what is theirs to submit and what is nearly due.
 */
import { useState } from 'react';
import TasksPanel from './TasksPanel.jsx';
import { createTask } from '../lib/tasks.js';

export default function DeskComputer({ me, onClose }) {
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  // the panel loads once when it mounts, so a new task is shown by mounting it
  // again rather than by keeping a second copy of the list here
  const [round, setRound] = useState(0);
  const leader = !!(me && me.is_admin);

  const post = async (e) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || busy) return;
    setBusy(true);
    setNote('');
    try {
      await createTask({ title: clean, description: '', due_at: dueAt || null });
      setTitle('');
      setDueAt('');
      setRound((n) => n + 1);
      setNote('Posted to the board.');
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
            placeholder="Post a task for the team"
            aria-label="Task title"
          />
          <input
            className="desk-screen-input desk-screen-due"
            type="date"
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            aria-label="Due date"
          />
          <button type="submit" className="primary" disabled={busy || !title.trim()}>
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
