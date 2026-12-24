/*
 * notes.js — where a note sits on the board.
 *
 * The title, author, body and tone of a post come from the board module; this
 * is only the geometry: how many notes fit, and where each one goes on the
 * canvas the board is drawn onto. Nothing here knows about three.js.
 */
export function boardNoteLayout(count, w, h, small) {
  const max = small ? 1 : 6;
  const n = Math.max(0, Math.min(count, max));
  if (!n) return [];
  const cols = small ? 1 : 3;
  const rows = Math.max(1, Math.ceil(n / cols));
  const pad = small ? 34 : 40;
  const top = small ? 120 : 112;
  // notes overlap: a board of pinned paper, not a table of rows
  const gapX = small ? 0 : -16;
  const gapY = small ? 0 : -14;
  const cw = (w - pad * 2 - gapX * (cols - 1)) / cols;
  const ch = (h - top - pad - gapY * (rows - 1)) / rows;
  const TILT = [-0.045, 0.035, -0.028, 0.05, -0.038, 0.022];
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    out.push({ i, x: pad + c * (cw + gapX), y: top + r * (ch + gapY), w: cw, h: ch, rot: TILT[i % TILT.length] });
  }
  return out;
}
