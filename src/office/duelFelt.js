/*
 * duelFelt.js — the felt on the table, drawn in code.
 *
 * The table is not bare wood: it is a worn playing surface with cream lines
 * painted straight onto the cloth, scuffed where hands have rested and marked
 * with rust where something was left on it too long. That is a canvas texture
 * drawn here, not an imported image and not anything sampled from the game it
 * takes its look from.
 *
 * The paint is data first (`PAINT`, in metres) and pixels second, so the same
 * layout can be measured, tested and drawn as a plan without a browser.
 *
 * Table coordinates are the ones the props use: x across the table's length
 * from the near end (-1.15) to the far end (+1.15), z from the left rail
 * (-0.525) to the right rail (+0.525), as a player at the near end sees it.
 *
 * The drawing is deterministic: the same seed gives the same wear, so the table
 * does not change between two people looking at it.
 */

export const FELT_SIZE = { w: 2.3, d: 1.05 };

export const FELT_COLOURS = {
  base: '#3a4431',
  light: '#4c563f',
  dark: '#2c3226',
  rust: '#7b4a33',
  pale: '#8d9271',
  ink: '#efe7cf',
};

/* the edges of the cloth, and the border line inset from them */
const NEAR = -1.15;
const FAR = 1.15;
const BZ = 0.465;
const BX = 1.09;
/* a sixth of the length in from each end */
const NEAR_BOX = -0.767;
const FAR_BOX = 0.767;

/* a wide shallow curve across the table, bowing `sag` metres along x */
function arc(x0, sag, steps = 24) {
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    pts.push([x0 + sag * Math.sin(Math.PI * t), -BZ + 2 * BZ * t]);
  }
  return pts;
}

const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];

/* the barred panel: nine strokes running with the length, spaced across it */
const BARS = [];
for (let i = 0; i < 9; i += 1) {
  const z = 0.09 + i * 0.0425;
  BARS.push([[0.52, z], [0.64, z]]);
}

/* The painted layout, in the order the reference reads it from the near end:
 * border, near box and its divider, near arc, centre box, barred panel on the
 * right, plain panel on the left, the far box mirrored, and a small box at the
 * very far end. Everything is a polyline, so one loop draws all of it. */
