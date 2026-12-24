/*
 * App.jsx — the shell.
 *
 * Boots the store, keeps the roster and the meta in one place, and hands the
 * room its members. Screens never reach past the store for data.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRemoteStore, createLocalStore } from './store/index.js';
import { loadConfig, configSource, onConnectionChange } from './lib/api.js';
import { openRoomSocket } from './lib/roomSocket.js';
import { attachTtSender, dispatchTt } from './lib/ttLink.js';
import FirstLogin from './components/FirstLogin.jsx';
import Icon from './components/Icon.jsx';
import ProfileModal from './components/ProfileModal.jsx';
import { hasPickedLook, lookOf, toAvatar } from './office/look.js';
import { layOut } from './office/layout.js';
import { setSound, play, unlock } from './lib/sound.js';
import Login from './components/Login.jsx';
import { clearAttempts, liveTries, localLock, moodFromLoginError } from './lib/loginAttempts.js';
import ThreeOffice from './components/ThreeOffice.jsx';
import Board from './components/Board.jsx';
import TasksPanel from './components/TasksPanel.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import MeetingRoom from './components/MeetingRoom.jsx';
import { extractSummons } from './lib/summons.js';
import { meetingBody, endBody, extractMeeting, ROOM_NAMES, micBody, extractMics, boardBody, extractBoard } from './lib/meeting.js';
import { StartMeeting, MeetingCard } from './components/MeetingPanel.jsx';
import { createVoice } from './lib/voice.js';

/* The host goes away about once an hour. A member should see that the office is
 * reconnecting, not a dead button or a silent hang. */
// A caller waits this long for the roster, then carries on with what it has.
// The request itself keeps going, so nothing is lost and nothing is doubled.
function withinBudget(p, ms) {
  let timer;
  return Promise.race([
    p,
    new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); }),
  ]).finally(() => clearTimeout(timer));
}

function ConnBanner({ state }) {
  if (state !== 'reconnecting') return null;
  return (
    <div className="conn-banner" role="status">
      <span className="conn-dot" />
      Reconnecting to the office. The page keeps trying on its own; nothing you have done is lost.
    </div>
  );
}

