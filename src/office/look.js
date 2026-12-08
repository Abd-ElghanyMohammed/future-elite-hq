/*
 * look.js — what a person looks like.
 *
 * A look is stored on the member as the free-form `avatar` object the API
 * already carries, so nothing here changes the backend. The first version was
 * { gender, hair, hairColor, skin, shirt }; everything added since is optional
 * and an old avatar still renders: its `shirt` colour becomes the top colour,
 * and the rest falls back to a sensible default.
 */
export const SKIN = ['#f0d3b6', '#e8c39e', '#d9a97c', '#b9825a', '#8d5f3f', '#f7ddc4', '#5f3f2a'];
export const HAIR_COLORS = ['#171314', '#2b2320', '#4a3327', '#6b4a2f', '#a8763f', '#8a8a8a', '#a63d2f', '#e0c07a', '#d8d3c8', '#8f5f8f', '#2f4a7a'];
export const SHIRTS = ['#4f6fa8', '#7a5c9e', '#3f8a72', '#b4685a', '#546a8c', '#a8823f', '#c9677d', '#e0e0e0', '#2f3a4a', '#8c3b3b', '#3b5f3b', '#d9a24a'];
export const BOTTOMS = ['#2f3a4f', '#1f1f24', '#5a4632', '#3c4b5a', '#6b6b6b', '#8a7f6b', '#2b3b32', '#c9c4b8'];
export const SHOES = ['#ffffff', '#1b1b1f', '#8a5a3a', '#c0392b', '#3f6ad0', '#2f6b4f', '#e0c07a'];

export const BUILDS = [
  { id: 'slim', label: 'Slim' },
  { id: 'regular', label: 'Regular' },
  { id: 'broad', label: 'Broad' },
];
export const HEIGHTS = [
  { id: 'short', label: 'Short' },
  { id: 'average', label: 'Average' },
  { id: 'tall', label: 'Tall' },
];
export const VOLUMES = [
  { id: 'thin', label: 'Thin' },
  { id: 'medium', label: 'Medium' },
  { id: 'thick', label: 'Thick' },
];
export const TOP_STYLES = [
  { id: 'tee', label: 'T-shirt' },
  { id: 'shirt', label: 'Shirt' },
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'blazer', label: 'Blazer' },
  { id: 'sweater', label: 'Sweater' },
  { id: 'tank', label: 'Tank top' },
  { id: 'dress', label: 'Dress' },
  { id: 'sundress', label: 'Sundress' },
];
export const BOTTOM_STYLES = [
  { id: 'trousers', label: 'Trousers' },
  { id: 'jeans', label: 'Jeans' },
  { id: 'skirt', label: 'Skirt' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'wideleg', label: 'Wide leg' },
];
export const SHOE_STYLES = [
  { id: 'sneakers', label: 'Sneakers' },
  { id: 'boots', label: 'Boots' },
  { id: 'loafers', label: 'Loafers' },
  { id: 'sandals', label: 'Sandals' },
  { id: 'heels', label: 'Heels' },
];
export const GLASSES = [
  { id: 'none', label: 'None' },
  { id: 'round', label: 'Round' },
  { id: 'square', label: 'Square' },
  { id: 'shades', label: 'Shades' },
];
export const FACIAL = [
  { id: 'none', label: 'Clean' },
  { id: 'stubble', label: 'Stubble' },
  { id: 'moustache', label: 'Moustache' },
  { id: 'beard', label: 'Beard' },
];
export const EXTRAS = [
  { id: 'none', label: 'None' },
  { id: 'cap', label: 'Cap' },
  { id: 'beanie', label: 'Beanie' },
  { id: 'headphones', label: 'Headphones' },
];

