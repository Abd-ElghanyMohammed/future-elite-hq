/*
 * sound.js — the office's audio.
 *
 * The room tone and every interface sound are synthesised in the browser. The one
 * audio file the app carries is the duel room's theme, which is served as a file
 * from public/audio/ and routed through this graph rather than played on its own
 * element, so the header's Sound button and the room's own levels all still
 * apply to it.
 *
 * One master gain controls all of it, which is what the header's Sound button
 * drives. Under it sit three buses: the room tone, the effects, and the duel
 * room's music, which is deliberately the quietest of the three.
 *
 * Browsers refuse to start audio before the user touches the page, so the
 * context is created on the first gesture and everything else waits for it.
 */

const state = {
  ctx: null,
  master: null,
  ambience: null,
  sfx: null,
  reverb: null,
  analyser: null,
  voices: [],
  music: null,
  musicEl: null,
  musicWanted: false,
  musicBlocked: false,
  enabled: true,
  ready: false,
};

/* The duel room's theme, as a file next to the bundle, never as a data URL: it
 * is 710 KB of 192 kbps mp3 and inlining it would put it in the JS bundle and
 * the parsed document. BASE_URL is './' in the build and '/' in dev, and
 * resolving against the page keeps both pointing at the file the server has. */
const MUSIC_FILE = 'audio/duel-theme.mp3';

/* 0.08 on its own bus, against 0.9 for the effects and a master of 0.8: about
 * 11 dB under the effects, which is atmosphere you can talk over rather than a
 * track competing with the shells. */
const MUSIC_GAIN = 0.08;

function now() {
  return state.ctx ? state.ctx.currentTime : 0;
}

function noiseBuffer(seconds, decay) {
  const ctx = state.ctx;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c += 1) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < len; i += 1) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
    }
  }
  return buf;
}

/* A small room, generated rather than loaded: 2.2s of decaying noise. */
function buildReverb() {
  const conv = state.ctx.createConvolver();
  conv.buffer = noiseBuffer(2.2, 2.6);
  const wet = state.ctx.createGain();
  wet.gain.value = 0.35;
  conv.connect(wet).connect(state.master);
  return conv;
}

/* Room tone: an office hush, not music. Brown noise through a low filter, a
   faint air band, and a very slow drift in both so the ear never locks on. */
function brownBuffer(seconds) {
  const ctx = state.ctx;
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c += 1) {
    const d = buf.getChannelData(c);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.2;
    }
  }
  return buf;
}

function startRoomTone() {
  const ctx = state.ctx;
  const mk = (seconds, freq, q, gain, lfoRate, lfoDepth) => {
    const src = ctx.createBufferSource();
    src.buffer = brownBuffer(seconds);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(gain, now() + 4);
    src.connect(f).connect(g).connect(state.ambience);
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = lfoRate;
    lg.gain.value = lfoDepth;
    lfo.connect(lg).connect(f.frequency);
    lfo.start();
    src.start();
    state.voices.push(src, lfo);
  };
  mk(11, 340, 0.4, 0.5, 0.031, 90);
  mk(7, 900, 0.3, 0.1, 0.053, 220);
}

function build() {
  if (state.ready) return true;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return false;
  try {
    state.ctx = new Ctor();
    state.master = state.ctx.createGain();
    state.master.gain.value = 0;
    state.analyser = state.ctx.createAnalyser();
    state.analyser.fftSize = 2048;
    state.master.connect(state.analyser).connect(state.ctx.destination);

    state.reverb = buildReverb();
    state.ambience = state.ctx.createGain();
    state.ambience.gain.value = 0.1;
    state.ambience.connect(state.master);
    state.sfx = state.ctx.createGain();
    state.sfx.gain.value = 0.9;
    state.sfx.connect(state.master);

    /* the music bus: the theme goes through this and then the master, so the
       Sound button mutes it and nothing here can outrank the effects */
    state.music = state.ctx.createGain();
    state.music.gain.value = MUSIC_GAIN;
    state.music.connect(state.master);
    wireElement();

    startRoomTone();
    state.ready = true;
    return true;
  } catch {
    return false;
  }
}

