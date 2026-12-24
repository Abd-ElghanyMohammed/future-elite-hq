/*
 * meeting.js — a meeting the whole office can see.
 *
 * There is no meetings API, so a meeting is one message in the team room that
 * carries its own details in a tail token: who started it, how long it runs,
 * which room, and who is in it. Every open page reads that room already, so
 * every page sees the same meeting and walks the same people to the chairs.
 * Ending a meeting is a second, tiny message with the same id.
 */
const MTG = /\s*\u27e6mtg:([^\u27e7]+)\u27e7\s*$/;
const END = /\s*\u27e6mtgend:([0-9a-zA-Z-]+)\u27e7\s*$/;

export const ROOM_NAMES = ['ROOM A', 'ROOM B'];
export const DURATIONS = [15, 30, 45, 60];
// a meeting is dead the moment its own duration runs out: no grace, because
// a grace window keeps people in the meeting room after it has ended
const GRACE_MS = 0;

export function meetingBody(me, { people, minutes, room, serverId }) {
  const id = 'mt' + Date.now().toString(36);
  const mins = Math.round(minutes);
  const at = Date.now();
  const r = room || 0;
  // a short opaque id, never a payload: id|host|minutes|start|room|people|server
  const token = [id, me.id, mins, at, r, people.map((p) => p.id).join(','), serverId || ''].join('|');
  return `\ud83d\udcc5 ${me.display_name} started a ${mins}-minute meeting in ${ROOM_NAMES[r] || ROOM_NAMES[0]} - join \u27e6mtg:${token}\u27e7`;
}

export function endBody(meetingId) {
  return `\ud83d\udcc5 Meeting ended \u27e6mtgend:${meetingId}\u27e7`;
}

export function cleanMeeting(body) {
  return String(body || '').replace(MTG, '').replace(END, '');
}

/* The newest meeting that has not ended and has not run out of time. */
export function extractMeeting(messages, nowMs = Date.now()) {
  const ended = new Set();
  const all = [];
  (messages || []).forEach((m) => {
    const body = m.body || '';
    const e = END.exec(body);
    if (e) ended.add(e[1]);
    const hit = MTG.exec(body);
    if (!hit) return;
    const f = hit[1].split('|');
    if (f.length >= 6 && f[0] && Number(f[2])) {
      all.push({
        i: f[0],
        h: f[1],
        m: Number(f[2]),
        s: Number(f[3]),
        r: Number(f[4]) || 0,
        p: f[5] ? f[5].split(',').filter(Boolean) : [],
        sid: f[6] || '',
        msgId: m.id,
      });
    }
  });
  const live = all
    .filter((p) => !ended.has(p.i))
    .filter((p) => nowMs < p.s + p.m * 60000 + GRACE_MS)
    .sort((a, b) => a.s - b.s);
  const m = live[live.length - 1];
  if (!m) return null;
  return {
    id: m.i,
    host: m.h,
    minutes: m.m,
    start: m.s,
    room: m.r || 0,
    people: m.p || [],
    serverId: m.sid || '',
    endsAt: m.s + m.m * 60000,
    msgId: m.msgId,
  };
}

/* Two rooms, and how much each one holds.
 *
 * ROOM A is the big one: 11.4 x 8.4 with a 9.6 x 1.9 table and eight chairs a
 * side, so sixteen people at 1.3 apart. A person is about 0.9 wide at the
 * shoulders, so two of them clear each other by 0.4 and the outer chair sits
 * 0.64 clear of the glass. ROOM B keeps the small six-seat table.
 *
 * These numbers are relative to the meeting zone. Everything that needs a
 * meeting room reads them from here - the drawing in World.jsx, the walk
 * boxes and the camera in ThreeOffice.jsx, the summons in summons.js - so a
 * room cannot be drawn in one place and seated in another.
 */
export const ROOMS = [
  { x: -5.0, z: -1.2, w: 13.6, d: 9.6, perSide: 8, spacing: 1.35, table: [10.8, 1.9] },
  { x: 7.6, z: -1.2, w: 9, d: 8, perSide: 3, spacing: 1.6, table: [5, 1.8] },
];

/* The chairs of one room, in the order they fill: the pair facing each other
   across the middle of the table first, then out toward the ends, so a small
   meeting sits together instead of bunched at one end of a long table. */
export function roomChairs(room) {
  const n = room.perSide;
  const start = -((n - 1) * room.spacing) / 2;
  const xs = [];
  for (let i = 0; i < n; i += 1) xs.push(start + i * room.spacing);
  xs.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  const out = [];
  xs.forEach((dx) => {
    out.push({ dx, dz: 1.5, yaw: Math.PI });
    out.push({ dx, dz: -1.5, yaw: 0 });
  });
  return out;
}

export function roomCentres(zone) {
  return ROOMS.map((r) => ({ x: zone.x + r.x, z: zone.z + r.z }));
}

