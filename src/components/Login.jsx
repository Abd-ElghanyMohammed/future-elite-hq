/*
 * Login.jsx — the sign-in screen, as designed.
 *
 * The design was built on 9-10 Dec straight into the shipped bundle and existed
 * in no source file, so a rebuild dropped it and put a plain card in its place.
 * This is that screen brought back into the source tree: the map behind it, the
 * veil, the greeter standing on the right with his own idle motion and moods,
 * the music with its Music/Muted control, the wrong-password lines with their
 * sounds, and the welcome dance.
 *
 * Where each piece comes from:
 *   - the map photographs, the music and the five voice clips are the exact
 *     bytes that shipped, pulled out of the old bundle into src/assets/login/.
 *   - the greeter is this repo's own Figure, standing in its own small canvas:
 *     the shipped one was a bundle-only component that this tree never had.
 *   - the lines under the character are ours. The shipped ones lived inside the
 *     bundle as a lookup table; the voice clips are the part he actually hears.
 *   - the behaviour is the part that was recovered on 14 Dec and must survive
 *     any rebuild: a wrong password counts against the browser even after a
 *     refresh, and the wait the server asks for is shown and counted down.
 */
import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import Figure from './Figure.jsx';
import { localLock } from '../lib/loginAttempts.js';
import { lookOf } from '../office/look.js';
import mapDesktop from '../assets/login/map-desktop.jpg';
import mapPhone from '../assets/login/map-phone.jpg';
import musicClip from '../assets/login/music.mp3';
import welcomeClip from '../assets/login/welcome.ogg';
import wrongA from '../assets/login/wrong-a.ogg';
import wrongB from '../assets/login/wrong-b.ogg';
import wrongC from '../assets/login/wrong-c.ogg';
import wrongD from '../assets/login/wrong-d.ogg';
import '../styles-login.css';

/* The mute preference outlives a reload, under the key the shipped screen used
 * so a member who muted it before stays muted now. */
const MUTE_KEY = 'fe.login.muted.v1';

const WRONG_SOUNDS = [wrongA, wrongB, wrongC, wrongD];

/* What he says when the password is wrong. The clips are the real thing; these
 * are the words on screen under him, in the order the clips play. */
const WRONG_LINES = [
  'غلط يا باشا. ركز شوية',
  'تاني؟ بص على الكيبورد قبل ما تكتب',
  'يا عم انت بتكتب بإيدك الشمال ولا ايه',
  'خلاص، خد نفس وارجع تاني',
];
const LOCKED_LINE = 'قفلنا الباب. استنى شوية وارجع';
const THROTTLE_LINE = 'استنى ثانية، السيرفر مشغول';
const WELCOME_LINE = 'أهلاً بيك يا نجم';

const GREETER = lookOf({ id: 'greeter-lobby', avatar: { gender: 'boy' } });

/* A still camera aimed at the greeter's chest, so he fills the right of the
 * frame the way the shipped screen had him. */
function Aim({ at }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.lookAt(at[0], at[1], at[2]);
    camera.updateProjectionMatrix();
  }, [camera, at]);
  return null;
}

/* The greeter himself: our own Figure, driven by a gesture name. `anim` is the
 * same shape the office passes it, so the idle breathing, the blinks and the
 * arm swing are the ones he already has. */
