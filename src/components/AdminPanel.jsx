/*
 * AdminPanel.jsx — the leader's controls.
 *
 * A created or reset password is shown exactly once, here, and there is no way
 * to see it again afterwards: the server only ever returns it at that moment.
 * Removing a member calls the API and reports failure out loud.
 */
import { useEffect, useState } from 'react';

export default function AdminPanel({ store, me, onClose, onRosterChanged }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState(null); // { name, password, kind }
  const [form, setForm] = useState({ display_name: '', username: '', role: '', section: '' });
  const [pendingRemove, setPendingRemove] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await store.listMembers();
      setMembers(list);
    } catch (e) {
      setError(e.message || 'Could not load the roster.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!form.display_name.trim() || !form.username.trim()) {
      setError('A display name and a username are required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const out = await store.addMember({
        display_name: form.display_name.trim(),
        username: form.username.trim().toLowerCase(),
        role: form.role.trim() || undefined,
        section: form.section.trim() || undefined,
      });
      setSecret({ name: out.member.display_name, password: out.password, kind: 'created' });
      setForm({ display_name: '', username: '', role: '', section: '' });
      await load();
      onRosterChanged && onRosterChanged();
    } catch (err) {
      setError(err.message || 'Could not create that member.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (member) => {
    setBusy(true);
    setError('');
    try {
      await store.deleteMember(member.id);
      setPendingRemove(null);
      setMembers((list) => list.filter((m) => m.id !== member.id));
      onRosterChanged && onRosterChanged();
    } catch (err) {
      // the important part: a failed delete is never silent
      setError(err.message || `Could not remove ${member.display_name}.`);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (member) => {
    setBusy(true);
    setError('');
    try {
      const out = await store.resetPassword(member.id);
      setSecret({ name: out.member.display_name, password: out.password, kind: 'reset' });
    } catch (err) {
      setError(err.message || 'Could not reset that password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal admin-modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>ADMIN</h2>
          <span className="muted">{members.length} members</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close admin">
            ×
          </button>
        </header>

        <div className="admin-body">
          <form className="admin-form" onSubmit={create}>
            <h3>ADD A MEMBER</h3>
            <div className="field-grid">
              <label>
                <span>DISPLAY NAME</span>
                <input
                  value={form.display_name}
                  onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                  placeholder="e.g. Sara Nabil"
                />
              </label>
              <label>
                <span>USERNAME</span>
                <input
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="e.g. sara"
                  autoCapitalize="none"
                />
              </label>
              <label>
                <span>ROLE (OPTIONAL)</span>
                <input
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  placeholder="e.g. Marketing Lead"
                />
              </label>
              <label>
                <span>SECTION (OPTIONAL)</span>
                <input
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                  placeholder="e.g. Analysis"
                />
              </label>
            </div>
            <div className="admin-form-foot">
              <button className="primary" type="submit" disabled={busy}>
                Create member
              </button>
              <span className="muted small">The password is generated by the server and shown once.</span>
            </div>
          </form>

          {error && <div className="error-bar">{error}</div>}

          <h3>ROSTER</h3>
          {loading && <div className="muted">Loading the roster...</div>}
          <ul className="admin-roster">
            {members.map((m) => (
              <li key={m.id}>
                <div className="roster-name">
                  <strong>{m.display_name}</strong>
                  <span className="muted small">
                    @{m.username}
                    {m.role ? ` · ${m.role}` : ''}
                    {m.is_admin ? ' · admin' : ''}
                  </span>
                </div>
                <div className="roster-actions">
                  <button className="ghost" onClick={() => reset(m)} disabled={busy}>
                    Reset password
                  </button>
                  {pendingRemove === m.id ? (
                    <>
                      <button className="danger" onClick={() => remove(m)} disabled={busy}>
                        Confirm remove
                      </button>
                      <button className="ghost" onClick={() => setPendingRemove(null)} disabled={busy}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      className="danger-ghost"
                      onClick={() => setPendingRemove(m.id)}
                      disabled={busy || (me && m.id === me.id)}
                      title={me && m.id === me.id ? 'You cannot remove yourself' : 'Remove this member'}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>

        {secret && (
          <div className="secret-overlay" onClick={() => setSecret(null)}>
            <div className="secret-card" onClick={(e) => e.stopPropagation()}>
              <h3>{secret.kind === 'created' ? 'Member created' : 'Password reset'}</h3>
              <p className="muted">
                Give this to {secret.name}. It is shown once and cannot be looked up again.
              </p>
              <code className="secret-code">{secret.password}</code>
              <div className="secret-foot">
                <button className="primary" onClick={() => setSecret(null)}>
                  I have written it down
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