/* Called from the first pointer or key event: browsers only allow this then. */
export function unlock() {
  if (!build()) return;
  if (state.ctx.state === 'suspended') state.ctx.resume().catch(() => {});
  applyGain();
  /* a member who walked into the room before touching anything has been
     waiting for exactly this gesture */
  if (state.musicWanted && state.enabled) startMusic();
}

function applyGain() {
  if (!state.ctx) return;
  const target = state.enabled ? 0.8 : 0;
  const g = state.master.gain;
  const t = now();
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(target, t + 0.45);
}

export function setSound(on) {
  state.enabled = !!on;
  if (!state.ready) {
    if (state.enabled) unlock();
    return;
  }
  applyGain();
  if (state.enabled && state.ctx.state === 'suspended') state.ctx.resume().catch(() => {});
  /* the theme follows the same switch: muted means muted, and turning sound
     back on inside the room resumes it without restarting the phrase */
  if (!state.enabled) pauseMusic();
  else if (state.musicWanted) startMusic();
}

export function isSoundOn() {
  return state.enabled;
}

/* Short interface sounds. Each is a couple of envelopes, no samples. */
function blip(freq, ms, type = 'sine', gain = 0.05, slideTo) {
  if (!state.ready || !state.enabled) return;
  const ctx = state.ctx;
  const t = now();
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + ms / 1000);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
  osc.connect(g);
  g.connect(state.sfx);
  g.connect(state.reverb);
  osc.start(t);
  osc.stop(t + ms / 1000 + 0.05);
}

let stepFlip = 0;
function step() {
  if (!state.ready || !state.enabled) return;
  const ctx = state.ctx;
  const t = now();
  stepFlip = 1 - stepFlip;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.12, 3);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 420 + stepFlip * 90 + Math.random() * 60;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.11, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  src.connect(f).connect(g).connect(state.sfx);
  src.start(t);
  src.stop(t + 0.13);
}

/* A gunshot, synthesised: a noise crack that opens wide and closes fast, and a
 * low thump under it. No sample, so there is no file to licence and nothing to
 * fetch mid-round. Returns a stop function, so a round that ends mid-shot can
 * cut it rather than leave it ringing over the result. */
function gunshot() {
  if (!state.ready || !state.enabled) return null;
  const ctx = state.ctx;
  const t = now();
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(0.45, 1);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2600, t);
  lp.frequency.exponentialRampToValueAtTime(220, t + 0.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
  src.connect(lp).connect(g).connect(state.sfx);
  const thump = ctx.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(130, t);
  thump.frequency.exponentialRampToValueAtTime(44, t + 0.18);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(0.0001, t);
  tg.gain.exponentialRampToValueAtTime(0.34, t + 0.006);
  tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
  thump.connect(tg).connect(state.sfx);
  src.start(t);
  thump.start(t);
  src.stop(t + 0.45);
  thump.stop(t + 0.26);
  return () => {
    try { src.stop(); } catch { /* already stopped */ }
    try { thump.stop(); } catch { /* already stopped */ }
  };
}

export const play = {
  step,
  shot: gunshot,
  click: () => blip(660, 90, 'triangle', 0.05, 880),
  open: () => blip(420, 140, 'sine', 0.045, 560),
  close: () => blip(520, 120, 'sine', 0.04, 360),
  send: () => {
    blip(620, 110, 'triangle', 0.05);
    setTimeout(() => blip(900, 130, 'triangle', 0.04), 85);
  },
  join: () => {
    blip(520, 110, 'sine', 0.045);
    setTimeout(() => blip(780, 160, 'sine', 0.04), 100);
  },
  error: () => blip(200, 240, 'triangle', 0.05, 150),
};