function Greeter({ gesture }) {
  const anim = useRef({ swing: 0, talk: 0, moving: 0, sit: 0, cycle: 0, stance: 0 });
  const root = useRef();
  useEffect(() => {
    let raf;
    const start = performance.now();
    const tick = (now) => {
      const t = (now - start) / 1000;
      const a = anim.current;
      // idle: a slow sway and a slow arm; nothing here is a loop of its own
      a.swing = 0.22 + Math.sin(t * 1.1) * 0.08;
      a.talk = 0;
      a.moving = 0;
      a.sit = 0;
      if (gesture === 'annoyed') {
        a.swing = 0.55 + Math.sin(t * 7) * 0.45;
        a.talk = 1;
      } else if (gesture === 'dance') {
        a.swing = 0.8 + Math.sin(t * 6.4) * 0.5;
        a.moving = 0.55 + Math.abs(Math.sin(t * 3.2)) * 0.45;
        a.talk = 0.4;
      } else if (gesture === 'locked') {
        a.sit = 1;
        a.swing = 0.1;
      }
      if (root.current) root.current.rotation.y = Math.sin(t * (gesture === 'dance' ? 2.4 : 0.8)) * (gesture === 'dance' ? 0.35 : 0.12);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [gesture]);
  return (
    <group ref={root} position={[0, -1.05, 0]}>
      <Figure look={GREETER} anim={anim} />
    </group>
  );
}

export default function Login({ onLogin, error, busy, hint, mood = null }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const userField = useRef(null);
  const passField = useRef(null);
  const [lock, setLock] = useState(localLock);
  const [now, setNow] = useState(Date.now());
  const [wait, setWait] = useState(null);
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
  });
  const [gesture, setGesture] = useState('idle');
  const [line, setLine] = useState('');
  const musicRef = useRef(null);
  const voiceRef = useRef(null);
  const lineTimer = useRef(null);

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

  const say = (text, ms) => {
    setLine(text);
    if (lineTimer.current) clearTimeout(lineTimer.current);
    lineTimer.current = setTimeout(() => setLine(''), ms);
  };

  /* The music. Browsers refuse to start audio before a gesture, so a refused
   * play is retried on the first touch or key, once, and never fights him. */
  useEffect(() => {
    const el = musicRef.current;
    if (!el) return undefined;
    el.volume = 0.3;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* private mode */ }
    if (muted) { el.pause(); return undefined; }
    /* started on the first touch or key, and not before: play() is what makes
     * the browser fetch the file, so calling it on mount downloads 408 KB for
     * a login screen nobody has touched - and autoplay would be refused
     * anyway on most browsers */
    const go = () => { if (el.paused) el.play().catch(() => {}); };
    window.addEventListener('pointerdown', go, { once: true });
    window.addEventListener('keydown', go, { once: true });
    return () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
  }, [muted]);

  const playVoice = (src) => {
    if (muted) return;
    try {
      if (!voiceRef.current) voiceRef.current = new Audio();
      const v = voiceRef.current;
      v.pause();
      v.currentTime = 0;
      v.src = src;
      v.play().catch(() => {});
    } catch { /* no audio is a soft failure */ }
  };

  /* The mood the shell reports becomes a face and a line: a wrong password
   * picks his clip by attempt number, a welcome makes him dance, a lock sits
   * him down. */
  useEffect(() => {
    if (!mood || !mood.kind) { setGesture('idle'); return undefined; }
    if (mood.kind === 'welcome') {
      setGesture('dance');
      say(WELCOME_LINE, 6600);
      playVoice(welcomeClip);
      const t = setTimeout(() => setGesture('idle'), 6600);
      return () => clearTimeout(t);
    }
    if (mood.kind === 'locked') { setGesture('locked'); say(LOCKED_LINE, 6000); return undefined; }
    if (mood.kind === 'throttled') { setGesture('annoyed'); say(THROTTLE_LINE, 5000); return undefined; }
    if (mood.kind === 'wrong') {
      const n = Math.min(WRONG_LINES.length, Math.max(1, Number(mood.n) || 1));
      setGesture('annoyed');
      say(WRONG_LINES[n - 1], 4200);
      playVoice(WRONG_SOUNDS[(n - 1) % WRONG_SOUNDS.length]);
      const t = setTimeout(() => setGesture('idle'), 4200);
      return () => clearTimeout(t);
    }
    setGesture('idle');
    return undefined;
  }, [mood, muted]);

  useEffect(() => () => {
    if (lineTimer.current) clearTimeout(lineTimer.current);
    if (voiceRef.current) { try { voiceRef.current.pause(); } catch { /* gone */ } }
  }, []);

  const submit = (e) => {
    e.preventDefault();
    if (lock.locked || left > 0) return;
    /* A password manager, or iOS autofill, can put the username and password in
     * the fields without React ever hearing an input event: the boxes look full
     * while this component's state is still empty. Take what the DOM actually
     * holds at the moment of the submit, so a filled form is never sent blank. */
    const typedUser = (userField.current && userField.current.value) || username;
    const typedPass = (passField.current && passField.current.value) || password;
    if (!typedUser.trim() || !typedPass) return;
    setUsername(typedUser);
    setPassword(typedPass);
    onLogin(typedUser.trim(), typedPass);
  };

  const throttled = left > 0 && wait && wait.kind === 'throttled';
  const lockedByServer = left > 0 && wait && wait.kind === 'locked';

  const card = lock.locked || lockedByServer ? (
    <div className="login-card login-locked">
      <h1>{lockedByServer ? 'Account locked' : 'Try again shortly'}</h1>
      <p className="muted">
        {lockedByServer ? 'The server has locked this account for now.' : 'Too many wrong attempts.'}
      </p>
      <p className="muted small">The sign-in form comes back on its own when the wait ends.</p>
    </div>
  ) : (
    <form className="login-card" onSubmit={submit}>
      <h1>Future Elite HQ</h1>
      <p className="muted">Sign in with the username and password you were given.</p>
      <label>
        <span>USERNAME</span>
        <input
          ref={userField}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
        />
      </label>
      <label>
        <span>PASSWORD</span>
        <input
          ref={passField}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </label>
      {throttled ? (
        <div className="error-bar">
          Too many wrong attempts. Wait a moment and try again.
        </div>
      ) : error ? (
        <div className="error-bar">{error}</div>
      ) : null}
      <button className="primary wide" type="submit" disabled={busy || left > 0}>
        {busy ? 'Signing in...' : 'Sign in'}
      </button>
      {hint && <p className="muted small">{hint}</p>}
    </form>
  );

  return (
    <div className="login-stage">
      <picture className="login-bg">
        <source media="(max-width: 620px)" srcSet={mapPhone} />
        <img src={mapDesktop} alt="" aria-hidden="true" />
      </picture>
      <div className="login-veil" aria-hidden="true" />
      <div className={`login-greeter${gesture === 'idle' ? '' : ` is-${gesture}`}`}>
        <Canvas camera={{ position: [0, 0.35, 4.2], fov: 34 }} dpr={[1, 2]}>
          <Aim at={[0, 0.05, 0]} />
          <ambientLight intensity={1.05} />
          <directionalLight position={[2.4, 3.2, 3.6]} intensity={1.15} />
          <directionalLight position={[-2.6, 1.6, -1.4]} intensity={0.35} />
          <Greeter gesture={gesture} />
        </Canvas>
        {/* the line belongs to the character, not the page: it sits on his
            shoulder, which is where the shipped screen put it */}
        {line && <div className="login-bubble" role="status">{line}</div>}
      </div>
      <div className="login-wrap login-wrap-scene">{card}</div>
      <button
        type="button"
        className={`login-mute${muted ? ' is-muted' : ''}`}
        aria-pressed={muted}
        aria-label={muted ? 'Turn the music on' : 'Mute the music'}
        title={muted ? 'Turn the music on' : 'Mute the music'}
        onClick={() => setMuted((m) => !m)}
      >
        {muted ? 'Muted' : 'Music'}
      </button>
      {/* nothing is fetched until the first gesture starts it: the track is
          408 KB and a login that is never touched should cost nothing */}
      <audio ref={musicRef} src={musicClip} loop preload="none" />
    </div>
  );
}