export default function App() {
  const [store, setStore] = useState(null);
  // The last room we drew, kept on the device. A reload paints the office and
  // the roster from this straight away instead of waiting on the network: the
  // live read or the socket snapshot then corrects it. Stale for a moment is
  // better than a frozen page.
  const cached = useMemo(() => {
    try {
      if (!localStorage.getItem('fe.token.v1')) return null;
      // v2: a v1 cache can carry a roster drawn around a meeting that has
      // since ended, so an old one is thrown away rather than migrated
      localStorage.removeItem('fe.cache.v1');
      const raw = localStorage.getItem('fe.cache.v2');
      if (!raw) return null;
      const o = JSON.parse(raw);
      return o && o.me && Array.isArray(o.members) && o.members.length ? o : null;
    } catch {
      return null;
    }
  }, []);
  const [me, setMe] = useState(cached ? cached.me : null);
  const [members, setMembers] = useState(cached ? cached.members : []);
  const [meta, setMeta] = useState(null);
  const [booting, setBooting] = useState(!cached);
  const [authError, setAuthError] = useState('');
  // true while the host cannot be reached at all. It is not a signed-out
  // state: the room stays drawn from the device's own copy and a banner says
  // the page is reconnecting.
  const [netDown, setNetDown] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [editLook, setEditLook] = useState(null);
  const [lookBusy, setLookBusy] = useState(false);
  const [lookError, setLookError] = useState('');
  const [lookSkipped, setLookSkipped] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [callDraft, setCallDraft] = useState('');
  const [liveMessages, setLiveMessages] = useState(null);
  const [loungeId, setLoungeId] = useState('');
  // false until the room list has actually answered once: an empty room id for
  // the first second of a session is not a member without a room
  const [roomsTried, setRoomsTried] = useState(false);
  const seenSummons = useRef(null);
  const loungeRef = useRef('');
  const [summons, setSummons] = useState([]);
  const [meeting, setMeeting] = useState(null);
  const [meetDraft, setMeetDraft] = useState(null);
  const [clock, setClock] = useState(Date.now());
  const [mics, setMics] = useState({});
  const [voice, setVoice] = useState({ status: 'idle', error: '', levels: {} });
  const [usage, setUsage] = useState(null);
  const [meetError, setMeetError] = useState('');
  const [leftMeeting, setLeftMeeting] = useState('');
  // The meeting this client has actually pressed Join for. A meeting is an
  // invitation until then: no seat, no camera move, no microphone.
  const [joinedId, setJoinedId] = useState('');
  // which meeting the microphone list belongs to, so a new meeting starts from
  // everyone muted instead of inheriting the last meeting's open microphones
  const micMeeting = useRef('');
  // an invite he has waved away: the card in the panel still holds it
  const [inviteHidden, setInviteHidden] = useState('');
  /* Meeting ids the server has said are over. The room message that describes
   * a meeting outlives the meeting itself, so the next poll would otherwise
   * bring the card back a few seconds after it was dropped. */
  const deadMeetings = useRef(new Set());
  const voiceRef = useRef(null);
  const renewRef = useRef(null);
  const voiceTriedRef = useRef('');
  // which join attempt owns the voice state: an older attempt that finishes
  // late must never overwrite a newer one's result
  const voiceAttemptRef = useRef(0);
  const [unread, setUnread] = useState(0);
  // the board on the wall shows the real posts, so the shell keeps the list
  const [boardPosts, setBoardPosts] = useState([]);
  const [peerPos, setPeerPosNow] = useState({});
  // Socket deltas land every 100 ms and each one used to re-render the whole
  // page, roster and panel included, ten times a second. They are merged into
  // one update per ~180 ms instead: the glide between updates is what the eye
  // reads anyway, and the page stops doing pointless work while it moves.
  const posQueue = useRef([]);
  const posTimer = useRef(null);
  const setPeerPos = useCallback((updater) => {
    posQueue.current.push(updater);
    if (posTimer.current) return;
    posTimer.current = setTimeout(() => {
      posTimer.current = null;
      const queue = posQueue.current;
      posQueue.current = [];
      if (!queue.length) return;
      setPeerPosNow((prev) => queue.reduce((acc, fn) => fn(acc), prev));
    }, 180);
  }, []);
  // which pipe the room is coming down right now, for the connection readout
  const [link, setLink] = useState({ kind: 'connecting', at: 0, deltas: 0, why: '' });
  const linkRef = useRef(link);
  linkRef.current = link;
  const sockRef = useRef(null);
  // when the room last showed us our own row back. A socket that opens but
  // never records a member would otherwise swallow every move in silence.
  const selfSeenAt = useRef(0);
  const lastPosted = useRef({ x: NaN, z: NaN, at: 0 });
  // bumping this makes every remote figure jump to its latest target once: a
  // tab that was hidden has not been animating, and replaying the movement it
  // missed would look like a fast-forward
  const [snapNonce, setSnapNonce] = useState(0);
  // a member is drawn where the room says they are, never at their desk while
  // we wait; the desk fallback only comes on when the endpoint is not there at
  // all, so a rotated host does not leave an empty office
  // People are drawn at their own desk from the first frame and glide to the
  // room's live position when it arrives. Waiting for that first snapshot is
  // what left an empty office on screen for seconds after the app opened.
  const [peerFallback, setPeerFallback] = useState(true);
  // the backend host is replaced about once an hour; the page says so and heals
  const [conn, setConn] = useState('ok');
  const okStreak = useRef(0);
  // the top menu's height feeds every control that floats under it
  const barRef = useRef(null);
  const barRO = useRef(null);
  // a ref callback, not an effect: the bar only exists once the member is
  // through the door, so it is measured when it attaches and whenever it grows
  const watchBar = useCallback((el) => {
    if (barRO.current) { barRO.current.disconnect(); barRO.current = null; }
    barRef.current = el;
    if (!el) return;
    const write = () => {
      // offsetHeight is the laid-out height: a running scale animation must
      // not shrink the number the controls below the bar rely on
      const h = el.offsetHeight;
      document.documentElement.style.setProperty('--bar-h', `${Math.round(h)}px`);
    };
    write();
    if (typeof ResizeObserver !== 'undefined') {
      barRO.current = new ResizeObserver(write);
      barRO.current.observe(el);
    }
  }, []);
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem('fe.sound.v1') !== 'off';
    } catch {
      return true;
    }
  });
  // on a phone the map is the whole screen, so the roster starts closed and
  // opens as a sheet instead of taking half the map
  // the top menu is a drawer on a phone and stays open on a laptop
  const [menuOpen, setMenuOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 900,
  );
  // The map is the screen at every width: the roster starts out of the way and
  // the menu button opens it, on a laptop exactly as on a phone. One behaviour,
  // so the two cannot drift apart.
  const [panelHidden, setPanelHidden] = useState(true);

  // who is in the app right now: the roster only carries last_seen_at for an
  // admin, so presence is shown when the data is there and left alone when not
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  /* The team leader owns the meeting: he stands at the head and opens
   * microphones, whoever started the meeting. If the leader is not in this
   * meeting, the person who started it keeps both, so a meeting never loses
   * its lead. */
  const leaderId = useMemo(() => {
    const l = (members || []).find((m) => m && m.is_admin);
    return l ? l.id : '';
  }, [members]);
  const leadId = meeting
    ? leaderId && (meeting.people || []).includes(leaderId)
      ? leaderId
      : meeting.host
    : '';
  // only the team leader may call a meeting together
  const mayStart = !!(me && me.is_admin);
  const officeMeeting = useMemo(() => {
    if (!meeting) return null;
    // nobody is walked into a room, or shown as sitting in one, until this
    // client has pressed Join for this meeting
    if (joinedId !== meeting.id) return null;
    if (!leftMeeting || leftMeeting !== meeting.id) return { ...meeting, lead: leadId };
    return { ...meeting, lead: leadId, people: meeting.people.filter((id) => !me || id !== me.id) };
  }, [meeting, leftMeeting, me, joinedId, leadId]);

  // A member the layout cannot seat has no body on the floor: he taps, nothing
  // walks, and nobody on the team ever sees him. The layout is the same pure
  // function the room uses, so this is the same answer it would give.
  const seated = useMemo(() => {
    if (!me) return true;
    try { return !!layOut(members).seats[me.id]; } catch { return true; }
  }, [members, me]);
  const roomNotice = !me || !roomsTried
    ? ''
    : !loungeId
      ? 'Not in the team room yet'
      : !members.length || seated
        ? ''
        : 'No desk assigned';

  const presence = useMemo(() => {
    // the roster carries is_online and last_seen_at for everyone now; fall back
    // to the timestamp alone if a build only has that
    const known = members.some((m) => m.is_online !== null && m.is_online !== undefined) ||
      members.some((m) => m.last_seen_at !== undefined);
    const online = new Set();
    if (known) {
      members.forEach((m) => {
        if (m.is_online === true) {
          online.add(m.id);
          return;
        }
        if (m.is_online === false) return;
        const at = Date.parse(m.last_seen_at || '');
        if (at && clock - at < 300000) online.add(m.id);
      });
    }
    return { known, online };
  }, [members, clock]);


  /* An invitation has to reach him wherever he is looking. The meeting card
   * lives in the side panel, and on a phone that panel is shut: a call used to
   * arrive with nothing on screen at all, so the person called never got the
   * chance to press Join. This is that chance, floating over the room. */
  const invite = useMemo(() => {
    if (!meeting || !me) return null;
    if (joinedId === meeting.id) return null;
    if (leftMeeting === meeting.id) return null;
    if (inviteHidden === meeting.id) return null;
    // the host is never invited to his own meeting: he opened it, so he is in
    // it. This used to show whenever the meeting reached the page as a message
    // rather than through his own press of Start - a reload, or another client
    if (meeting.host && meeting.host === me.id) return null;
    if (meeting.people && meeting.people.length && !meeting.people.includes(me.id)) return null;
    if ((meeting.endsAt || 0) - Date.now() <= 0) return null;
    return meeting;
  }, [meeting, me, joinedId, leftMeeting, inviteHidden]);

  // the month's meeting counter, when the API offers one
  useEffect(() => {
    let alive = true;
    if (!store || !me) return undefined;
    store
      .meetingUsage()
      .then((u) => {
        if (alive && u && u.cap) setUsage(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [store, me && me.id]);

  // the team room is read every few seconds; a call in it sends both people to the meeting room
  const applyMessages = useCallback((list) => {
    const found = extractSummons(list);
    setLiveMessages(list);
    setSummons(found);
    const next = extractMeeting(list);
    const gone = next && (deadMeetings.current.has(next.id) || (next.serverId && deadMeetings.current.has(next.serverId)));
    setMeeting(gone ? null : next);
    // who may speak travels in hidden notes in the room, so every client and
    // every joiner reads the same list; the newest note for a member wins
    const live = gone ? null : next;
    if (live && micMeeting.current !== live.id) {
      micMeeting.current = live.id;
      setMics(extractMics(list, live));
    } else if (live) {
      const notes = extractMics(list, live);
      setMics((cur) => {
        let changed = false;
        const out = { ...cur };
        Object.keys(notes).forEach((id) => {
          if (out[id] !== notes[id]) {
            out[id] = notes[id];
            changed = true;
          }
        });
        return changed ? out : cur;
      });
    } else if (micMeeting.current) {
      micMeeting.current = '';
      setMics({});
    }
    setLeftMeeting((cur) => (cur && !(list || []).some((m) => /mtg:/.test(m.body || '') && (m.body || '').includes(cur)) ? '' : cur));
    if (seenSummons.current === null) {
      seenSummons.current = new Set(found.map((s) => s.id));
    } else {
      const fresh = found.filter((s) => !seenSummons.current.has(s.id));
      fresh.forEach((s) => seenSummons.current.add(s.id));
      if (fresh.length) play.join();
    }
  }, []);


  /* The board inside the meeting room. Entries are hidden notes in the team
   * room scoped to this meeting, so every client and every late joiner reads
   * the same board, and a new meeting opens empty. Only the team leader
   * writes, and the note is the record: nothing is deleted from the history. */
  const boardEntries = useMemo(() => extractBoard(liveMessages, meeting), [liveMessages, meeting]);
  const addBoardEntry = useCallback(
    async (text) => {
      const clean = String(text || '').trim();
      if (!clean || !meeting || !me || !me.is_admin) return;
      const entryId = 'b' + Date.now().toString(36);
      try {
        await store.sendMessage(loungeRef.current, boardBody(meeting.id, entryId, me.id, clean));
        const list = await store.listMessages(loungeRef.current);
        applyMessages(list);
      } catch {
        /* the reconnecting banner already says the room is offline */
      }
    },
    [meeting, me, store, applyMessages],
  );
  useEffect(() => {
    if (!store || !me) return undefined;
    let alive = true;
    let timer;
    let raf;
    let inFlight = false;
    let lastPoll = 0;
    /* A meeting reaches a page as one message in this room, so the room is
     * read on a short clock: four seconds while the tab is on screen, slower
     * in the background. Two things used to leave a member already in the room
     * without the join banner: a hidden tab was skipped outright, and a chain
     * of setTimeouts slips behind the render loop, so on a busy machine the
     * "six seconds" arrived after twenty. The clock is now checked once per
     * frame as well as on a timer, so a slow frame costs a frame, not the
     * whole interval. */
    const poll = () => {
      if (!alive || inFlight) return;
      if (Date.now() - lastPoll < 2500) return;
      lastPoll = Date.now();
      inFlight = true;
      (async () => {
        try {
          if (!loungeRef.current) {
            const rooms = await store.listRooms();
            loungeRef.current = (rooms[0] && rooms[0].id) || '';
            if (alive) setLoungeId(loungeRef.current);
          }
          if (loungeRef.current) {
            const list = await store.listMessages(loungeRef.current);
            if (alive) applyMessages(list);
          }
        } catch {
          /* the reconnecting banner already says so */
        } finally {
          inFlight = false;
          if (alive) setRoomsTried(true);
        }
      })();
    };
    const frame = () => {
      if (!alive) return;
      if (!document.hidden) poll();
      raf = requestAnimationFrame(frame);
    };
    const tick = () => {
      if (!alive) return;
      poll();
      timer = setTimeout(tick, document.hidden ? 12000 : 4000);
    };
    const wake = () => { if (!document.hidden) poll(); };
    raf = requestAnimationFrame(frame);
    tick();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      alive = false;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [store, me && me.id, applyMessages]);

  // Call opens the meeting form: the two of them, a length, a room.
  const callMember = useCallback(
    (other) => {
      if (!me || !me.is_admin) return;
      play.click();
      setMeetDraft({ people: [me, other].filter(Boolean), room: 0 });
    },
    [me],
  );

  const teamMeeting = useCallback(() => {
    play.click();
    setMeetDraft({ people: members.length ? members : [me].filter(Boolean), room: 0 });
  }, [members, me]);

  const stopVoice = useCallback(async () => {
    voiceAttemptRef.current += 1;
    if (renewRef.current) {
      clearTimeout(renewRef.current);
      renewRef.current = null;
    }
    const v = voiceRef.current;
    voiceRef.current = null;
    if (v) await v.leave();
    setVoice({ status: 'idle', error: '', levels: {} });
    setMics({});
  }, []);

  const scheduleRenew = useCallback(
    (info, serverId) => {
      if (renewRef.current) clearTimeout(renewRef.current);
      const at = Date.parse(info.expires_at || '');
      if (!at) return;
      // five minutes before the token runs out, on the same uid
    const wait = Math.max(30000, at - Date.now() - 5 * 60000);
      renewRef.current = setTimeout(async () => {
        try {
          const next = await store.startMeeting({ meeting_id: serverId });
          if (next && next.usage) setUsage(next.usage);
          if (voiceRef.current && next && next.token) {
            await voiceRef.current.renew(next.token);
            scheduleRenew(next, serverId);
          }
        } catch {
          setVoice((v) => ({ ...v, error: 'The audio token could not be renewed.' }));
        }
      }, wait);
    },
    [store],
  );

  const joinVoice = useCallback(
    async (serverId) => {
      const attempt = (voiceAttemptRef.current += 1);
      setVoice({ status: 'connecting', error: '', levels: {} });
      try {
        const info = await store.startMeeting({ meeting_id: serverId });
        if (!info || !info.token) throw new Error('No audio token came back.');
        if (info.usage) setUsage(info.usage);
        if (voiceAttemptRef.current !== attempt) return;
        const v =
          voiceRef.current ||
          createVoice({
            onLevels: (levels) => setVoice((s) => ({ ...s, levels })),
          });
        voiceRef.current = v;
        await v.join({ appId: info.app_id, channel: info.channel, token: info.token, uid: info.uid });
        if (voiceAttemptRef.current !== attempt) return;
        setVoice({ status: 'live', error: '', levels: {}, info });
        scheduleRenew(info, serverId);
      } catch (e) {
        // no audio is a soft failure: the meeting still happens
        if (voiceAttemptRef.current !== attempt) return;
        setVoice({ status: 'indicators', error: (e && e.message) || 'No audio for this meeting.', levels: {} });
      }
    },
    [store, scheduleRenew],
  );

  const startMeeting = useCallback(
    async (minutes, room) => {
      if (!meetDraft || !loungeRef.current || !me) return;
      if (!me.is_admin) return;
      const people = meetDraft.people;
      // the panel closes the moment the button is pressed: waiting on three
      // round trips left it sitting open with nothing visibly happening
      setMeetDraft(null);
      setPanelHidden(true);
      setMeetError('');
      let info = null;
      try {
        // the API takes no room, kind or length: those live in the room message
        info = await store.startMeeting({});
        if (info && info.usage) setUsage(info.usage);
      } catch (e) {
        const code = (e && e.body && e.body.code) || '';
        if (code === 'meeting_cap_reached') {
          setMeetError('The team has used all its meetings this month.');
          return;
        }
        // the API refuses a start that is not the team leader's: say it in the
        // API's own words, and do not post a meeting the server does not know
        // about, which would leave the room showing a meeting nobody can join
        if (code === 'forbidden' || (e && e.status === 403)) {
          const detail = (e && e.body && e.body.detail) || 'Only the team leader can start a meeting.';
          setMeetError(String(detail));
          return;
        }
        // agora_not_configured, a dead network or anything else: no audio, but
        // the meeting still happens with the microphones as indicators
        info = null;
      }
      const body = meetingBody(me, { people, minutes, room, serverId: info ? info.meeting_id : '' });
      const newId = (/mtg:([^|]+)/.exec(body) || [])[1] || '';
      // starting it is the press: the starter is in, everyone else is invited.
      // Set before the send, so a failed send cannot leave the starter outside
      // the meeting they just opened.
      if (newId) setJoinedId(newId);
      try {
        await store.sendMessage(loungeRef.current, body);
        const list = await store.listMessages(loungeRef.current);
        applyMessages(list);
      } catch {
        setMeetError('Could not open the meeting room.');
        return;
      }
      setMeetDraft(null);
      // the meeting is running: get the side panel out of the way so the room
      // and the meeting controls are not stacked behind it
      setPanelHidden(true);
      play.join();
      await stopVoice();
      if (info && info.token) {
        await joinVoice(info.meeting_id);
      } else {
        setVoice({ status: 'indicators', error: '', levels: {} });
      }
    },
    [meetDraft, store, me, applyMessages, stopVoice, joinVoice],
  );

  // leaving is not ending: only the host or an admin can end it for everyone
  const canEndMeeting = !!(meeting && me && (meeting.host === me.id || me.is_admin));

  const leaveMeeting = useCallback(async () => {
    if (!meeting) return;
    setLeftMeeting(meeting.id);
    await stopVoice();
    play.close();
  }, [meeting, stopVoice]);

  // A meeting ends on the clock it was given, not on the next message read:
  // if the refresh is slow or the tab was hidden, people would otherwise stay
  // seated in a room with no meeting in it.
  useEffect(() => {
    if (!meeting) return undefined;
    const left = (meeting.endsAt || 0) - Date.now();
    if (left <= 0) {
      setMeeting(null);
      return undefined;
    }
    const t = setTimeout(() => setMeeting(null), left + 250);
    return () => clearTimeout(t);
  }, [meeting]);

  /* The server has the last word on whether a meeting is still running. The
   * card comes from a message in the team room, and a message can outlive the
   * meeting it describes: a session the server closed early, or an end note
   * that never got sent, left "you are invited - Join" sitting on every screen
   * long after the meeting was gone. While a meeting is on screen, ask the
   * server; if it does not list it, drop it here, and the floating invite goes
   * with it. A failed read proves nothing and changes nothing. */
  useEffect(() => {
    if (!meeting || !store || !store.listMeetings) return undefined;
    const sid = meeting.serverId;
    if (!sid) return undefined;
    let alive = true;
    const check = async () => {
      try {
        const rows = await store.listMeetings();
        if (!alive || !Array.isArray(rows)) return;
        const stillOn = rows.some((r) => r && String(r.id || r.meeting_id || r.session_id || '') === String(sid));
        if (stillOn) return;
        deadMeetings.current.add(meeting.id);
        deadMeetings.current.add(String(sid));
        if (deadMeetings.current.size > 60) {
          deadMeetings.current.delete(deadMeetings.current.values().next().value);
        }
        setMeeting(null);
        setJoinedId('');
        setLeftMeeting('');
        setInviteHidden('');
        stopVoice();
      } catch {
        /* the room message and the clock still govern when the server is quiet */
      }
    };
    check();
    const t = setInterval(check, 10000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [meeting && meeting.id, meeting && meeting.serverId, store, stopVoice]);

  // a tab coming back into view reads the room at once, so it cannot hold a
  // meeting that ended while it was hidden
  useEffect(() => {
    const onShow = () => {
      if (document.hidden || !store || !loungeRef.current) return;
      store.listMessages(loungeRef.current).then((list) => applyMessages(list)).catch(() => {});
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [store, applyMessages]);

  // Joining is a press and only a press. Seeing a live meeting that lists you
  // no longer connects your audio or moves your figure: that is what pulled
  // people into meetings nobody had accepted.
  const rejoinMeeting = useCallback(async () => {
    if (!meeting) return;
    setJoinedId(meeting.id);
    setLeftMeeting('');
    voiceTriedRef.current = '';
    // the seat is taken now, so bring up the controls that go with it: on a
    // phone the meeting card lives in the side panel, which is shut by default
    setPanelHidden(false);
    if (meeting.serverId) await joinVoice(meeting.serverId);
    play.join();
  }, [meeting, joinVoice]);

  const joinMeeting = useCallback(async () => {
    if (!meeting) return;
    setJoinedId(meeting.id);
    setLeftMeeting('');
    voiceTriedRef.current = '';
    setInviteHidden('');
    setPanelHidden(false);
    play.join();
    if (meeting.serverId) await joinVoice(meeting.serverId);
  }, [meeting, joinVoice]);

  const endMeeting = useCallback(async () => {
    if (!meeting || !loungeRef.current) return;
    if (!canEndMeeting) {
      await leaveMeeting();
      return;
    }
    try {
      await store.sendMessage(loungeRef.current, endBody(meeting.id));
      const list = await store.listMessages(loungeRef.current);
      applyMessages(list);
      play.close();
    } catch {
      play.error();
    }
    if (meeting.serverId) {
      // only the starter or an admin may end it; a 403 here is expected
      store.endMeeting(meeting.serverId).catch(() => {});
    }
    await stopVoice();
  }, [meeting, store, applyMessages, stopVoice, canEndMeeting, leaveMeeting]);

  const toggleMic = useCallback(
    async (id) => {
      if (!meeting || !me) return;
      // the host opens and closes anybody's microphone; everyone else may only
      // set their own, and their own click never reaches anyone else's ears as
      // a change to somebody else's state
      const isHost = leadId === me.id;
      if (id !== me.id && !isHost) return;
      const open = mics[id] !== 'open';
      setMics((m) => ({ ...m, [id]: open ? 'open' : 'muted' }));
      if (id === me.id && voiceRef.current && voiceRef.current.isLive()) {
        try {
          await voiceRef.current.setMic(open);
        } catch {
          setVoice((s) => ({ ...s, status: 'indicators', error: 'The microphone was blocked.' }));
        }
      }
      // one hidden note per change, so the list survives a reload and a member
      // who joins late arrives knowing who may speak
      try {
        if (store && loungeRef.current) {
          await store.sendMessage(loungeRef.current, micBody(meeting.id, id, open));
          const list = await store.listMessages(loungeRef.current);
          applyMessages(list);
        }
      } catch {
        /* the note did not land; the next poll brings the room's own answer */
      }
    },
    [mics, me, meeting, store, applyMessages, leadId],
  );

  // remember that this session started at the door, so the look step follows
  const adopt = useCallback((m) => {
    setMe(m);
    if (m && (m.must_change_password || m.profile_completed === false)) setOnboarding(true);
  }, []);

  const boot = useCallback(async () => {
    let base = '';
    try {
      base = await loadConfig();
    } catch {
      // a config that cannot be read must not leave the page on the loading
      // screen: fall through and let the sign-in screen report the trouble
      base = '';
    }
    // an empty apiBase in config.json means same-origin (a real backend); only a
    // missing config.json falls back to the offline demo roster
    const next = base || configSource() === 'same-origin' ? createRemoteStore() : createLocalStore();
    setStore(next);
    // The team's meta is public and does not depend on who is signed in, so it
    // is asked for straight away: the department is then right the moment the
    // office appears instead of arriving a beat later as a blank line.
    const hasSession = next.hasSession();
    const metaP = hasSession ? next.meta().catch(() => null) : Promise.resolve(null);
    try {
      const m = hasSession ? await next.currentMember() : null;
      adopt(m);
      const held = !!(m && m.must_change_password);
      // Nobody signed in means there is no roster to fetch. Asking for one is a
      // 401, and a 401 must never be painted onto the sign-in card: it reads as
      // the app accusing a visitor of something before he has typed a key.
      // the roster gets two seconds to answer, and no more: a slow first answer
      // must not hold the room hostage. The read keeps running behind the drawn
      // room and the retry below fills it in the moment it lands.
      const list = !m || held ? null : await readRoster(next, { budget: 2000 });
      // the device's last known team stands in when the live read does not
      // land: a room with desks and people in it beats an empty floor
      const fallback = cached && cached.members ? cached.members : [];
      const usable = Array.isArray(list) && list.length ? list : fallback;
      setMembers((prev) => (usable.length ? usable : prev));
      // the team's meta is public and does not gate the room, so it fills in
      // behind it instead of holding the figures back
      if (m) metaP.then((mm) => { if (mm) setMeta(mm); }).catch(() => {});
      setNetDown(false);
      // the unread count rides in with the post-sign-in batch below, not on its own
    } catch (e) {
      // a token that went stale while the tab was closed is not his mistake:
      // drop it quietly and let him sign in on a clean card
      if (e && (e.status === 401 || e.status === 403)) {
        next.logout?.();
        adopt(null);
        setMembers([]);
        setMeta(null);
      } else {
        // a network failure is not an invalid session: no sign-in form, no
        // accusation, just a banner over the room and another try in a moment
        setNetDown(true);
      }
    } finally {
      setBooting(false);
    }
  }, []);

  // One roster read at a time, for the whole page. Four callers used to ask at
  // once, and behind a slow server each answer landed after the next question
  // had already gone out: a 2.5s roster took eight seconds to reach the floor.
  // Whoever asks joins the read already in flight.
  const rosterReq = useRef(null);
  const readRoster = useCallback((s, { budget = 0 } = {}) => {
    if (!s) return Promise.resolve(null);
    if (!rosterReq.current) {
      rosterReq.current = Promise.resolve()
        .then(() => s.listMembers())
        .then((list) => {
          const ok = Array.isArray(list) && list.length ? list : null;
          // the answer is applied here, not by whoever asked: a caller that
          // runs out of patience must never be the reason a roster that did
          // arrive is thrown away
          if (ok) setMembers(ok);
          return ok;
        })
        .catch(() => null)
        .finally(() => { rosterReq.current = null; });
    }
    const p = rosterReq.current;
    return budget ? withinBudget(p, budget) : p;
  }, []);

  // Everything the office needs after a sign-in, asked for in one batch and
  // never twice at once: two callers that want the same data share the request
  // instead of sending it again. Nothing here is awaited by the caller - the
  // room draws first and the data hydrates into it.
  const hydrating = useRef(null);
  const hydrate = useCallback((s = store) => {
    if (!s) return Promise.resolve();
    if (hydrating.current) return hydrating.current;
    const p = Promise.all([
      readRoster(s, { budget: 2500 }).catch(() => {}),
      s.meta().then((m) => { if (m) setMeta(m); }).catch(() => {}),
      s.boardSummary().then((x) => setUnread(x.unseen)).catch(() => {}),
    ]).finally(() => { hydrating.current = null; });
    hydrating.current = p;
    return p;
  }, [store, readRoster]);

  useEffect(() => {
    boot();
  }, [boot]);

  // An empty room on a signed-in client is not a state to sit in: while there
  // is a session and no roster, ask again every few seconds instead of waiting
  // for the once-a-minute presence refresh.
  useEffect(() => {
    if (!store || !me || members.length) return undefined;
    let alive = true;
    let tries = 0;
    const t = setInterval(async () => {
      if (!alive) return;
      tries += 1;
      const list = await readRoster(store, { budget: 2000 });
      if (alive && list) {
        setMembers(list);
        setNetDown(false);
      }
    }, Math.min(15000, 1500 * Math.min(4, tries + 1)));
    return () => { alive = false; clearInterval(t); };
  }, [store, me, members.length, readRoster]);

  // A bootstrap that failed at the network layer is retried until it lands.
  // The page never sits on a sign-in form for a member who is already signed
  // in: only the server saying the session is invalid may show that form.
  useEffect(() => {
    if (!netDown) return undefined;
    let alive = true;
    let wait = 1500;
    let timer = null;
    const tick = () => {
      if (!alive) return;
      boot();
      wait = Math.min(15000, Math.round(wait * 1.5));
      timer = setTimeout(tick, wait);
    };
    timer = setTimeout(tick, wait);
    return () => { alive = false; clearTimeout(timer); };
  }, [netDown, boot]);

  const refreshRoster = useCallback(async () => {
    if (!store) return;
    await readRoster(store, { budget: 3000 });
  }, [store, readRoster]);

  // presence goes stale in a minute: one roster read a minute, and only while
  // the tab is visible, so nobody looks online from a page they left open
  useEffect(() => {
    if (!store || !me) return undefined;
    const t = setInterval(() => {
      if (document.hidden) return;
      refreshRoster();
      setClock(Date.now());
    }, 60000);
    return () => clearInterval(t);
  }, [store, me && me.id, refreshRoster]);

  // The live room: a socket carries a snapshot on connect and small deltas
  // after that, so a step shows up in the other window at once instead of on
  // the next poll. If the socket will not open or keeps closing, the poll below
  // takes over and nothing breaks.
  useEffect(() => {
    if (!store || !me || !loungeId) return undefined;
    let alive = true;
    const applyMembers = (list, full) => {
      setPeerPos((prev) => {
        let changed = full ? Object.keys(prev).length > 0 : false;
        const next = full ? {} : { ...prev };
        list.forEach((m) => {
          const id = m && (m.member_id || m.id);
          if (!id || id === me.id) return;          // his own row never drives his own figure
          const x = Number(m.x);
          const z = Number(m.y !== undefined ? m.y : m.z);
          if (!Number.isFinite(x) || !Number.isFinite(z)) return;
          const rad = (Number.isFinite(m.heading) ? m.heading : 0) * (Math.PI / 180);
          const sceneYaw = Math.atan2(Math.sin(rad), -Math.cos(rad));
          const at = m.ts ? Date.parse(m.ts) : Date.now();
          const was = next[id];
          // a message that arrives late must never drag a member backwards
          if (was && at && was.at && at <= was.at) return;
          if (was && Math.abs(was.x - x) < 0.005 && Math.abs(was.z - z) < 0.005 && Math.abs(was.yaw - sceneYaw) < 0.01) return;
          next[id] = { x, z, yaw: sceneYaw, at };
          changed = true;
        });
        return changed ? next : prev;
      });
    };
    // the room's own word that it has us: our row in a snapshot or a delta
    const markSelfSeen = (list) => {
      if (Array.isArray(list) && list.some((m) => m && (m.member_id || m.id) === me.id)) selfSeenAt.current = Date.now();
    };
    const sock = openRoomSocket({
      roomId: loungeId,
      // table tennis rides the same socket: the game listens for its own types
      onMessage: (msg) => dispatchTt(msg),
      onOpen: () => {
        if (!alive) return;
        setLink((l) => ({ ...l, kind: 'socket', at: Date.now() }));
        // start the clock: from here the room has five seconds to show us back
        selfSeenAt.current = Date.now();
        // the room learns where he stands the moment the pipe is up, even if he
        // has not moved since the page loaded
        if (myPos.current && sockRef.current) {
          sockRef.current.send({ x: myPos.current.x, y: myPos.current.z, heading: myPos.current.heading });
        }
      },
      onClose: () => { if (alive) setLink((l) => ({ ...l, kind: 'poll' })); },
      // a socket that never opens is the one failure nobody can see. Keep its
      // close code so the panel can say why instead of just "no socket".
      onFail: (code, reason) => {
        if (!alive) return;
        const why = code ? `code ${code}${reason ? ` ${reason}` : ''}` : 'no close code';
        setLink((l) => ({ ...l, kind: 'poll', why }));
      },
      onSnapshot: (list) => {
        if (!alive) return;
        markSelfSeen(list);
        applyMembers(list, true);
        setLink((l) => ({ ...l, kind: 'socket', at: Date.now() }));
      },
      onDelta: (list) => {
        if (!alive) return;
        markSelfSeen(list);
        applyMembers(list, false);
        setLink((l) => ({ ...l, kind: 'socket', at: Date.now(), deltas: l.deltas + 1 }));
      },
      onGone: (ids) => {
        if (!alive) return;
        setPeerPos((prev) => {
          let changed = false;
          const next = { ...prev };
          (ids || []).forEach((id) => { if (next[id]) { delete next[id]; changed = true; } });
          return changed ? next : prev;
        });
        setLink((l) => ({ ...l, at: Date.now() }));
      },
    });
    sockRef.current = sock;
    // the game sends its challenge, ball and result frames through this socket
    const detachTt = attachTtSender((payload) => sock.sendJson(payload));
    return () => {
      alive = false;
      detachTt();
      sockRef.current = null;
      sock.close();
    };
  }, [store, me && me.id, loungeId]);

  /* A socket can sit on a long backoff after a phone was locked, a network
   * dropped or the API host moved, and nothing on screen would ever say so.
   * Every event that means "conditions changed" asks it to try again now, and
   * a slow watchdog covers the cases no event reports. */
  useEffect(() => {
    if (!store || !me) return undefined;
    const nudge = () => {
      if (linkRef.current.kind !== 'socket') sockRef.current?.retryNow?.();
    };
    const onVisible = () => {
      if (document.hidden) return;
      nudge();
    };
    window.addEventListener('online', nudge);
    document.addEventListener('visibilitychange', onVisible);
    const off = onConnectionChange((ok) => {
      if (ok) nudge();
    });
    const watch = setInterval(nudge, 30000);
    return () => {
      window.removeEventListener('online', nudge);
      document.removeEventListener('visibilitychange', onVisible);
      off();
      clearInterval(watch);
    };
  }, [store, me && me.id]);

  // Where people stand, shared between clients. The chat poll is 6s and the
  // roster 60s; this is its own 1.5s loop, and it stops when the tab is hidden
  // so nobody is walked around the office by a page they left open.
  useEffect(() => {
    if (!store || !me || !loungeId) return undefined;
    let alive = true;
    let timer;
    // who the room reported, and when: a member who drops out of the response
    // is only removed once their last row is older than the server's own
    // staleness window, so one missed poll does not blink anyone out
    const lastSeen = {};
    const POLL_MS = 1500;
    const pull = async () => {
      const started = Date.now();
      // the socket carries the room only while it is actually talking to us. A
      // pipe that opens and then goes quiet used to stand the poll down for
      // ever, which left every other member with no position and no name.
      const linkNow = linkRef.current;
      const socketCarries = linkNow.kind === 'socket' && Date.now() - (linkNow.at || 0) < 5000;
      if (socketCarries) {
        if (alive) timer = setTimeout(pull, POLL_MS);
        return;
      }
      if (typeof window !== 'undefined' && /[?&]trace=1/.test(location.search)) {
        window.__posDbg = window.__posDbg || { polls: 0, rows: -1, err: null, fallback: false };
      }
      if (!document.hidden) {
        try {
          const rows = await store.positions(loungeId);
          if (rows.some((r) => r.id === me.id)) selfSeenAt.current = Date.now();
          const staleMs = Math.max(3000, (Number(rows.staleAfter) || 15) * 1000);
          const now = Date.now();
          if (typeof window !== 'undefined' && window.__posDbg) { window.__posDbg.polls++; window.__posDbg.rows = rows.length; }
          // a poll that was already in flight when the socket took over must
          // not merge its rows on top of the snapshot
          if (alive && linkRef.current.kind !== 'socket') {
            setPeerPos((prev) => {
              let changed = false;
              const next = { ...prev };
              rows.forEach((r) => {
                lastSeen[r.id] = now;
                // his own row never drives his own character: his input is
                // authoritative for him, and two sources would fight per frame
                if (r.id === me.id) return;
                const yaw = (Number.isFinite(r.heading) ? r.heading : 0) * (Math.PI / 180);
                const sceneYaw = Math.atan2(Math.sin(yaw), -Math.cos(yaw));
                const at = r.at ? Date.parse(r.at) : 0;
                const was = next[r.id];
                // a row older than the one already applied is ignored, so a
                // late packet cannot drag a member backwards
                if (was && at && was.at && at <= was.at) return;
                if (was && Math.abs(was.x - r.x) < 0.005 && Math.abs(was.z - r.z) < 0.005 && Math.abs(was.yaw - sceneYaw) < 0.01) return;
                next[r.id] = { x: r.x, z: r.z, yaw: sceneYaw, at };
                changed = true;
              });
              // anyone the room has stopped reporting has left the floor: drop
              // their figure and their label instead of leaving a ghost behind
              Object.keys(next).forEach((id) => {
                const seen = lastSeen[id] || 0;
                if (now - seen <= staleMs) return;
                delete next[id];
                delete lastSeen[id];
                changed = true;
              });
              // sixteen unchanged rows cost nothing: no re-render, no re-sort
              return changed ? next : prev;
            });
          }
        } catch (e) {
          // the room cannot be read: fall back to drawing people at their desks
          if (alive) setPeerFallback(true);
          if (typeof window !== 'undefined' && window.__posDbg) window.__posDbg.err = String(e && e.message || e).slice(0, 140);
          /* a host that has not got the endpoint yet: nobody moves, nothing breaks */
        }
      }
      // a fixed start-to-start cadence: the round trip is taken out of the
      // wait, so the room refreshes every 1.5s and not every 1.5s plus latency
      if (alive) timer = setTimeout(pull, Math.max(200, POLL_MS - (Date.now() - started)));
    };
    pull();
    return () => { alive = false; clearTimeout(timer); };
  }, [store, me && me.id, loungeId]);

  // Scene yaw -> the API's heading: degrees clockwise from north, finite.
  const myPos = useRef(null);
  const toHeading = (yaw) => {
    const d = (Math.atan2(Math.sin(yaw), -Math.cos(yaw)) * 180) / Math.PI;
    return Number.isFinite(d) ? ((d % 360) + 360) % 360 : 0;
  };
  const sendPosition = useCallback((p) => {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    myPos.current = { x: p.x, z: p.z, heading: toHeading(p.yaw || 0) };
    const sock = sockRef.current;
    if (sock && sock.isOpen()) {
      sock.send({ x: myPos.current.x, y: myPos.current.z, heading: myPos.current.heading });
    }
  }, []);

  // A heartbeat every two seconds for as long as he is in the room, moving or
  // not: the room drops anyone silent for 15s, so "only while moving" would
  // make idle people vanish from everyone else's screen.
  useEffect(() => {
    if (!store || !me || !loungeId) return undefined;
    const beat = setInterval(() => {
      if (document.hidden || !myPos.current) return;
      const p = myPos.current;
      const sock = sockRef.current;
      const socketUp = !!(sock && sock.isOpen());
      // over a socket that the room is visibly recording, the POST is not
      // needed: our own row comes back in the snapshot and the deltas
      if (socketUp && Date.now() - selfSeenAt.current < 5000) return;
      if (socketUp) {
        // the pipe is up but the room has not shown us back for five seconds:
        // carry the position over the POST as well, so a socket that connects
        // and does not persist cannot swallow a member's movement. Only when
        // there is something new to say, or the room would drop him at 15s.
        const was = lastPosted.current;
        const moved = !(Math.abs(was.x - p.x) < 0.05 && Math.abs(was.z - p.z) < 0.05);
        if (!moved && Date.now() - was.at < 15000) return;
      }
      lastPosted.current = { x: p.x, z: p.z, at: Date.now() };
      store.putPosition(loungeId, p).catch(() => {});
    }, 2000);
    const leave = () => {
      try { store.clearPosition(loungeId).catch(() => {}); } catch { /* leaving anyway */ }
    };
    window.addEventListener('pagehide', leave);
    return () => {
      clearInterval(beat);
      window.removeEventListener('pagehide', leave);
    };
  }, [store, me && me.id, loungeId]);

  // A hidden tab keeps its socket open: the member is still in the app, so the
  // others must keep seeing them where they last stood. Nothing is sent while
  // hidden (a background tab is throttled anyway); the moment the tab comes
  // back one position goes out at once and the figures snap to where they now
  // are, so nobody watches a replayed walk.
  useEffect(() => {
    const onVisible = () => {
      if (document.hidden) return;
      const sock = sockRef.current;
      if (sock && sock.isOpen() && myPos.current) {
        sock.send({ x: myPos.current.x, y: myPos.current.z, heading: myPos.current.heading });
      }
      setSnapNonce((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // remember what we drew, so the next reload does not start from an empty page
  useEffect(() => {
    if (!me || !members.length) return;
    try {
      localStorage.setItem('fe.cache.v2', JSON.stringify({ me, members }));
    } catch { /* private mode: the page still works, it just boots cold */ }
  }, [me, members]);

  // the connection readout shows how long ago the room last spoke, so a stale
  // page is obvious next to a slow room
  const [connAge, setConnAge] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setConnAge(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!store) return;
    const m = await store.currentMember();
    adopt(m);
    if (m && !m.must_change_password) hydrate();
    return m;
  }, [store, refreshRoster]);

  // When the host drops out, say so and keep probing until it answers, then
  // pull the office's data again so nothing stale is left on screen.
  useEffect(() => onConnectionChange((ok) => setConn(ok ? 'ok' : 'reconnecting')), []);

  useEffect(() => {
    if (conn !== 'reconnecting') {
      okStreak.current = 0;
      return undefined;
    }
    let stopped = false;
    const tick = async () => {
      // a real call the office needs anyway: if it answers, the host is back
      if (!store) return;
      try {
        await store.meta();
      } catch {
        if (!stopped) okStreak.current = 0;
        return;
      }
      if (stopped) return;
      okStreak.current += 1;
      if (okStreak.current < 2) return;
      setConn('ok');
      refreshMe().catch(() => {});
    };
    const id = setInterval(tick, 3000);
    tick();
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [conn, store, refreshMe]);

  /* The count of wrong passwords is kept across refreshes, so closing the tab is
   * not a way to get a fresh set of tries. It decays on its own; a good password
   * clears it. See lib/loginAttempts.js. */
  const attemptsRef = useRef(liveTries());
  const [loginMood, setLoginMood] = useState(null);

  const login = async (username, password) => {
    if (localLock().locked) return;
    setSigningIn(true);
    setAuthError('');
    try {
      const out = await store.login(username, password);
      attemptsRef.current = 0;
      clearAttempts();
      setLoginMood(null);
      // the room is drawn from this member record alone: nothing is awaited
      // before it, so the office is on screen while the data is still coming
      adopt({ ...out.member, must_change_password: out.mustChangePassword || out.member.must_change_password, profile_completed: out.profileCompleted });
      if (!out.mustChangePassword) hydrate();
    } catch (e) {
      // account_locked / too_many_attempts come from the server's ladder, and
      // retry_after_seconds is how long it wants the screen to wait
      const mood = moodFromLoginError(e, attemptsRef.current);
      attemptsRef.current = mood.n;
      setLoginMood(mood);
      setAuthError(mood.kind === 'throttled' || mood.kind === 'locked' ? '' : e.message || 'That username and password did not work.');
    } finally {
      setSigningIn(false);
    }
  };

  // Changing the look happens in place, on the map: the camera goes to the
  // member, the panel opens over the office, and Save puts the camera back.
  const startLookEdit = useCallback(() => {
    if (!me) return;
    play.open();
    setLookError('');
    setEditLook(lookOf(me));
  }, [me]);

  const saveLook = async (look) => {
    const avatar = toAvatar(look);
    setLookBusy(true);
    setLookError('');
    // close the panel and give the camera back at once; the save finishes behind it
    setEditLook(null);
    try {
      await store.saveAvatar(avatar);
      refreshMe().catch(() => {});
    } catch (e) {
      setEditLook(look);
      setLookError(e.message || 'That did not save. Try again.');
    } finally {
      setLookBusy(false);
    }
  };

  const logout = () => {
    store.logout();
    setMe(null);
    setOnboarding(false);
    setLookSkipped(false);
  };

  // the board on the wall carries the newest post and the count, so it reads
  // from the same list the panel does
  // the wall is live: a post someone else writes, or a delete, lands on the
  // board and in the badge together, without him pulling to refresh. Six
  // seconds, the same cadence the chat uses, and only while the tab is visible.
  useEffect(() => {
    if (!store || !me) return undefined;
    let alive = true;
    let timer;
    const pull = async () => {
      try {
        const list = await store.listPosts();
        if (!alive) return;
        setBoardPosts(Array.isArray(list) ? list : []);
        const s = await store.boardSummary();
        if (alive && s) setUnread(s.unseen);
      } catch {
        /* the reconnecting banner already says so */
      }
      if (alive) timer = setTimeout(pull, 6000);
    };
    pull();
    return () => { alive = false; clearTimeout(timer); };
  }, [store, me && me.id]);

  // reading on the board clears the count, exactly like opening the panel did
  const markBoardRead = useCallback(() => {
    setUnread(0);
    if (store && store.markSeen) store.markSeen().catch(() => {});
  }, [store]);

  const openBoard = useCallback(() => {
    play.open();
    setBoardOpen(true);
  }, []);

  // the board pill lives over the canvas, outside React's tree, and reaches the
  // shell through a window event
  useEffect(() => {
    const handler = () => openBoard();
    window.addEventListener('hq:open-board', handler);
    // the tasks button on the map lives outside React's tree too
    // the roster panel and the tasks drawer sit in the same place, so the drawer
    // takes over instead of opening underneath it
    const openTasks = () => { setTasksOpen(true); setPanelHidden(true); };
    window.addEventListener('hq:open-tasks', openTasks);
    const closePanel = () => setPanelHidden(true);
    window.addEventListener('hq:close-panel', closePanel);
    return () => {
      window.removeEventListener('hq:open-board', handler);
      window.removeEventListener('hq:open-tasks', openTasks);
      window.removeEventListener('hq:close-panel', closePanel);
    };
  }, [openBoard]);

  useEffect(() => {
    setSound(soundOn);
    try {
      localStorage.setItem('fe.sound.v1', soundOn ? 'on' : 'off');
    } catch {
      /* a blocked storage is not worth a broken page */
    }
  }, [soundOn]);

  // audio may only start from a gesture, so the first tap or key does it
  useEffect(() => {
    const kick = () => unlock();
    window.addEventListener('pointerdown', kick, { once: true });
    window.addEventListener('keydown', kick, { once: true });
    return () => {
      window.removeEventListener('pointerdown', kick);
      window.removeEventListener('keydown', kick);
    };
  }, []);

  /* The department is the team's, not the viewer's, so it is read from the
   * team meta first (that call is public), then from his own member record,
   * and only then from the roster. A member whose boot skipped the meta used
   * to fall all the way through to the word "Team". */
  const department = useMemo(() => {
    if (meta && meta.department) return meta.department;
    if (me && me.department) return me.department;
    const first = members.find((m) => m.department);
    // No word at all is honest while the team's meta is still on its way; the
    // old placeholder read "Team" on a slow phone and looked like a wrong
    // department rather than a page that had not finished loading.
    return first ? first.department : '';
  }, [meta, members, me]);

  // A host that cannot be reached leaves the page on this screen, retrying,
  // never on a sign-in form: the member is signed in until the server says
  // otherwise.
  if (booting || (netDown && !me)) {
    return (
      <div className="boot">
        <ConnBanner state={netDown ? 'reconnecting' : conn} />
        <span>{netDown ? 'Reconnecting to the office...' : 'Loading Future Elite HQ...'}</span>
      </div>
    );
  }

  if (!me) {
    return (
      <>
        <ConnBanner state={conn} />
        <Login
          onLogin={login}
          error={authError}
          busy={signingIn}
          mood={loginMood}
          hint={store && store.kind === 'local' ? 'Demo mode: any username opens the demo room.' : ''}
        />
      </>
    );
  }

  // a new account is held at the door by the server until these are done
  const gateStep = me.must_change_password
    ? 'password'
    : me.profile_completed === false
      ? 'profile'
      : !hasPickedLook(me.avatar) && !lookSkipped && onboarding
        ? 'look'
        : null;
  if (gateStep) {
    return (
      <>
        <ConnBanner state={conn} />
        <FirstLogin store={store} me={me} step={gateStep} onDone={refreshMe} onSignOut={logout} />
      </>
    );
  }

  // there is no role field in the product: the header says who you are, not
  // what you are
  const nameLabel = String(me.display_name || '').trim();

  return (
    <div className="app">
      {/* the banner sits over a room that is already drawn, and leaves on its
          own when the host answers again */}
      <ConnBanner state={netDown ? 'reconnecting' : conn} />
      {roomNotice ? <div className="room-notice" role="status">{roomNotice}</div> : null}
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
            {!menuOpen && unread > 0 ? <span className="menu-dot" aria-hidden="true" /> : null}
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
                <span className="stat-value">{unread}</span>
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
              <button className="header-btn" onClick={startLookEdit} aria-label="My look" title="My look">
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

      <main>
        <section className="stage">
          <ThreeOffice
            members={members}
            me={me}
            department={department}
            onOpenBoard={openBoard}
            boardUnread={unread}
            boardPosts={boardPosts}
            onBoardRead={markBoardRead}
            onBoardWrite={() => setBoardOpen(true)}
            peerPos={peerPos}
            peerFallback={peerFallback}
            snapNonce={snapNonce}
            onSelfPos={sendPosition}
            editing={!!editLook}
            editLook={editLook || undefined}
            onLookChange={setEditLook}
            onSaveLook={saveLook}
            onCancelLook={() => setEditLook(null)}
            lookBusy={lookBusy}
            lookError={lookError}
            onStartLookEdit={startLookEdit}
            paused={boardOpen || adminOpen || profileOpen || tasksOpen}
            summons={summons}
            meeting={officeMeeting}
            online={presence.online}
            presenceKnown={presence.known}
            mics={mics}
            board={boardEntries}
            levels={voice.levels}
            myUid={voice.info ? voice.info.uid : null}
            voiceLive={voice.status === 'live'}
          />
        </section>

        <div
          className={'panel-scrim' + (panelHidden ? ' closed' : '')}
          onClick={() => setPanelHidden(true)}
          aria-hidden="true"
        />
        <aside className={'side-panel' + (panelHidden ? ' closed' : '')} aria-hidden={panelHidden}>
          <button
            className="panel-close"
            onClick={() => setPanelHidden(true)}
            aria-label="Close the side panel"
            title="Close the side panel"
          >
            ×
          </button>
          <div className="roster-panel">
            <h2>ROSTER{members.length ? ` · ${members.length}` : ''}</h2>
            {department ? <div className="muted small">{department}</div> : null}
            <ul>
              {members.map((m) => (
                <li key={m.id}>
                  <span className="dot" />
                  <div className="who">
                    <strong>{m.display_name}</strong>
                    <span className="muted small">
                      {presence.known && (
                        <span className={presence.online.has(m.id) ? 'live-now' : 'away'}>
                          {presence.online.has(m.id) ? 'live now' : 'offline'}
                        </span>
                      )}
                    </span>
                  </div>
                  {m.id === me.id ? (
                    <span className="you">you</span>
                  ) : (
                    mayStart && (
                      <button className="call-btn" onClick={() => callMember(m)}>
                        Call
                      </button>
                    )
                  )}
                </li>
              ))}
            </ul>
          </div>
          {meeting && (
            <MeetingCard
              meeting={meeting}
              members={members}
              me={me}
              onEnd={endMeeting}
              canEnd={canEndMeeting}
              hasLeft={!!me && leftMeeting === meeting.id}
              joined={!!meeting && joinedId === meeting.id}
              onJoin={joinMeeting}
              onRejoin={rejoinMeeting}
              mics={mics}
              board={boardEntries}
              onBoardWrite={addBoardEntry}
              canWrite={!!me && me.is_admin}
              onToggleMic={toggleMic}
              isHost={!!me && leadId === me.id}
              voice={voice}
              usage={usage}
            />
          )}
          <MeetingRoom store={store} me={me} draft={callDraft} live={liveMessages} liveRoomId={loungeId} />
          <div className="roster-panel">
            <h2>CONNECTION</h2>
            <div className="muted small">
              {link.kind === 'socket'
                ? 'socket · connected'
                : link.kind === 'connecting'
                  ? 'connecting to the room...'
                  : `poll · fallback (no socket${link.why ? `: ${link.why}` : ''})`}
            </div>
            <div className="muted small">
              {link.at
                ? `others last moved ${Math.max(0, Math.round((connAge - link.at) / 1000))}s ago`
                : 'waiting for the room'}
            </div>
            <div className="muted small">updates received: {link.deltas}</div>
          </div>
          </aside>
      </main>

      {invite && (
        <div className="meet-invite" role="alert">
          <div className="meet-invite-text">
            <strong>
              {(members.find((m) => m.id === invite.host) || {}).display_name || 'Someone'} started a meeting
            </strong>
            <span className="muted small">
              {ROOM_NAMES[invite.room] || ROOM_NAMES[0]} · press Join to take your seat
            </span>
          </div>
          <button className="meet-invite-join" onClick={joinMeeting}>
            Join
          </button>
          <button
            className="meet-invite-x"
            onClick={() => setInviteHidden(invite.id)}
            aria-label="Dismiss the invitation"
          >
            ×
          </button>
        </div>
      )}

      {tasksOpen && <TasksPanel me={me} onClose={() => setTasksOpen(false)} />}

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

      {meetDraft && (
        <StartMeeting
          draft={meetDraft}
          usage={usage}
          error={meetError}
          onCancel={() => {
            setMeetDraft(null);
            setMeetError('');
          }}
          onStart={startMeeting}
        />
      )}


      {profileOpen && (
        <ProfileModal
          store={store}
          me={me}
          onClose={() => setProfileOpen(false)}
          onChanged={refreshMe}
          onEditLook={() => {
            setProfileOpen(false);
            startLookEdit();
          }}
        />
      )}

      {adminOpen && (
        <AdminPanel store={store} me={me} onClose={() => setAdminOpen(false)} onRosterChanged={refreshRoster} />
      )}
    </div>
  );
}
