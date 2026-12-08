/*
 * sound.js — the office's audio.
 *
 * Everything is synthesised in the browser, so the build still carries no
 * audio files: a quiet low room tone and a handful of short interface sounds. One master gain
 * controls all of it, which is what the header's Sound button drives.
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
  enabled: true,
  ready: false,
};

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

export const play = {
  step,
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
