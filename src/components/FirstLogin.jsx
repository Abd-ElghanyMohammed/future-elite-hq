/*
 * FirstLogin.jsx — what a new member sees before the office opens.
 *
 * The server holds a new account at the door until three things are done, in
 * this order: set your own password, fill in your profile, choose your look.
 */
import { useState } from 'react';
import DressingRoom from './DressingRoom.jsx';

const MIN_PASSWORD = 10;

export default function FirstLogin({ store, me, step, onDone, onSignOut }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [profile, setProfile] = useState({
    display_name: me.display_name || '',
    section: me.section || '',
    student_code: me.student_code || '',
    phone: me.phone || '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await onDone();
    } catch (e) {
      setError(e.message || 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const titles = { password: 'Choose your own password', profile: 'Tell the team who you are', look: 'Choose your look' };
  const subtitles = {
    password: 'The password you were given works once. Pick one only you know.',
    profile: 'This stays private. Only you and the team leader can see it.',
    look: 'This is how you show up in the office.',
  };
  const stepNo = { password: 1, profile: 2, look: 3 }[step];

  return (
    <div className="login-wrap">
      <div className={`login-card first-login${step === 'look' ? ' wide' : ''}`}>
        <div className="muted small">Step {stepNo} of 3</div>
        <h1>{titles[step]}</h1>
        <p className="muted">{subtitles[step]}</p>

        {step === 'password' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (next.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
              if (next !== again) return setError('The two new passwords do not match.');
              if (next === current) return setError('Pick a password different from the one you were given.');
              run(() => store.changePassword(current, next));
            }}
          >
            <label>
              <span className="label">Password you were given</span>
              <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </label>
            <label>
              <span className="label">New password</span>
              <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            </label>
            <label>
              <span className="label">New password again</span>
              <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            </label>
            {error && <div className="error-bar">{error}</div>}
            <button className="primary wide" disabled={busy || !current || !next || !again}>
              {busy ? 'Saving...' : 'Save password'}
            </button>
          </form>
        )}

        {step === 'profile' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(() =>
                store.updateProfile({
                  display_name: profile.display_name.trim() || null,
                  section: profile.section.trim(),
                  student_code: profile.student_code.trim(),
                  phone: profile.phone.trim(),
                }),
              );
            }}
          >
            <label>
              <span className="label">Your name</span>
              <input value={profile.display_name} onChange={(e) => setProfile({ ...profile, display_name: e.target.value })} maxLength={80} />
            </label>
            <label>
              <span className="label">Section</span>
              <input value={profile.section} onChange={(e) => setProfile({ ...profile, section: e.target.value })} maxLength={20} />
            </label>
            <label>
              <span className="label">Student code</span>
              <input value={profile.student_code} onChange={(e) => setProfile({ ...profile, student_code: e.target.value })} maxLength={30} />
            </label>
            <label>
              <span className="label">Phone</span>
              <input type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} maxLength={30} />
            </label>
            {error && <div className="error-bar">{error}</div>}
            <button
              className="primary wide"
              disabled={busy || profile.section.trim().length < 1 || profile.student_code.trim().length < 3 || profile.phone.trim().length < 6}
            >
              {busy ? 'Saving...' : 'Continue'}
            </button>
          </form>
        )}

        {step === 'look' && (
          <DressingRoom member={me} busy={busy} error={error} saveLabel="Enter the office" onSave={(look) => run(() => store.saveAvatar(look))} />
        )}

        <button type="button" className="link-btn" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