export const PAINT = [
  { id: 'border', pts: rect(-BX, -BZ, BX, BZ), a: 0.6 },
  { id: 'near-box', pts: [[NEAR_BOX, -BZ], [NEAR_BOX, BZ]], a: 0.6 },
  { id: 'near-divider', pts: [[-BX, -0.1], [NEAR_BOX, -0.1]], a: 0.5 },
  { id: 'near-arc', pts: arc(NEAR_BOX, 0.2), a: 0.55 },
  { id: 'centre-box', pts: rect(-0.45, -0.26, 0.45, 0.26), a: 0.5 },
  { id: 'band-near', pts: [[-0.48, -BZ], [-0.48, BZ]], a: 0.45 },
  { id: 'band-far', pts: [[0.48, -BZ], [0.48, BZ]], a: 0.45 },
  { id: 'barred-panel', pts: rect(0.5, 0.06, 0.66, 0.46), a: 0.55 },
  ...BARS.map((pts, i) => ({ id: `bar-${i}`, pts, a: 0.5, w: 0.008 })),
  { id: 'plain-panel', pts: rect(0.5, -0.46, 0.66, -0.06), a: 0.5 },
  { id: 'far-box', pts: [[FAR_BOX, -BZ], [FAR_BOX, BZ]], a: 0.6 },
  { id: 'far-divider', pts: [[FAR_BOX, 0.1], [BX, 0.1]], a: 0.5 },
  { id: 'far-arc', pts: arc(FAR_BOX, -0.16), a: 0.55 },
  { id: 'far-small-box', pts: rect(0.93, -0.13, 1.09, 0.13), a: 0.55 },
];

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
export function drawFelt(size = 2048, seed = 20261224) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const rand = rng(seed);

  /* the canvas is square and the cloth is 2.3 by 1.05, so one axis of the
   * texture is stretched: everything is placed through these two functions and
   * never in raw pixels */
  const X = (m) => ((m - NEAR) / (FAR - NEAR)) * size;
  const Z = (m) => ((m + 0.525) / 1.05) * size;
  const M = (m) => (m / 1.05) * size;      // a length in metres, as pixels

  /* the cloth: base, then mottling in both directions so it is never flat */
  g.fillStyle = FELT_COLOURS.base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1100; i += 1) {
    const r = 6 + rand() * 52;
    g.globalAlpha = 0.05 + rand() * 0.1;
    g.fillStyle = rand() > 0.5 ? FELT_COLOURS.light : FELT_COLOURS.dark;
    g.beginPath();
    g.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    g.fill();
  }

  /* the rust: large irregular patches over the middle-right and the near end,
   * each one a few overlapping soft ellipses so its edge is not a circle */
  const patches = [
    [0.25, 0.18, 0.42], [0.45, 0.3, 0.34], [-0.55, 0.05, 0.3],
    [-0.9, 0.3, 0.24], [0.05, -0.25, 0.26], [-0.2, 0.35, 0.2],
  ];
  for (const [cx, cz, r] of patches) {
    for (let i = 0; i < 7; i += 1) {
      const ox = (rand() - 0.5) * r * 1.2;
      const oz = (rand() - 0.5) * r * 0.9;
      const rad = r * (0.45 + rand() * 0.5);
      const grad = g.createRadialGradient(X(cx + ox), Z(cz + oz), 0, X(cx + ox), Z(cz + oz), M(rad));
      grad.addColorStop(0, 'rgba(123, 74, 51, 0.20)');
      grad.addColorStop(1, 'rgba(123, 74, 51, 0)');
      g.fillStyle = grad;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.ellipse(X(cx + ox), Z(cz + oz), M(rad), M(rad) * 0.62, rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  }

  /* paler grey-green where the middle has been rubbed clean */
  {
    const grad = g.createRadialGradient(X(0), Z(0), 0, X(0), Z(0), M(0.62));
    grad.addColorStop(0, 'rgba(141, 146, 113, 0.20)');
    grad.addColorStop(1, 'rgba(141, 146, 113, 0)');
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }

  /* and darker at the edges, where the rail shades it */
  {
    const grad = g.createRadialGradient(X(0), Z(0), M(0.25), X(0), Z(0), M(1.5));
    grad.addColorStop(0, 'rgba(12, 18, 10, 0)');
    grad.addColorStop(1, 'rgba(12, 18, 10, 0.5)');
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }

  /* the paint: cream, soft edged, slightly out of true, and chipped */
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = FELT_COLOURS.ink;
  g.shadowColor = 'rgba(20, 26, 16, 0.5)';
  g.shadowBlur = M(0.004);
  const wobble = () => (rand() - 0.5) * M(0.004);
  for (const line of PAINT) {
    g.globalAlpha = Math.min(0.95, line.a * 1.45);
    g.lineWidth = M(line.w || 0.006);
    g.beginPath();
    line.pts.forEach(([x, z], i) => {
      const px = X(x) + wobble();
      const pz = Z(z) + wobble();
      if (i === 0) g.moveTo(px, pz);
      else g.lineTo(px, pz);
    });
    g.stroke();
  }
  g.shadowBlur = 0;

  /* the paint is not perfect: a few chips out of it, along the lines and off */
  g.globalAlpha = 0.55;
  g.fillStyle = FELT_COLOURS.base;
  for (let i = 0; i < 260; i += 1) {
    g.fillRect(rand() * size, rand() * size, 2 + rand() * 6, 2 + rand() * 6);
  }

  /* a fine noise so the cloth has a grain at close range */
  const img = g.getImageData(0, 0, size, size);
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
