import { useState } from 'react';

export default function Login({ onLogin, error, busy, hint }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const submit = (e) => {
    e.preventDefault();
    onLogin(username.trim(), password);
  };

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <h1>Future Elite HQ</h1>
        <p className="muted">Sign in with the username and password you were given.</p>
        <label>
          <span>USERNAME</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" />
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
        {error && <div className="error-bar">{error}</div>}
        <button className="primary wide" type="submit" disabled={busy || !username || !password}>
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
        {hint && <p className="muted small">{hint}</p>}
      </form>
    </div>
  );
}
