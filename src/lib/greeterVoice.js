/*
 * greeterVoice.js — the voice the man at the door speaks his lines with.
 *
 * Two paths, one call. A recorded clip beside the bundle is his voice when the
 * clip is there; the browser's own Arabic voice is his voice when it is not, so
 * the briefing works before any clip is recorded and still works on a device
 * that cannot fetch the file. The words are the same either way: they come from
 * the line, never from this file.
 *
 * The clips sit beside the bundle rather than inside it, the way the room's
 * theme does: eleven lines of speech inlined would be half a megabyte parsed on
 * every page load for a man most members will only walk past.
 */
import { clipOf, textOf } from '../office/duelBriefing.js';

let audio = null;
let utterance = null;

/* What the voice did, for a scripted check: the same QA hook the walk and the
 * door use, because "it spoke" is not something a screenshot can show. */
function note(mode, line, gender) {
  if (typeof window === 'undefined') return;
  window.__fe = window.__fe || {};
  window.__fe.voice = { id: line.id, mode, gender: gender || null, at: Date.now() };
}

function urlFor(line, gender) {
  try {
    return new URL(`${import.meta.env.BASE_URL}${clipOf(line, gender)}`, window.location.href).href;
  } catch {
    return null;
  }
}

/* An Arabic voice, best first: Egypt if the device has one, then any Arabic.
 * iOS ships one, Android ships one when the language pack is installed, and a
 * desktop may have none - in which case the utterance still carries ar-EG and
 * the platform picks whatever it has. */
function arabicVoice(synth) {
  let voices = [];
  try {
    voices = synth.getVoices() || [];
  } catch {
    return null;
  }
  const arabic = voices.filter((v) => /^ar/i.test(v.lang || ''));
  if (!arabic.length) return null;
  return arabic.find((v) => /^ar[-_]EG/i.test(v.lang)) || arabic.find((v) => /^ar[-_]SA/i.test(v.lang)) || arabic[0];
}

function speakNative(line, gender, name, onEnd) {
  note('native', line, gender);
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  if (!synth || typeof window.SpeechSynthesisUtterance === 'undefined') {
    if (onEnd) onEnd();
    return;
  }
  const voice = arabicVoice(synth);
  const u = new window.SpeechSynthesisUtterance(textOf(line, gender, name));
  if (voice) u.voice = voice;
  u.lang = voice && voice.lang ? voice.lang : 'ar-EG';
  /* low and slow: the voice is an old man under a hood, not a phone menu */
  u.rate = 0.88;
  u.pitch = 0.7;
  u.onend = () => {
    if (utterance === u) utterance = null;
    if (onEnd) onEnd();
  };
  utterance = u;
  try {
    synth.cancel();
    synth.speak(u);
  } catch {
    if (onEnd) onEnd();
  }
}

/* Stop whatever is speaking, clip or voice. Safe to call when nothing is. */
export function stopVoice() {
  if (audio) {
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch {
      /* an element that never started has nothing to stop */
    }
    audio = null;
  }
  if (utterance) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      /* no synthesiser on this device */
    }
    utterance = null;
  }
}

/* Say one line. Returns nothing: the card watches the sequence, not the sound.
 * A clip that is missing, refused or unplayable falls back to the device's own
 * voice in the same call, so a member never presses next and gets silence. */
export function speakLine(line, gender = null, name = '', { onEnd = null } = {}) {
  stopVoice();
  if (!line || !line.ar) {
    if (onEnd) onEnd();
    return;
  }
  const url = urlFor(line, gender);
  if (!url || typeof Audio === 'undefined') {
    speakNative(line, gender, name, onEnd);
    return;
  }
  let el;
  try {
    el = new Audio(url);
  } catch {
    speakNative(line, gender, name, onEnd);
    return;
  }
  audio = el;
  note('clip', line, gender);
  el.preload = 'auto';
  el.onended = () => {
    if (audio === el) audio = null;
    if (onEnd) onEnd();
  };
  /* the clip is not there yet: the device speaks instead, once, and not again
   * for the same line */
  el.onerror = () => {
    if (audio !== el) return;
    audio = null;
    speakNative(line, gender, name, onEnd);
  };
  try {
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (audio !== el) return;
        audio = null;
        speakNative(line, gender, name, onEnd);
      });
    }
  } catch {
    audio = null;
    speakNative(line, gender, name, onEnd);
  }
}
