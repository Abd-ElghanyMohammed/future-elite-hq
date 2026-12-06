/*
 * App.jsx — the shell.
 *
 * Boots the store, keeps the roster and the meta in one place, and hands the
 * room its members. Screens never reach past the store for data.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRemoteStore, createLocalStore } from './store/index.js';
import { loadConfig } from './lib/api.js';
import { setSound, play } from './lib/sound.js';
import Login from './components/Login.jsx';
import ThreeOffice from './components/ThreeOffice.jsx';
import Board from './components/Board.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import MeetingRoom from './components/MeetingRoom.jsx';
import Settings from './components/Settings.jsx';

export default function App() {
  const [store, setStore] = useState(null);
  const [me, setMe] = useState(null);
  const [members, setMembers] = useState([]);
  const [meta, setMeta] = useState(null);
  const [booting, setBooting] = useState(true);
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [callDraft, setCallDraft] = useState('');
  const [unread, setUnread] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const [panelHidden, setPanelHidden] = useState(false);

  const boot = useCallback(async () => {
    const base = await loadConfig();
    const next = base ? createRemoteStore() : createLocalStore();
    setStore(next);
    try {
      const m = next.hasSession() ? await next.currentMember() : null;
      setMe(m);
      const [list, m2] = await Promise.all([next.listMembers(), next.meta().catch(() => null)]);
      setMembers(list);
      setMeta(m2);
      if (m) next.boardSummary().then((s) => setUnread(s.unseen)).catch(() => {});
    } catch (e) {
      setAuthError(e.message || 'Could not load the team.');
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    boot();
  }, [boot]);

  const refreshRoster = useCallback(async () => {
    if (!store) return;
    try {
      setMembers(await store.listMembers());
    } catch {
      /* the panel already shows the error */
    }
  }, [store]);

  const login = async (username, password) => {
    setSigningIn(true);
    setAuthError('');
    try {
      const out = await store.login(username, password);
      setMe(out.member);
      await refreshRoster();
      store.boardSummary().then((s) => setUnread(s.unseen)).catch(() => {});
    } catch (e) {
      setAuthError(e.message || 'That username and password did not work.');
    } finally {
      setSigningIn(false);
    }
  };

  const logout = () => {
    store.logout();
    setMe(null);
  };

  const openBoard = useCallback(() => {
    play.open();
    setBoardOpen(true);
  }, []);

  // the board pill lives over the canvas, outside React's tree, and reaches the
  // shell through a window event
  useEffect(() => {
    const handler = () => openBoard();
    window.addEventListener('hq:open-board', handler);
    return () => window.removeEventListener('hq:open-board', handler);
  }, [openBoard]);

  useEffect(() => {
    setSound(soundOn);
  }, [soundOn]);

  const department = useMemo(() => {
    if (meta && meta.department) return meta.department;
    const first = members.find((m) => m.department);
    return first ? first.department : 'Team';
  }, [meta, members]);

  if (booting) {
    return (
      <div className="boot">
        <span>Loading Future Elite HQ...</span>
      </div>
    );
  }

  if (!me) {
    return (
      <Login
        onLogin={login}
        error={authError}
        busy={signingIn}
        hint={store && store.kind === 'local' ? 'Demo mode: any username opens the demo room.' : ''}
      />
    );
  }

  return (
    <div className="app">
      <header>
        <h1>Future Elite HQ</h1>
        <span className="badge">{store.kind === 'local' ? 'offline brain' : 'live'}</span>
        <span className="badge">
          you are the {me.role || 'member'}: {me.display_name}
        </span>
        {me.is_admin && (
          <button className="header-btn" onClick={() => setAdminOpen(true)}>
            Admin
          </button>
        )}
        <button className="header-btn" onClick={() => setSoundOn((v) => !v)}>
          {soundOn ? 'Sound on' : 'Sound off'}
        </button>
        <button className="header-btn" onClick={() => setPanelHidden((v) => !v)}>
          {panelHidden ? 'Show panel' : 'Hide panel'}
        </button>
        <button className="header-btn" onClick={openBoard}>
          Board
        </button>
        <button className="header-btn" onClick={() => setSettingsOpen(true)}>
          ⚙ Settings
        </button>
        <button className="header-btn" onClick={logout}>
          Sign out
        </button>
      </header>

      <main>
        <section className="stage">
          <div className="stat-strip">
            <div className="stat">
              <span className="stat-label">TEAM</span>
              <span className="stat-value">{members.length}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Unread</span>
              <span className="stat-value">{unread}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Department</span>
              <span className="stat-value">{department}</span>
            </div>
          </div>

          <ThreeOffice
            members={members}
            me={me}
            department={department}
            onOpenBoard={openBoard}
            boardUnread={unread}
          />
        </section>

        {!panelHidden && (
          <aside className="side-panel">
          <div className="roster-panel">
            <h2>ROSTER</h2>
            <div className="muted small">{department}</div>
            <ul>
              {members.map((m) => (
                <li key={m.id}>
                  <span className="dot" />
                  <div className="who">
                    <strong>{m.display_name}</strong>
                    <span className="muted small">{m.role || 'Member'}</span>
                  </div>
                  {m.id === me.id ? (
                    <span className="you">you</span>
                  ) : (
                    <button className="call-btn" onClick={() => setCallDraft(`call the ${(m.role || 'member').toLowerCase()}`)}>
                      Call
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <MeetingRoom store={store} me={me} draft={callDraft} />
          </aside>
        )}
      </main>

      {boardOpen && (
        <Board
          store={store}
          me={me}
          emojis={(meta && meta.emojis) || ['🔥', '👏', '😂', '🎯', '👍']}
          maxLength={(meta && meta.max_post_length) || 2000}
          onClose={() => setBoardOpen(false)}
          onUnreadChange={setUnread}
        />
      )}

      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}

      {adminOpen && (
        <AdminPanel store={store} me={me} onClose={() => setAdminOpen(false)} onRosterChanged={refreshRoster} />
      )}
    </div>
  );
}
