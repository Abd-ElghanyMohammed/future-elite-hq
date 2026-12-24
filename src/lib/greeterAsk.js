/*
 * greeterAsk.js — asking the answer store, and playing what it says.
 *
 * One store, one matcher, one set of recorded answers: this file asks it and
 * plays the clip it returns. It does not decide what the answer is, and it does
 * not keep a second copy of the rules - the four outcomes below are read off
 * the response's `kind`, exactly as CONTRACT.md defines them.
 *
 *   store_hit                             the store knows it: play that row's clip
 *                                         (match says exact, slots, key or fuzzy,
 *                                          and none of them changes what plays)
 *   miss, no_clip, step_missing           it does not know it: the refusal clip
 *   guard                                 not his business: the off-topic line,
 *                                         which is a different thing to say and
 *                                         a different clip
 *   ambiguous                             two rows fit: play the asking line
 *   step_explain                          a checkpoint asked again: play re_<step>
 *
 * Every one of those has a clip, so the figure never stands there silent. When
 * the service itself is down or answers with something that is not one of these,
 * the figure plays the refusal from the app's own bundle: a character who does
 * not know is honest, a character who says nothing looks broken, and a character
 * who invents an answer is worse than both.
 */
import { api, getBase } from './api.js';
import { speakUrl } from './greeterVoice.js';

/* The refusal, kept beside the app as well as in the store, so a dead service
 * still gets an answer out of him. The words are the store's own. */
export const REFUSAL_CLIP = 'audio/greeter/not_in_rules.mp3';
export const REFUSAL_TEXT = 'الحاجة دي مش موجودة في قواعد اللعبة اللي معايا، ومش هخترعلك.';

const HIT = new Set(['store_hit', 'slots', 'key', 'exact', 'fuzzy']);
const REFUSED = new Set(['miss', 'no_clip', 'step_missing']);

/* What the response is, in the words the room cares about. `guard` is not the
 * refusal: a question about football is not a rule he is missing, it is not his
 * business at all, and he says so in his own line. */
export function outcomeOf(response) {
  const kind = response && typeof response.kind === 'string' ? response.kind : '';
  if (HIT.has(kind)) return 'hit';
  if (REFUSED.has(kind)) return 'refusal';
  if (kind === 'guard') return 'off_topic';
  if (kind === 'ambiguous') return 'ambiguous';
  if (kind === 'step_explain') return 'step';
  return 'unknown';
}

/* The clip a response wants played, as a URL the page can fetch. The store
 * answers "/audio/saw.mp3"; the app serves the same bytes under /api/greeter. */
export function clipUrlFor(response) {
  const raw = response && typeof response.audio_url === 'string' ? response.audio_url : '';
  if (!raw) return null;
  const name = raw.split('/').pop();
  if (!name) return null;
  return `${getBase()}/api/greeter/audio/${encodeURIComponent(name)}`;
}

/* The refusal, from the bundle, when there is no usable answer to play. */
export function refusalUrl() {
  try {
    return new URL(`${import.meta.env.BASE_URL}${REFUSAL_CLIP}`, window.location.href).href;
  } catch {
    return null;
  }
}

/* Ask the store. `q` is the player's own words; `step` is one of the thirteen
 * briefing ids. Never throws: a failure comes back as a response the caller can
 * play like any other, so there is no path where nothing happens. */
export async function ask({ q = '', step = '', player = '' } = {}) {
  const payload = step ? { step } : { q };
  if (player) payload.player = player;
  try {
    const response = await api.greeterAsk(payload);
    if (!response || typeof response !== 'object' || !response.kind) {
      return { kind: 'service_down', text: REFUSAL_TEXT, audio_url: '', outcome: 'refusal' };
    }
    return { ...response, outcome: outcomeOf(response) };
  } catch (e) {
    return {
      kind: 'service_down',
      text: REFUSAL_TEXT,
      audio_url: '',
      outcome: 'refusal',
      error: String((e && e.message) || e).slice(0, 160),
    };
  }
}

/* Ask, then play. Resolves with what was shown and whether the clip played, so
 * a scripted check can tell "he answered" from "he was cut off". */
export async function askAndPlay(payload, { onAnswer = null, onEnd = null } = {}) {
  const response = await ask(payload);
  /* the off-topic line and the refusal both live in the store; the bundle's
   * refusal is only for a service that could not answer at all */
  const url = (response.outcome === 'refusal' || response.outcome === 'unknown') && !response.audio_url
    ? refusalUrl()
    : clipUrlFor(response);
  const text = response.text || REFUSAL_TEXT;
  if (onAnswer) onAnswer({ ...response, text, played: url });
  speakUrl(url, {
    onEnd: (ok) => {
      /* a clip that will not play is still an answer: fall back to the refusal
       * once, so a broken file does not become a broken character */
      if (ok) {
        if (onEnd) onEnd(true, text);
        return;
      }
      const fallback = refusalUrl();
      if (!fallback || fallback === url) {
        if (onEnd) onEnd(false, text);
        return;
      }
      speakUrl(fallback, { onEnd: () => { if (onEnd) onEnd(false, REFUSAL_TEXT); } });
    },
  });
  return response;
}
