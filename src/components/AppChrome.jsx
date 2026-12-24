/*
 * AppChrome.jsx — the bar across the top of the office.
 *
 * The title, who is signed in, the counters, the menu, and the buttons that
 * open the board, the tasks, the look editor, the profile and the admin panel.
 * It owns nothing: it shows what the shell knows and calls back when something
 * is pressed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRemoteStore, createLocalStore } from '../store/index.js';
import { loadConfig, configSource, onConnectionChange } from '../lib/api.js';
import { openRoomSocket } from '../lib/roomSocket.js';
import { attachTtSender, dispatchTt } from '../lib/ttLink.js';
import { useBoard } from '../app/useBoard.js';
import { useVoice } from '../app/useVoice.js';
import { useLookEditor } from '../app/useLookEditor.js';
import FirstLogin from '../components/FirstLogin.jsx';
import Icon from '../components/Icon.jsx';
import ProfileModal from '../components/ProfileModal.jsx';
import { hasPickedLook, lookOf, toAvatar } from '../office/look.js';
import { layOut } from '../office/layout.js';
import { setSound, play, unlock } from '../lib/sound.js';
import Login from '../components/Login.jsx';
import { clearAttempts, liveTries, localLock, moodFromLoginError } from '../lib/loginAttempts.js';
import ThreeOffice from '../components/ThreeOffice.jsx';
import Board from '../components/Board.jsx';
import TasksPanel from '../components/TasksPanel.jsx';
import AdminPanel from '../components/AdminPanel.jsx';
import MeetingRoom from '../components/MeetingRoom.jsx';
import { extractSummons } from '../lib/summons.js';
import { meetingBody, endBody, extractMeeting, ROOM_NAMES, micBody, extractMics, boardBody, extractBoard } from '../lib/meeting.js';
import { StartMeeting, MeetingCard } from '../components/MeetingPanel.jsx';
import { createVoice } from '../lib/voice.js';

export default function AppChrome({
  board,
  department,
  logout,
  look,
  me,
  members,
  menuOpen,
  nameLabel,
  openBoard,
  panelHidden,
  setAdminOpen,
  setMenuOpen,
  setPanelHidden,
  setProfileOpen,
  setSoundOn,
  soundOn,
  store,
  watchBar,
}) {
  return (
        <header className={'glass-bar' + (menuOpen ? ' is-open' : '')} ref={watchBar}>
          <span className="bar-sheen" aria-hidden="true" />
          <div className="bar-row bar-head">
            <button
              className="menu-toggle"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? 'Close the menu' : 'Open the menu'}
              aria-expanded={menuOpen}
              title={menuOpen ? 'Close the menu' : 'Open the menu'}
            >
              <Icon name={menuOpen ? 'close' : 'menu'} size={20} />
              {!menuOpen && board.unread > 0 ? <span className="menu-dot" aria-hidden="true" /> : null}
            </button>
            <h1>Future Elite HQ</h1>
            <span className="badge">{store && store.kind === 'local' ? 'offline brain' : 'live'}</span>
            <span className="badge role-badge">
              <span className="role-key">you are</span>
              <b>{nameLabel || 'signed in'}</b>
            </span>
          </div>
          <div className="bar-drawer">
            <div className="bar-drawer-inner">
              <div className="bar-row bar-stats">
                <div className="stat">
                  <span className="stat-label">Team</span>
                  <span className="stat-value">{members.length}</span>
                </div>
                <div className="stat">
                  <span className="stat-label">Unread</span>
                  <span className="stat-value">{board.unread}</span>
                </div>
                <div className="stat stat-wide">
                  <span className="stat-label">Department</span>
                  <span className="stat-value">{department || '—'}</span>
                </div>
              </div>
              <div className="bar-row bar-actions">
                {me.is_admin && (
                  <button className="header-btn" onClick={() => { play.open(); setAdminOpen(true); }} aria-label="Admin" title="Admin">
                    <Icon name="admin" />
                    <span className="btn-label">Admin</span>
                  </button>
                )}
                <button
                  className="header-btn"
                  onClick={() => setSoundOn((v) => !v)}
                  aria-label={soundOn ? 'Turn the office sound off' : 'Turn the office sound on'}
                  title={soundOn ? 'Turn the office sound off' : 'Turn the office sound on'}
                  aria-pressed={soundOn}
                >
                  <Icon name={soundOn ? 'sound' : 'mute'} />
                  <span className="btn-label">{soundOn ? 'Sound' : 'Muted'}</span>
                </button>
                <button
                  className="header-btn"
                  onClick={() => setPanelHidden((v) => !v)}
                  aria-label={panelHidden ? 'Show the side panel' : 'Hide the side panel'}
                  title={panelHidden ? 'Show the side panel' : 'Hide the side panel'}
                >
                  <Icon name="panel" />
                  <span className="btn-label">Panel</span>
                </button>
                <button className="header-btn" onClick={openBoard} aria-label="Team board" title="Team board">
                  <Icon name="board" />
                  <span className="btn-label">Board</span>
                </button>
                <button className="header-btn" onClick={look.startLookEdit} aria-label="My look" title="My look">
                  <Icon name="look" />
                  <span className="btn-label">Look</span>
                </button>
                <button className="header-btn" onClick={() => { play.open(); setProfileOpen(true); }} aria-label="Profile" title="Profile">
                  <Icon name="profile" />
                  <span className="btn-label">Profile</span>
                </button>
                <button className="header-btn" onClick={logout} aria-label="Sign out" title="Sign out">
                  <Icon name="signout" />
                  <span className="btn-label">Sign out</span>
                </button>
              </div>
            </div>
          </div>
        </header>
  );
}
