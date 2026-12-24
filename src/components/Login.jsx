/*
 * Login.jsx — the sign-in screen.
 *
 * Recovered on 14 Dec 2026 from the build that is live at
 * https://abd-elghanyMohammed.github.io/agent-office/ , by reading the shipped
 * bundle directly. The two things the night of 9-10 December fixed had been
 * patched into that bundle by hand and existed in no source file, so a rebuild
 * would have silently dropped both. They live here now:
 *
 *   1. a wrong password counts against the browser even after a refresh — the
 *      count is persisted and decays (see ../lib/loginAttempts.js)
 *   2. the wait the server asks for is shown and counted down, for a throttle
 *      ("Try again in N seconds.") and for a lock ("Account locked", mm:ss),
 *      with the form disabled until it ends
 *
 * Not recovered here, because neither is in this repo and neither is a fix: the
 * 3D greeter with its gesture animations (the live screen draws the office
 * character, which has gesture support this repo's ThreeOffice does not yet
 * have), the background photographs, the music and the four voice clips. Until
 * those come across, a build from this repo gives the plain card with the
 * correct behaviour.
 */
import { useEffect, useRef, useState } from 'react';
import { clock, localLock } from '../lib/loginAttempts.js';

/* The line under the button: how many tries this browser has used, or that the
 * account is locked. Empty for a throttle, which already has its own bar. */
function attemptLine(mood) {
  if (!mood || !mood.n) return '';
  if (mood.kind === 'locked') {
    return mood.wait ? `Locked. Try again in ${Math.ceil(mood.wait / 60)} min.` : 'Locked.';
  }
  if (mood.kind === 'throttled') return '';
  return `Attempt ${mood.n}.`;
}

export default function Login({ onLogin, error, busy, hint, mood = null }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [lock, setLock] = useState(localLock);
  const [now, setNow] = useState(Date.now());
  const [wait, setWait] = useState(null);
  const formRef = useRef(null);

  /* The local lock is not armed by this build — the server answers 429 and the
   * screen counts that down — but a lock left by an older build still reads. */
  useEffect(() => {
    setLock(localLock());
    if (!lock.locked) return undefined;
    const id = setInterval(() => setLock(localLock()), 1000);
    return () => clearInterval(id);
  }, [mood, lock.locked]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  /* The server's wait, counted down here. A throttle that is already running is
   * kept rather than restarted when the same answer arrives again. */
  useEffect(() => {
    const seconds = Number(mood && mood.wait) || 0;
    const kind = mood && mood.kind;
    if (!seconds || (kind !== 'throttled' && kind !== 'locked')) {
      setWait((w) => (w && w.kind === 'throttled' ? w : null));
      return;
    }
    setWait({ kind, until: Date.now() + seconds * 1000 });
  }, [mood]);

  const left = wait ? Math.max(0, Math.ceil((wait.until - now) / 1000)) : 0;

  useEffect(() => {
    if (wait && left <= 0) setWait(null);
  }, [wait, left]);

  const submit = (e) => {
    e.preventDefault();
    if (lock.locked || left > 0) return;
    onLogin(username.trim(), password);
  };

  const throttled = left > 0 && wait && wait.kind === 'throttled';
  const lockedByServer = left > 0 && wait && wait.kind === 'locked';

  if (lock.locked || lockedByServer) {
    return (
      <div className="login-wrap">
        <div className="login-card login-locked" ref={formRef}>
          <h1>{lockedByServer ? 'Account locked' : 'Try again shortly'}</h1>
          <p className="muted">
            {lockedByServer ? 'The server has locked this account for now.' : 'Too many wrong attempts.'}
          </p>
          <div className="login-count" role="timer">
            {clock(lockedByServer ? left * 1000 : lock.left)}
          </div>
          <p className="muted small">The sign-in form comes back on its own when the wait ends.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit} ref={formRef}>
        <h1>Future Elite HQ</h1>
        <p className="muted">Sign in with the username and password you were given.</p>
        <label>
          <span>USERNAME</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            autoComplete="username"
          />
        </label>
        <label>
          <span>PASSWORD</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {throttled ? (
          <div className="error-bar" role="timer">
            Try again in {left} seconds.
          </div>
        ) : error ? (
          <div className="error-bar">{error}</div>
        ) : null}
        <button className="primary wide" type="submit" disabled={busy || !username || !password || left > 0}>
          {busy ? 'Signing in...' : throttled ? `Try again in ${left}s` : 'Sign in'}
        </button>
        {hint && <p className="muted small">{hint}</p>}
        {attemptLine(mood) && <p className="muted small login-tries">{attemptLine(mood)}</p>}
      </form>
    </div>
  );
}
