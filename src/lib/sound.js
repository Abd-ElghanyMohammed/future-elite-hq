/* Small UI sounds, synthesised so the build carries no audio files. */
let ctx = null;
let enabled = true;

export function setSound(on) {
  enabled = on;
}

function tone(freq, ms, type = 'sine', gain = 0.05) {
  if (!enabled) return;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    osc.connect(g).connect(ctx.destination);
    const now = ctx.currentTime;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + ms / 1000);
    osc.start(now);
    osc.stop(now + ms / 1000);
  } catch {
    /* audio is never worth an error */
  }
}

export const play = {
  post: () => {
    tone(520, 120, 'triangle');
    setTimeout(() => tone(700, 140, 'triangle'), 90);
  },
  reaction: () => tone(880, 90, 'sine', 0.035),
  open: () => tone(420, 90, 'sine', 0.03),
};
