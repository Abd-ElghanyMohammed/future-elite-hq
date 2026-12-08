/*
 * summons.js — "Call" as a real summons.
 *
 * The backend has no live channel and members cannot create meetings, so a
 * call is a short message in the team room that carries the called member's id
 * in a tail token. Every open page already reads that room, so every page
 * sees the same summons and sends both characters to the meeting room. The
 * token is stripped from what people read.
 */
import { roomCentres } from './meeting.js';
export const SUMMONS_MINUTES = 10;
const TOKEN = /\s*\u27e6([0-9a-fA-F-]{36})\u27e7\s*$/;

export function summonsBody(me, other) {
  return `\ud83d\udcde ${me.display_name} called ${other.display_name} to the meeting room \u27e6${other.id}\u27e7`;
}

export function cleanBody(body) {
  return String(body || '').replace(TOKEN, '');
}

export function extractSummons(messages, nowMs = Date.now()) {
  const out = [];
  (messages || []).forEach((m) => {
    const hit = TOKEN.exec(m.body || '');
    if (!hit || !m.author) return;
    const at = Date.parse(m.createdAt || '');
    if (!at || nowMs - at > SUMMONS_MINUTES * 60000) return;
    out.push({ id: m.id, a: m.author.id, b: hit[1], at });
  });
  return out.sort((x, y) => x.at - y.at);
}

/* Where each summoned member stands: one glass room per meeting, one at each
   end of the table. Later calls replace earlier ones for the same person. */
export function summonPlaces(list, meeting) {
  const places = {};
  const live = [];
  list.forEach((s) => {
    live.push(s);
  });
  const rooms = roomCentres(meeting);
  // the newest two meetings get the two rooms
  live.slice(-2).forEach((s, i) => {
    const r = rooms[i % 2];
    places[s.a] = { x: r.x - 3.0, z: r.z + 0.1 };
    places[s.b] = { x: r.x + 3.0, z: r.z + 0.1 };
  });
  return places;
}
