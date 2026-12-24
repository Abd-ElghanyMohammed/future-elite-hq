/*
 * ProfileModal.jsx — a member's own page: their character and their details.
 *
 * The character tab opens first, because that is the part people come back
 * for. Everything here is saved to the member's own account.
 */
import { useState } from 'react';

/* The server owns the username, but the field is filled in here, so the rule
 * has to be the same one or a member gets a refusal he cannot see coming.
 * Letters, numbers, dot and underscore, starting with a letter, 3 to 24. */
const USERNAME_RE = /^[a-z][a-z0-9._]{2,23}$/;

function usernameProblem(raw) {
  const u = String(raw || '').trim().toLowerCase();
  if (!u) return 'Pick a username.';
  if (u.length < 3) return 'At least 3 characters.';
  if (u.length > 24) return 'At most 24 characters.';
  if (!/^[a-z]/.test(u)) return 'Start with a letter.';
  if (/[^a-z0-9._]/.test(u)) return 'Only letters, numbers, dot and underscore.';
  if (/\.\.|__/.test(u)) return 'No doubled dot or underscore.';
  return '';
}

/* A taken username has to land on the field itself, not in a bar that fades
 * or a toast that vanishes: the member keeps everything he typed and changes
 * one thing. The API answers 409 with its own sentence ("Username 'x' is
 * already taken"), so that sentence is what he sees; the wording is only
 * replaced when the server sends none. */
function usernameRefusal(e) {
  if (!e) return '';
  const fieldMsg = fieldErrorFor(e, 'username');
  if (fieldMsg) return fieldMsg;
  const body = e.body || {};
  const detail = [body.detail, body.message, body.error].find((x) => typeof x === 'string' && x.trim());
  const text = (detail || e.message || '').trim();
  const taken = e.status === 409 || /taken|already|in use|exists|duplicate/i.test(text);
  if (!taken) return '';
  return /username|name/i.test(text) ? text : 'That username is taken. Try another one.';
}

/* A 422 from the API carries a list of field errors; pull the username one out
 * so the member is told which box is wrong instead of "the server answered 422". */
function fieldErrorFor(e, field) {
  const detail = e && e.body && e.body.detail;
  if (!Array.isArray(detail)) return '';
  const hit = detail.find((d) => {
    const loc = (d && (d.loc || d.location)) || [];
    return Array.isArray(loc) && loc.some((x) => String(x).toLowerCase().includes(field));
  });
  if (!hit) return '';
  const msg = hit.msg || hit.message;
  return typeof msg === 'string' ? msg.replace(/^Value error,\s*/i, '') : '';
}

export default function ProfileModal({ store, me, onClose, onChanged, onEditLook }) {
  const [tab, setTab] = useState('look');
  const [form, setForm] = useState({
    username: me.username || '',
    display_name: me.display_name || '',
    section: me.section || '',
    student_code: me.student_code || '',
    phone: me.phone || '',
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="My page">
      <div className="modal profile-modal">
        <div className="modal-head">
          <h2>MY PAGE</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close profile">
            ×
          </button>
        </div>
        <div className="muted small" style={{ padding: '0 16px' }}>
          {me.display_name || me.username} · @{me.username}
        </div>
        <div className="tab-row">
          <button className={`chip${tab === 'look' ? ' on' : ''}`} onClick={() => setTab('look')}>
            My character
          </button>
          <button className={`chip${tab === 'details' ? ' on' : ''}`} onClick={() => setTab('details')}>
            My details
          </button>
        </div>
        <div className="profile-body">
          {tab === 'details' ? (
            <form
              className="admin-form"
              onSubmit={(e) => {
                e.preventDefault();
                const username = form.username.trim().toLowerCase();
                const bad = usernameProblem(username);
                if (bad) {
                  setNameError(bad);
                  setNote('');
                  return;
                }
                const payload = {
                  display_name: form.display_name.trim() || null,
                  section: form.section.trim(),
                  student_code: form.student_code.trim(),
                  phone: form.phone.trim(),
                };
                // only send it when it actually changed, so a save that touches
                // nothing else cannot be read by the server as a name clash
                if (username !== String(me.username || '').toLowerCase()) payload.username = username;
                setBusy(true);
                setError('');
                setNameError('');
                setNote('');
                store
                  .updateProfile(payload)
                  .then(() => onChanged())
                  .then(() => setNote('Saved.'))
                  .catch((err) => {
                    const refusal = usernameRefusal(err);
                    if (refusal) setNameError(refusal);
                    else setError((err && err.message) || 'That did not save.');
                  })
                  .finally(() => setBusy(false));
              }}
            >
              <label>
                <span>USERNAME</span>
                <div className={`at-field${nameError ? ' bad' : ''}`}>
                  <span className="at-prefix" aria-hidden="true">@</span>
                  <input
                    value={form.username}
                    onChange={(e) => {
                      setForm({ ...form, username: e.target.value.replace(/^@+/, '').toLowerCase() });
                      setNameError('');
                    }}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    inputMode="text"
                    maxLength={24}
                    aria-invalid={!!nameError}
                    aria-describedby={nameError ? 'username-error' : 'username-hint'}
                  />
                </div>
                {nameError ? (
                  <span className="field-error" id="username-error" role="alert">{nameError}</span>
                ) : (
                  <span className="field-hint" id="username-hint">What you sign in with. 3-24 letters, numbers, dot or underscore.</span>
                )}
              </label>
              <div className="muted small">Only you and the team leader can see the code and phone.</div>
              <label>
                <span>NAME</span>
                <input value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} maxLength={80} />
              </label>
              <label>
                <span>SECTION</span>
                <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} maxLength={20} />
              </label>
              <label>
                <span>STUDENT CODE</span>
                <input value={form.student_code} onChange={(e) => setForm({ ...form, student_code: e.target.value })} maxLength={30} />
              </label>
              <label>
                <span>PHONE</span>
                <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} maxLength={30} />
              </label>
              {error && <div className="error-bar">{error}</div>}
              {note && <div className="muted small">{note}</div>}
              <button className="primary" disabled={busy || !form.section.trim() || form.student_code.trim().length < 3 || form.phone.trim().length < 6}>
                {busy ? 'Saving...' : 'Save details'}
              </button>
            </form>
          ) : (
            <div className="muted small" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              Your character is changed on the map itself, so you see it in the office while you pick.
              <button type="button" className="primary" onClick={onEditLook}>
                Change my look in the office
              </button>
            </div>
          )}
          {tab === 'look' && note && <div className="muted small">{note}</div>}
        </div>
      </div>
    </div>
  );
}