/* ---- the duel room's theme -------------------------------------------- */

function musicElement() {
  if (state.musicEl) return state.musicEl;
  if (typeof Audio === 'undefined') return null;
  try {
    const el = new Audio();
    el.src = new URL(`${import.meta.env.BASE_URL}${MUSIC_FILE}`, window.location.href).href;
    el.loop = true;          // rendered seamless, so the join is inaudible
    /* nothing is fetched until somebody is actually in the duel room: the
     * theme is 710 KB and most visits never hear it. startMusic() turns the
     * preload back on at the moment it is wanted. */
    el.preload = 'none';
    el.volume = 1;           // the bus owns the level, not the element
    state.musicEl = el;
    return el;
  } catch {
    return null;
  }
}

/* The element must be routed through the music bus before it is ever played,
 * or it would play straight to the speakers at full volume and the Sound button
 * would not touch it. */
function wireElement() {
  const el = musicElement();
  if (!el || !state.ctx || !state.music || el.__wired) return;
  try {
    const src = state.ctx.createMediaElementSource(el);
    src.connect(state.music);
    el.__wired = true;
  } catch {
    /* a second source for one element is an error, not a reason to break the
       page: the element is already routed */
  }
}

function startMusic() {
  const el = musicElement();
  if (!el || !state.ready) return;
  wireElement();
  /* the fetch starts here and nowhere else */
  if (el.preload !== 'auto') el.preload = 'auto';
  const p = el.play();
  /* Autoplay is still refused on some browsers even after a gesture. Fail
   * silently: no throw, no unhandled rejection, and the next gesture tries
   * again rather than leaving a dead control. */
  if (p && typeof p.catch === 'function') {
    p.catch(() => {
      state.musicBlocked = true;
      el.pause();
    });
  }
}

/* Muting is a pause, not a rewind: turning the sound back on inside the room
 * picks the phrase up where it was. Only leaving the room rewinds. */
function pauseMusic() {
  const el = state.musicEl;
  if (!el) return;
  try {
    el.pause();
  } catch {
    /* nothing to stop */
  }
}

function stopMusic() {
  const el = state.musicEl;
  if (!el) return;
  try {
    el.pause();
    el.currentTime = 0;
  } catch {
    /* nothing to stop */
  }
}

/* A member walked into the duel room. Every entry starts the theme from the
 * beginning, so it never begins mid-phrase. */
export function musicEnter() {
  state.musicWanted = true;
  state.musicBlocked = false;
  const el = musicElement();
  if (el) {
    try {
      el.currentTime = 0;
    } catch {
      /* the file is not seekable yet; play() still starts it at the top */
    }
  }
  if (!state.ready || !state.enabled) return;   // waits for unlock() or the toggle
  startMusic();
}

/* And walked out: stop it and rewind, so the next entry is a clean start. */
export function musicLeave() {
  state.musicWanted = false;
  stopMusic();
}

/* What the room can show if it ever needs to say why there is no music. */
export function musicState() {
  return {
    wanted: state.musicWanted,
    blocked: state.musicBlocked,
    playing: !!(state.musicEl && !state.musicEl.paused),
    gain: state.music ? state.music.gain.value : -1,
  };
}

/* Quiet the office while the tab is in the background. */
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!state.ctx) return;
    if (document.hidden) state.ctx.suspend().catch(() => {});
    else if (state.enabled) state.ctx.resume().catch(() => {});
  });
}

/* Test hook: current output level, so a headless check can prove it is playing. */
if (typeof window !== 'undefined') {
  window.__hqSoundLevel = () => {
    if (!state.analyser) return -1;
    const buf = new Float32Array(state.analyser.fftSize);
    state.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i += 1) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  };
  window.__hqSoundState = () => ({
    ready: state.ready,
    enabled: state.enabled,
    ctx: state.ctx ? state.ctx.state : 'none',
    master: state.master ? state.master.gain.value : -1,
  });
}