export const HAIR_STYLES = {
  boy: [
    { id: 'short', label: 'Short' },
    { id: 'buzz', label: 'Buzz' },
    { id: 'curly', label: 'Curly' },
    { id: 'quiff', label: 'Quiff' },
    { id: 'fade', label: 'Fade' },
    { id: 'sidepart', label: 'Side part' },
    { id: 'manbun', label: 'Man bun' },
  ],
  girl: [
    { id: 'long', label: 'Long' },
    { id: 'bob', label: 'Bob' },
    { id: 'bun', label: 'Bun' },
    { id: 'ponytail', label: 'Ponytail' },
    { id: 'pixie', label: 'Pixie' },
    { id: 'braids', label: 'Braids' },
    { id: 'wavy', label: 'Wavy' },
  ],
};

/* One click, a whole outfit: each preset sets the parts a mood would. */
export const MOODS = [
  {
    id: 'casual',
    label: 'Casual',
    set: { top: { style: 'tee', color: 0 }, bottom: { style: 'jeans', color: 0 }, shoes: { style: 'sneakers', color: 0 }, glasses: 'none', extra: 'none' },
  },
  {
    id: 'sporty',
    label: 'Sporty',
    set: { top: { style: 'tank', color: 10 }, bottom: { style: 'shorts', color: 1 }, shoes: { style: 'sneakers', color: 4 }, glasses: 'none', extra: 'headphones' },
  },
  {
    id: 'formal',
    label: 'Formal',
    set: { top: { style: 'blazer', color: 8 }, bottom: { style: 'trousers', color: 1 }, shoes: { style: 'loafers', color: 2 }, glasses: 'none', extra: 'none' },
  },
  {
    id: 'cozy',
    label: 'Cozy',
    set: { top: { style: 'hoodie', color: 4 }, bottom: { style: 'trousers', color: 4 }, shoes: { style: 'sneakers', color: 0 }, glasses: 'none', extra: 'beanie' },
  },
  {
    id: 'bold',
    label: 'Bold',
    set: { top: { style: 'shirt', color: 9 }, bottom: { style: 'jeans', color: 3 }, shoes: { style: 'boots', color: 1 }, glasses: 'shades', extra: 'none' },
  },
  {
    id: 'study',
    label: 'Late night',
    set: { top: { style: 'sweater', color: 5 }, bottom: { style: 'jeans', color: 0 }, shoes: { style: 'sneakers', color: 6 }, glasses: 'round', extra: 'none' },
  },
];

function hash(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 9973;
  return h;
}

const pick = (list, id, fallback) => (list.some((x) => x.id === id) ? id : fallback);
const at = (v, n, fallback) => (Number.isInteger(v) && v >= 0 && v < n ? v : fallback);

export function defaultLook(seed = 'x') {
  const h = hash(seed);
  const gender = h % 2 === 0 ? 'boy' : 'girl';
  const styles = HAIR_STYLES[gender];
  return {
    gender,
    hair: styles[h % styles.length].id,
    hairColor: h % HAIR_COLORS.length,
    skin: h % SKIN.length,
    shirt: h % SHIRTS.length,
    bottom: h % BOTTOMS.length,
    shoe: h % SHOES.length,
  };
}

export function hasPickedLook(avatar) {
  return !!(avatar && typeof avatar === 'object' && avatar.gender);
}

