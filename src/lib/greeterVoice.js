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
import { clipOf, textOf, greetingFor } from '../office/duelBriefing.js';

let audio = null;
let utterance = null;

/* Is he talking right now? The figure reads this to move his head and his free
 * hand while a line is playing and to go quiet the moment it stops: a man
 * gesturing in silence is worse than a man standing still. The clips own this
 * flag - it goes up when a clip or the device voice starts and down when it
 * ends, fails or is cut off - so the motion follows the sound and nothing else.
 */
let speaking = false;
const speakingListeners = new Set();

function setSpeaking(next) {
  const value = !!next;
  if (value === speaking) return;
  speaking = value;
  speakingListeners.forEach((fn) => {
    try {
      fn(value);
    } catch {
      /* a listener that throws must not take the voice with it */
    }
  });
}

/* Subscribe to that flag. The listener is called at once with the state now, so
 * a figure that mounts mid-sentence starts moving without waiting for the end. */
export function onSpeakingChange(fn) {
  speakingListeners.add(fn);
  try {
    fn(speaking);
  } catch {
    /* see above */
  }
  return () => speakingListeners.delete(fn);
}

export function isSpeaking() {
  return speaking;
}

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
  setSpeaking(true);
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
    setSpeaking(false);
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
  setSpeaking(false);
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
/* Say one short thing in the device voice: the greeting, which no recording can
 * know in advance, because it is the player's name. */
function sayWords(text, gender, { onEnd = null, id = 'greeting' } = {}) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
  if (!synth || typeof window.SpeechSynthesisUtterance === 'undefined') {
    if (onEnd) onEnd();
    return;
  }
  const voice = arabicVoice(synth);
  const u = new window.SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = voice && voice.lang ? voice.lang : 'ar-EG';
  u.rate = 0.9;
  u.pitch = 0.62;                    // the same low voice the clips are in
  utterance = u;
  note('native', { id }, gender);
  setSpeaking(true);
  /* A device with no voice installed accepts the utterance and never ends it,
   * which would leave the recorded line waiting for ever. The clip starts on
   * its own after a beat, so a silent synthesiser costs a pause, not the line. */
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (utterance === u) utterance = null;
    setSpeaking(false);
    if (onEnd) onEnd();
  };
  u.onend = finish;
  u.onerror = finish;
  const guard = setTimeout(finish, 2600);
  const clear = () => clearTimeout(guard);
  u.addEventListener?.('end', clear);
  try {
    synth.speak(u);
  } catch {
    clear();
    finish();
  }
}

/* Play one clip by URL: what the answer store hands back. Same voice path as
 * everything else - the talking motion follows it because the speaking flag
 * does - and a clip that will not play ends the answer instead of hanging. */
export function speakUrl(url, { onEnd = null } = {}) {
  stopVoice();
  if (!url || typeof Audio === 'undefined') {
    if (onEnd) onEnd(false);
    return;
  }
  let el;
  try {
    el = new Audio(url);
  } catch {
    if (onEnd) onEnd(false);
    return;
  }
  audio = el;
  setSpeaking(true);
  note('clip', { id: 'answer' }, null);
  el.preload = 'auto';
  el.onended = () => {
    if (audio === el) audio = null;
    setSpeaking(false);
    if (onEnd) onEnd(true);
  };
  el.onerror = () => {
    if (audio !== el) return;
    audio = null;
    setSpeaking(false);
    if (onEnd) onEnd(false);
  };
  try {
    const p = el.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (audio !== el) return;
        audio = null;
        setSpeaking(false);
        if (onEnd) onEnd(false);
      });
    }
  } catch {
    audio = null;
    setSpeaking(false);
    if (onEnd) onEnd(false);
  }
}

/* Say a line that has no recording: an explanation, or the name. */
export function speakText(text, gender = null, { onEnd = null } = {}) {
  stopVoice();
  if (!text) {
    if (onEnd) onEnd();
    return;
  }
  sayWords(text, gender, { onEnd, id: 'explain' });
}

export function speakLine(line, gender = null, name = '', { onEnd = null } = {}) {
  stopVoice();
  if (!line || !line.ar) {
    if (onEnd) onEnd();
    return;
  }
  /* the greeting first, in the device voice, then the recorded line: the clip
   * cannot know who is standing there, and the name is the one word it lacks */
  const hello = line.greet ? greetingFor(name) : '';
  if (hello) {
    sayWords(hello, gender, { onEnd: () => playClip(line, gender, name, onEnd) });
    return;
  }
  playClip(line, gender, name, onEnd);
}

/* A clip that is missing, refused or unplayable falls back to the device's own
 * voice in the same call, so a member never presses next and gets silence. */
function playClip(line, gender, name, onEnd) {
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
  setSpeaking(true);
  el.preload = 'auto';
  el.onended = () => {
    if (audio === el) audio = null;
    setSpeaking(false);
    if (onEnd) onEnd();
  };
  /* the clip is not there yet: the device speaks instead, once, and not again
   * for the same line */
  el.onerror = () => {
    if (audio !== el) return;
    audio = null;
    setSpeaking(false);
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