/* Seats for the people in a meeting. The host does not take a chair: he
   stands at the head of the table with his hands on it, facing the room, and
   his chair stays free. The room the host chose fills first and the other
   room takes the overflow; anyone with no chair left stays where they are
   rather than being drawn on top of somebody else. */
export function meetingSeats(meeting, zone) {
  const out = {};
  if (!meeting) return out;
  const people = meeting.people || [];
  const first = meeting.room === 1 ? 1 : 0;
  const order = [first, first === 0 ? 1 : 0];
  // the leader stands at the head, whoever called the meeting
  const host = meeting.lead || meeting.host;
  if (host && people.includes(host)) {
    const room = ROOMS[first];
    const centre = { x: zone.x + room.x, z: zone.z + room.z };
    out[host] = {
      x: centre.x - (room.table[0] / 2 + 0.48),
      z: centre.z,
      yaw: Math.PI / 2,
      sit: false,
      explain: true,
    };
  }
  let i = 0;
  for (const r of order) {
    const room = ROOMS[r];
    const centre = { x: zone.x + room.x, z: zone.z + room.z };
    for (const c of roomChairs(room)) {
      while (i < people.length && people[i] === host) i += 1;
      if (i >= people.length) return out;
      const id = people[i];
      i += 1;
      out[id] = { x: centre.x + c.dx, z: centre.z + c.dz, yaw: c.yaw, sit: true };
    }
  }
  return out;
}

export function meetingRoomCentre(meeting, zone) {
  const r = meeting && meeting.room === 1 ? 1 : 0;
  return roomCentres(zone)[r];
}

/* Who may speak, as a note in the team room.
 *
 * There is no mute API, so an unmute is a small message carrying the meeting
 * id, the member and the state. It carries nothing a person reads and the room
 * hides these lines, so the chat stays clean. The newest note for a member
 * wins, and only the host may set somebody else's microphone: a member may
 * only set their own. That rule is enforced where the notes are read, because
 * the backend has no permission of its own to check it against - it is a rule,
 * not a lock.
 */
const MIC = /\s*\u27e6mic:([^\u27e7]+)\u27e7\s*$/;

export function micBody(meetingId, memberId, open) {
  return `\u27e6mic:${meetingId}|${memberId}|${open ? 'open' : 'muted'}\u27e7`;
}

/* A message that is nothing but a microphone note: never shown in the room. */
export function isMicNote(body) {
  const s = String(body || '');
  return MIC.test(s) && !s.replace(MIC, '').trim();
}

export function extractMics(messages, meeting) {
  const out = {};
  if (!meeting) return out;
  const at = {};
  (messages || []).forEach((m) => {
    const hit = MIC.exec(String(m.body || ''));
    if (!hit) return;
    const f = hit[1].split('|');
    if (f.length < 3 || f[0] !== meeting.id) return;
    const who = f[1];
    const author = m.author && m.author.id;
    if (author !== who && author !== meeting.host) return;
    const t = Date.parse(m.createdAt || '') || 0;
    if (at[who] !== undefined && t < at[who]) return;
    at[who] = t;
    out[who] = f[2] === 'open' ? 'open' : 'muted';
  });
  return out;
}

/* The board in the meeting room.
 *
 * A separate board from the team posts board: one hidden note per entry in the
 * team room, carrying the meeting it belongs to, an entry id, the author and
 * the text. The newest note for an entry wins, an empty text removes it, and a
 * clear-all note empties the board for that meeting. Nothing is deleted from
 * the room's history: the board only ever renders the notes of its own
 * meeting, so a new meeting opens with an empty board.
 */
const MBD = /\s*\u27e6mbd:([^\u27e7]*)\u27e7\s*$/;

export function boardBody(meetingId, entryId, authorId, text) {
  const clean = String(text || '').replace(/[\u27e6\u27e7]/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);
  return `\u27e6mbd:${meetingId}|${entryId}|${authorId}|${clean}\u27e7`;
}

export function isBoardNote(body) {
  return MBD.test(String(body || ''));
}

export function extractBoard(messages, meeting) {
  const id = meeting && meeting.id;
  if (!id) return [];
  const order = [];
  const byEntry = new Map();
  let cleared = 0;
  (messages || []).forEach((m) => {
    const hit = MBD.exec(String(m.body || ''));
    if (!hit) return;
    const f = hit[1].split('|');
    if (f[0] !== id) return;
    const eid = f[1] || '';
    if (eid === '*') { cleared += 1; return; }
    if (!eid) return;
    const text = f.slice(3).join('|').trim();
    if (!byEntry.has(eid)) order.push(eid);
    byEntry.set(eid, { id: eid, who: f[2] || '', text, cleared });
  });
  return order
    .map((eid) => byEntry.get(eid))
    .filter((e) => e && e.text && e.cleared === cleared)
    .map((e) => ({ id: e.id, who: e.who, text: e.text }));
}

export function cleanBoard(body) {
  return String(body || '').replace(MBD, '');
}