/* Every field the rest of the app reads, filled in. */
export function lookOf(member) {
  const seed = String((member && (member.id || member.username || member.display_name)) || 'x');
  const base = defaultLook(seed);
  const a = member && member.avatar && typeof member.avatar === 'object' ? member.avatar : {};
  const gender = a.gender === 'girl' || a.gender === 'boy' ? a.gender : base.gender;
  const styles = HAIR_STYLES[gender];
  const picked = !!a.gender;
  const top = a.top && typeof a.top === 'object' ? a.top : {};
  const bottom = a.bottom && typeof a.bottom === 'object' ? a.bottom : {};
  const shoes = a.shoes && typeof a.shoes === 'object' ? a.shoes : {};
  return {
    gender,
    build: pick(BUILDS, a.build, gender === 'girl' ? 'slim' : 'regular'),
    height: pick(HEIGHTS, a.height, 'average'),
    volume: pick(VOLUMES, a.volume, 'medium'),
    hair: styles.some((s) => s.id === a.hair) ? a.hair : picked ? styles[0].id : base.hair,
    hairColor: at(a.hairColor, HAIR_COLORS.length, base.hairColor),
    skin: at(a.skin, SKIN.length, base.skin),
    top: {
      style: pick(TOP_STYLES, top.style || a.topStyle, 'tee'),
      color: at(top.color, SHIRTS.length, at(a.shirt, SHIRTS.length, base.shirt)),
    },
    bottom: {
      style: pick(BOTTOM_STYLES, bottom.style || a.bottomStyle, 'trousers'),
      color: at(bottom.color, BOTTOMS.length, at(a.bottomColor, BOTTOMS.length, base.bottom)),
    },
    shoes: {
      style: pick(SHOE_STYLES, shoes.style || a.shoeStyle, 'sneakers'),
      color: at(shoes.color, SHOES.length, at(a.shoeColor, SHOES.length, base.shoe)),
    },
    glasses: pick(GLASSES, a.glasses, 'none'),
    facial: gender === 'boy' ? pick(FACIAL, a.facial, 'none') : 'none',
    extra: pick(EXTRAS, a.extra, 'none'),
  };
}

/* What gets written back to the member. `shirt` stays for older readers. */
export function toAvatar(look) {
  return {
    gender: look.gender,
    build: look.build,
    height: look.height,
    volume: look.volume,
    hair: look.hair,
    hairColor: look.hairColor,
    skin: look.skin,
    // flat primitives only: the avatar field is a free-form dict of simple
    // values, and a nested object is not something the server promises to keep
    shirt: look.top.color,
    topStyle: look.top.style,
    bottomStyle: look.bottom.style,
    bottomColor: look.bottom.color,
    shoeStyle: look.shoes.style,
    shoeColor: look.shoes.color,
    glasses: look.glasses,
    facial: look.facial,
    extra: look.extra,
  };
}

const one = (list) => list[Math.floor(Math.random() * list.length)];

/* "Surprise me": a complete random look. */
export function randomLook(gender) {
  const g = gender === 'girl' || gender === 'boy' ? gender : Math.random() < 0.5 ? 'girl' : 'boy';
  const styles = HAIR_STYLES[g];
  return {
    gender: g,
    build: one(BUILDS).id,
    height: one(HEIGHTS).id,
    volume: one(VOLUMES).id,
    hair: one(styles).id,
    hairColor: Math.floor(Math.random() * HAIR_COLORS.length),
    skin: Math.floor(Math.random() * SKIN.length),
    top: { style: one(TOP_STYLES).id, color: Math.floor(Math.random() * SHIRTS.length) },
    bottom: { style: one(BOTTOM_STYLES).id, color: Math.floor(Math.random() * BOTTOMS.length) },
    shoes: { style: one(SHOE_STYLES).id, color: Math.floor(Math.random() * SHOES.length) },
    glasses: Math.random() < 0.3 ? one(GLASSES).id : 'none',
    facial: g === 'boy' && Math.random() < 0.35 ? one(FACIAL).id : 'none',
    extra: Math.random() < 0.3 ? one(EXTRAS).id : 'none',
  };
}

/* Apply a mood preset on top of the current look. */
export function applyMood(look, moodId) {
  const mood = MOODS.find((m) => m.id === moodId);
  if (!mood) return look;
  const s = mood.set;
  return {
    ...look,
    top: { style: s.top.style, color: s.top.color },
    bottom: { style: s.bottom.style, color: s.bottom.color },
    shoes: { style: s.shoes.style, color: s.shoes.color },
    glasses: s.glasses,
    extra: s.extra,
  };
}
