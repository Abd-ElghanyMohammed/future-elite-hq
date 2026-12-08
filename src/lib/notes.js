/*
 * notes.js — what a board note's colour means.
 *
 * The writer picks the colour, and the colour is the message: red is a warning
 * someone must act on, yellow is important but not urgent, green is an ordinary
 * post. Colour never carries it alone: every tone has a short label, so the
 * board still reads on a phone, in sunlight, or for anyone who cannot tell the
 * three apart.
 */
export const TONES = ['red', 'yellow', 'green'];

export const TONE = {
  red: {
    key: 'red',
    label: 'IMPORTANT',
    hint: 'A warning - someone must act',
    paper: '#fff1ee',
    edge: '#e2564a',
    chip: '#c8382c',
    chipText: '#fff5f3',
    ink: '#2a1512',
  },
  yellow: {
    key: 'yellow',
    label: 'ATTENTION',
    hint: 'Worth turning to, not urgent',
    paper: '#fffaE8',
    edge: '#e0a92c',
    chip: '#b07d10',
    chipText: '#fffaf0',
    ink: '#2a2208',
  },
  green: {
    key: 'green',
    label: 'NORMAL',
    hint: 'An ordinary post',
    paper: '#f3faf0',
    edge: '#67a659',
    chip: '#3f7a35',
    chipText: '#f4fff0',
    ink: '#12210f',
  },
};

/* The API stores the canonical names. Everything that reads a post goes through
 * here, so a stored IMPORTANT and a stored "red" both land on the same state,
 * and anything unknown or missing is an ordinary post. */
export const CANONICAL = { red: 'IMPORTANT', yellow: 'ATTENTION', green: 'NORMAL' };

export function canonicalTone(key) {
  return CANONICAL[key] || CANONICAL.green;
}

export function toneKeyOf(post) {
  const raw = post && (post.color || post.colour || post.tone || post.note_color);
  if (typeof raw !== 'string') return 'green';
  const v = raw.trim();
  const up = v.toUpperCase();
  if (up === 'IMPORTANT') return 'red';
  if (up === 'ATTENTION') return 'yellow';
  if (up === 'NORMAL') return 'green';
  const low = v.toLowerCase();
  return TONES.includes(low) ? low : 'green';
}

export function toneOf(post) {
  return TONE[toneKeyOf(post)];
}
