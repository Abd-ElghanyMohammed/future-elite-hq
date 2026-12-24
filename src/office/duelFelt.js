/*
 * duelFelt.js — the felt on the table, drawn in code.
 *
 * The table is not bare wood: it is a worn green playing surface with white
 * markings painted straight onto the felt, scuffed where hands have rested. That
 * is a canvas texture drawn here, not an imported image and not anything sampled
 * from the game it takes its look from.
 *
 * The drawing is deterministic: the same seed gives the same wear, so the table
 * does not change between two people looking at it and a screenshot can be
 * compared with the last one.
 */

const FELT = {
  base: '#2f5a3c',
  dark: '#22432c',
  light: '#3c6b47',
  ink: '#e8e6d8',
  stain: '#1b3524',
};

/* mulberry32, the same small generator the table tennis bot uses: well behaved
 * and identical everywhere. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Draw the felt. Returns a canvas, or null where there is no DOM (a test, a
 * server render), in which case the table falls back to a flat colour.
 */
export function drawFelt(size = 1024, seed = 20261224) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const rand = rng(seed);
  const w = size;
  const h = size;

  /* the cloth: base, then mottling in both directions so it is never flat */
  g.fillStyle = FELT.base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i += 1) {
    const r = 6 + rand() * 46;
    g.globalAlpha = 0.05 + rand() * 0.09;
    g.fillStyle = rand() > 0.5 ? FELT.light : FELT.dark;
    g.beginPath();
    g.arc(rand() * w, rand() * h, r, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  /* the wear: darker where hands rest, along the long sides */
  for (let i = 0; i < 60; i += 1) {
    const cx = rand() * w;
    const cy = rand() > 0.5 ? rand() * h * 0.28 : h - rand() * h * 0.28;
    const rx = 40 + rand() * 130;
    const ry = 18 + rand() * 60;
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
    grad.addColorStop(0, 'rgba(20,40,26,0.22)');
    grad.addColorStop(1, 'rgba(20,40,26,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }

  /* the markings, painted on: a boundary, a grid of rectangles across the
   * middle, a stencil of short bars down one side, a circle and an arc at the
   * near end. All of it slightly uneven, because it is paint on cloth. */
  g.strokeStyle = FELT.ink;
  g.fillStyle = FELT.ink;
  g.lineCap = 'round';

  const wobble = () => (rand() - 0.5) * 3;

  // the boundary, inset from the rail
  g.globalAlpha = 0.55;
  g.lineWidth = 5;
  g.strokeRect(w * 0.06 + wobble(), h * 0.08 + wobble(), w * 0.88, h * 0.84);

  // the grid: two rows of rectangles across the middle
  g.globalAlpha = 0.4;
  g.lineWidth = 4;
  const gx0 = w * 0.14;
  const gx1 = w * 0.86;
  const gy0 = h * 0.3;
  const gy1 = h * 0.7;
  g.strokeRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
  g.beginPath();
  g.moveTo(gx0, (gy0 + gy1) / 2);
  g.lineTo(gx1, (gy0 + gy1) / 2);
  for (let i = 1; i < 6; i += 1) {
    const x = gx0 + ((gx1 - gx0) * i) / 6;
    g.moveTo(x, gy0);
    g.lineTo(x, gy1);
  }
  g.stroke();

  // the stencil: short bars down the left side
  g.globalAlpha = 0.32;
  for (let i = 0; i < 7; i += 1) {
    const y = h * 0.18 + i * h * 0.09;
    g.fillRect(w * 0.085 + wobble(), y, w * 0.075, h * 0.022);
  }

  // the circle and the arc near the near end
  g.globalAlpha = 0.38;
  g.lineWidth = 5;
  g.beginPath();
  g.arc(w * 0.5, h * 0.88, w * 0.1, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(w * 0.5, h * 0.88, w * 0.17, Math.PI * 1.15, Math.PI * 1.85);
  g.stroke();

  // the paint is not perfect: a few chips out of the lines
  g.globalAlpha = 0.5;
  g.fillStyle = FELT.base;
  for (let i = 0; i < 220; i += 1) {
    g.fillRect(rand() * w, rand() * h, 2 + rand() * 5, 2 + rand() * 5);
  }

  /* and a fine noise so the cloth has a grain at close range */
  const img = g.getImageData(0, 0, w, h);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rand() - 0.5) * 12;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 1;

  return canvas;
}

export const FELT_COLOURS = FELT;
