/*
 * Rooms.jsx — the room itself: its walls, its floor, its windows, the board a
 * meeting writes on, the guard that keeps a scene from being built twice, and
 * the canvas the notes are drawn onto.
 *
 * None of it decides anything. It takes what the office knows and draws it.
 */
import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { WALL, WALL_BAND, SKIRT, CEIL, WOOD_A, WOOD_B, POS_Y_MAX, SCALE_MAX, SCALE_MIN } from '../../office/palette.js';
import { BUILDING, HALF_W, HALF_D, ROOM_W, ROOM_D, WALL_H, FLOORS, WALLS } from '../../office/plan.js';
import { boardNoteLayout } from '../../office/notes.js';
import { postTitle, postAuthorName, postText } from '../../lib/posts.js';
import { toneOf } from '../../lib/notes.js';
import { TRACE } from '../../office/trace.js';

export function drawBoard(ctx, w, h, { unread, posts, reading, index, wide, small }) {
  ctx.clearRect(0, 0, w, h);
  // frame, then paper
  ctx.fillStyle = '#c9ced0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fbfcfb';
  ctx.fillRect(10, 10, w - 20, h - 20);
  const list = posts || [];
  const post = reading && list[index] ? list[index] : list[0];
  if (reading) {
    // reading up close: one post on a card, big enough to read from where the
    // member stands on a phone, with the rest of the board left plain
    // a wide frame shows the whole board, so the card has to be bigger to stay
    // the same size on screen
    const cardW = wide ? 700 : 356;
    const k = Math.min(cardW / 356, 1.3);
    const cardX = (w - cardW) / 2;
    const rtone = toneOf(post);
    ctx.fillStyle = rtone.edge;
    ctx.fillRect(cardX, 40, cardW, h - 80);
    ctx.fillStyle = rtone.paper;
    ctx.fillRect(cardX + 10, 52, cardW - 20, h - 104);
    // the tone, spelled out: the colour is never the only thing carrying it
    ctx.fillStyle = rtone.chip;
    ctx.fillRect(cardX + 22, 64, 132 * k, 30 * k);
    ctx.fillStyle = rtone.chipText;
    ctx.font = `700 ${Math.round(17 * k)}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(rtone.label, cardX + 22 + (132 * k) / 2, 64 + 21 * k);
    ctx.textAlign = 'left';
    const inner = cardX + 34 * k;
    const wrap = cardW - 68 * k;
    const lines = (postText(post) || 'Nothing on the board yet.').split('\n');
    const draw = (text, x, y, width, font, color, step) => {
      ctx.font = font;
      ctx.fillStyle = color;
      let ly = y;
      let line = '';
      for (const word of String(text).split(/\s+/)) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > width) {
          ctx.fillText(line, x, ly);
          ly += step;
          line = word;
        } else line = test;
      }
      if (line) { ctx.fillText(line, x, ly); ly += step; }
      return ly;
    };
    let ty = draw(lines[0] || '', inner, 132 + 18 * k, wrap, `bold ${Math.round(30 * k)}px system-ui, -apple-system, Segoe UI, sans-serif`, rtone.ink, 40 * k);
    ty += 6;
    if (lines.length > 1) {
      draw(lines.slice(1).join(' '), inner, ty + 22 * k, wrap, `${Math.round(25 * k)}px system-ui, -apple-system, Segoe UI, sans-serif`, '#3b4757', 34 * k);
    }
    ctx.fillStyle = '#8b95a7';
    ctx.font = '600 20px system-ui, -apple-system, Segoe UI, sans-serif';
    const who = postAuthorName(post);
    ctx.fillText([who, list.length > 1 ? `${index + 1} / ${list.length}` : ''].filter(Boolean).join('  ·  '), inner, h - 96);
    if (unread > 0) {
      ctx.beginPath();
      ctx.arc(w - 92, 92, 46, 0, Math.PI * 2);
      ctx.fillStyle = '#e5484d';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 52px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(unread > 9 ? '9+' : String(unread), w - 92, 94);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    return;
  }
  // The room view: the posts hang on the board as pinned notes. On a phone the
  // whole office is on screen and the board is only about 185px wide, so the
  // notes are few and their type is sized for that; a laptop shows six.
  const T = small
    ? { pad: 34, head: 42, count: 24, title: 78, who: 26, badgeR: 40, badgeN: 46, pin: 10, line: 88 }
    : { pad: 44, head: 40, count: 20, title: 32, who: 19, badgeR: 40, badgeN: 44, pin: 7, line: 38 };
  const wrapText = (text, x, y, width, font, color, step, maxLines, bottom) => {
    ctx.font = font;
    ctx.fillStyle = color;
    let line = '';
    let ly = y;
    let used = 0;
    for (const word of String(text).split(/\s+/)) {
      if (!word) continue;
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > width) {
        ctx.fillText(line, x, ly);
        used += 1;
        ly += step;
        line = word;
        if (used >= maxLines || ly > bottom) return ly;
      } else line = test;
    }
    if (line) { ctx.fillText(line, x, ly); ly += step; }
    return ly;
  };
  ctx.fillStyle = '#111827';
  ctx.font = `bold ${T.head}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.fillText('TEAM BOARD', T.pad, T.pad + T.head);
  const notes = boardNoteLayout(list.length, w, h, small);
  const extra = Math.max(0, list.length - notes.length);
  ctx.fillStyle = '#8b95a7';
  ctx.font = `600 ${T.count}px system-ui, -apple-system, Segoe UI, sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(
    [list.length === 1 ? '1 POST' : `${list.length} POSTS`, extra > 0 ? `+${extra} MORE` : ''].filter(Boolean).join('  ·  '),
    w - T.pad - T.badgeR * 2 - 12,
    T.pad + T.head,
  );
  ctx.textAlign = 'left';
  if (!notes.length) {
    // The empty state is one line, so it is measured against the board's inner
    // width and shrunk until it fits, then centred: on a narrow phone board it
    // used to run into the frame with no margin at all on the right.
    const msg = 'Nothing on the board yet.';
    const room = Math.max(40, w - T.pad * 2);
    let size = T.title;
    const font = (px) => `${px}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.font = font(size);
    while (size > 11 && ctx.measureText(msg).width > room) {
      size -= 1;
      ctx.font = font(size);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText(msg, w / 2, h * 0.55);
    ctx.textAlign = 'left';
  }
  notes.forEach((n) => {
    const post = list[n.i] || {};
    const tone = toneOf(post);
    // A sticky note: a square of paper, pinned, turned a degree or two off
    // square, overlapping its neighbour the way notes really sit on a board.
    // The colour is the message, so it is a band right across the top where it
    // reads at a glance from the map, and the word is there as well so the
    // colour is never the only thing carrying it.
    ctx.save();
    ctx.translate(n.x + n.w / 2, n.y + n.h / 2);
    ctx.rotate(n.rot || 0);
    const left = -n.w / 2;
    const top = -n.h / 2;
    const bandH = small ? 40 : 26;
    ctx.shadowColor = 'rgba(15, 23, 42, 0.28)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 7;
    // the note itself is the colour: green, yellow or red paper, so the board
    // reads at a glance from the far side of the map
    ctx.fillStyle = tone.edge;
    ctx.fillRect(left, top, n.w, n.h);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(left, top + bandH, n.w, 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${small ? 21 : 13}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(tone.label, 0, top + bandH - (small ? 13 : 8));
    ctx.textAlign = 'left';
    // the pin, just under the band
    ctx.beginPath();
    ctx.arc(0, top + bandH + (small ? 20 : 15), T.pin, 0, Math.PI * 2);
    ctx.fillStyle = n.i === 0 && unread > 0 ? '#e5484d' : '#9aa4b2';
    ctx.fill();
    const title = postTitle(post) || 'Untitled note';
    const who = postAuthorName(post);
    const footY = top + n.h - (small ? 18 : 14);
    const titleBottom = small ? footY : footY - T.who * 1.7;
    wrapText(
      title,
      left + (small ? 22 : 18),
      top + bandH + (small ? 56 : 42),
      n.w - (small ? 44 : 36),
      `bold ${T.title}px system-ui, -apple-system, Segoe UI, sans-serif`,
      tone.ink,
      T.line,
      small ? 3 : 3,
      titleBottom,
    );
    if (who) {
      ctx.fillStyle = tone.ink;
      ctx.globalAlpha = 0.75;
      ctx.font = `600 ${T.who}px system-ui, -apple-system, Segoe UI, sans-serif`;
      ctx.fillText(String(who).slice(0, 26), left + (small ? 22 : 18), footY);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  });

  if (unread > 0) {
    const cx = w - T.pad - T.badgeR;
    const cy = T.pad + T.badgeR;
    ctx.beginPath();
    ctx.arc(cx, cy, T.badgeR, 0, Math.PI * 2);
    ctx.fillStyle = '#e5484d';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${T.badgeN}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unread > 9 ? '9+' : String(unread), cx, cy + 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
}

export function Walls() {
  return (
    <group>
      {/* Every wall of the building, from the plan: the outer shell, the four
          walls onto the corridor and the door gaps between them. */}
      {WALLS.map((w, i) => {
        // A dollhouse: the walls on the camera's own side are cut down to a
        // parapet, so the rooms behind them can be seen and walked in. The two
        // far sides stay full height, which is what keeps it reading as a room.
        // only the two far outer walls of the building stand full height; every
        // wall nearer the camera is a parapet, so no room is walled off from
        // the view
        const far = w.z1 <= BUILDING.z0 + 0.5 || w.x1 <= BUILDING.x0 + 0.5;
        const mx = (w.x0 + w.x1) / 2;
        const mz = (w.z0 + w.z1) / 2;
        const h = far ? WALL_H : 2.1;
        const near = !far;
        return (
          <mesh key={`w${i}`} position={[mx, h / 2, mz]} castShadow receiveShadow>
            <boxGeometry args={[w.x1 - w.x0, h, w.z1 - w.z0]} />
            <meshLambertMaterial color={near ? WALL_BAND : WALL} />
          </mesh>
        );
      })}
      {/* skirting at the foot of every wall and a crown at the top */}
      {WALLS.map((w, i) => {
        const mx = (w.x0 + w.x1) / 2;
        const mz = (w.z0 + w.z1) / 2;
        if (!(w.z1 <= BUILDING.z0 + 0.5 || w.x1 <= BUILDING.x0 + 0.5)) return null;
        return (
          <mesh key={`s${i}`} position={[mx, 0.28, mz]}>
            <boxGeometry args={[w.x1 - w.x0 + 0.05, 0.56, w.z1 - w.z0 + 0.05]} />
            <meshLambertMaterial color={SKIRT} />
          </mesh>
        );
      })}
      {WALLS.map((w, i) => {
        const mx = (w.x0 + w.x1) / 2;
        const mz = (w.z0 + w.z1) / 2;
        if (!(w.z1 <= BUILDING.z0 + 0.5 || w.x1 <= BUILDING.x0 + 0.5)) return null;
        return (
          <mesh key={`c${i}`} position={[mx, WALL_H - 0.12, mz]}>
            <boxGeometry args={[w.x1 - w.x0 + 0.05, 0.24, w.z1 - w.z0 + 0.05]} />
            <meshLambertMaterial color="#cfc7b5" />
          </mesh>
        );
      })}
      {/* the ceiling faces down: out of the way from above, a ceiling from
          inside the room */}
      <mesh position={[0, WALL_H, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[HALF_W * 2, HALF_D * 2]} />
        <meshLambertMaterial color={CEIL} />
      </mesh>
    </group>
  );
}

export function Floor() {
  const planks = useMemo(() => {
    const out = [];
    const n = 14;
    const d = ROOM_D / n;
    for (let i = 0; i < n; i += 1) {
      out.push({ z: -ROOM_D / 2 + d / 2 + i * d, tone: i % 2 === 0 ? WOOD_A : WOOD_B, d });
    }
    return out;
  }, []);
  return (
    <group>
      {FLOORS.map((f, fi) => (
        <group key={`floor${fi}`} position={[f.x, 0, f.z]}>
          {f.room === null ? (
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <planeGeometry args={[f.w, f.d]} />
              <meshLambertMaterial color={WOOD_B} />
            </mesh>
          ) : (
            planks.map((p, i) => (
              <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, p.z]} receiveShadow>
                <planeGeometry args={[ROOM_W, p.d]} />
                <meshLambertMaterial color={p.tone} />
              </mesh>
            ))
          )}
        </group>
      ))}
      {/* No seam strips: two coplanar layers a hair apart z-fight once the
          camera pulls back, and the fight shows up as long thin lines running
          across the floor. The alternating plank tones already read as boards. */}
    </group>
  );
}

export function Window({ x }) {
  return (
    <group position={[x, 5.4, -HALF_D + 0.14]}>
      <mesh>
        <planeGeometry args={[4.2, 2.6]} />
        <meshLambertMaterial color="#cfe3ea" />
      </mesh>
      {[
        [0, 1.36, 4.5, 0.14],
        [0, -1.36, 4.5, 0.14],
        [-2.18, 0, 0.14, 2.86],
        [2.18, 0, 0.14, 2.86],
        [0, 0, 0.1, 2.72],
        [0, 0, 4.34, 0.1],
      ].map(([bx, by, bw, bh], i) => (
        <mesh key={i} position={[bx, by, 0.03]}>
          <planeGeometry args={[bw, bh]} />
          <meshBasicMaterial color="#b9b2a2" />
        </mesh>
      ))}
      <group position={[-1.5, -1.62, 0.24]}>
        <mesh position={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.24, 0.18, 0.4, 8]} />
          <meshLambertMaterial color="#b0704a" />
        </mesh>
        <mesh position={[0, 0.56, 0]}>
          <icosahedronGeometry args={[0.38, 0]} />
          <meshLambertMaterial color="#5d8f57" flatShading />
        </mesh>
      </group>
    </group>
  );
}

export function MeetingBoard({ entries, room }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 576;
    const g = c.getContext('2d');
    g.fillStyle = '#f7f5ee';
    g.fillRect(0, 0, 1024, 576);
    g.fillStyle = '#1f2a37';
    g.font = 'bold 44px system-ui, -apple-system, Segoe UI, sans-serif';
    g.fillText('MEETING BOARD', 44, 76);
    g.strokeStyle = '#c9c2b0';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(44, 98);
    g.lineTo(980, 98);
    g.stroke();
    const shown = (entries || []).slice(-7);
    if (!shown.length) {
      g.fillStyle = '#9aa3b0';
      g.font = 'italic 34px system-ui, -apple-system, Segoe UI, sans-serif';
      g.fillText('Nothing on the board yet', 44, 164);
    }
    g.font = '34px system-ui, -apple-system, Segoe UI, sans-serif';
    shown.forEach((e, i) => {
      g.fillStyle = '#33404f';
      g.fillText(String(e.text || '').slice(0, 44), 44, 164 + i * 56);
    });
    const t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }, [entries]);
  if (!room) return null;
  return (
    <group position={[room.x - room.w / 2 + 0.14, 0, room.z + 1.9]} rotation={[0, Math.PI / 2, 0]}>
      <mesh position={[0, 2.0, -0.02]}>
        <planeGeometry args={[3.9, 2.25]} />
        <meshLambertMaterial color="#3a4250" />
      </mesh>
      <mesh position={[0, 2.0, 0]}>
        <planeGeometry args={[3.6, 2.0]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function SceneGuard() {
  const { scene } = useThree();
  const last = useRef(-1);
  // instrumentation for the test harness, only when the page is opened with
  // ?trace=1: it lets a test break a prop on purpose and watch it heal
  if (TRACE && typeof window !== 'undefined') window.__scene = scene;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (!(t - last.current > 0.25)) return;
    last.current = t;
    scene.traverse((o) => {
      // groups matter as much as meshes: a prop group scaled up twenty times
      // stretches every part inside it from one point, which reads on screen as
      // a fan of long thin lines running off the top of the frame, and no mesh
      // inside it ever has a bad scale of its own
      if (!o.isMesh && !o.isGroup) return;
      const s = o.scale;
      if (
        !Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.z) ||
        s.x > SCALE_MAX || s.y > SCALE_MAX || s.z > SCALE_MAX ||
        s.x < SCALE_MIN || s.y < SCALE_MIN || s.z < SCALE_MIN
      ) {
        // back to the authored size rather than merely capped: a lamp post
        // stretched twenty times should be a lamp post again, not a shorter spike
        s.set(1, 1, 1);
      }
      const p = o.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || Math.abs(p.y) > POS_Y_MAX) {
        p.set(
          Number.isFinite(p.x) ? p.x : 0,
          Number.isFinite(p.y) ? Math.min(POS_Y_MAX, Math.max(-POS_Y_MAX, p.y)) : 0,
          Number.isFinite(p.z) ? p.z : 0,
        );
      }
    });
  });
  return null;
}
