/*
 * remote.js — the store adapter that talks to the real API.
 *
 * Components never call fetch themselves. Everything they need from the team
 * lives behind this adapter, so a demo build can swap in local.js and nothing
 * else changes.
 */
import { api, ApiError, getToken, setToken } from '../lib/api.js';
import { clearSession } from '../lib/session.js';

function toMember(m) {
  if (!m) return null;
  return {
    id: m.id,
    display_name: m.display_name,
    username: m.username,
    role: m.role || '',
    department: m.department || '',
    avatar: m.avatar && typeof m.avatar === 'object' ? m.avatar : {},
    student_code: m.student_code || '',
    phone: m.phone || '',
    email: m.email || '',
    desk_slot: m.desk_slot ?? null,
    section: m.section || '',
    is_admin: !!m.is_admin,
    joined_at: m.joined_at || '',
    last_seen_at: m.last_seen_at || '',
    is_online: m.is_online === undefined ? null : !!m.is_online,
    must_change_password: !!m.must_change_password,
    profile_completed: m.profile_completed !== false,
  };
}

/* The feed has come back as a bare array, as {posts}, and as a page object
 * with the rows under items/results/data. Read all of them, so a shape change
 * on the server can never show the team an empty board. */
function postsOf(out) {
  if (Array.isArray(out)) return out;
  if (!out || typeof out !== 'object') return [];
  const direct = out.posts || out.items || out.results || out.rows;
  if (Array.isArray(direct)) return direct;
  const nested = out.data || out.page || out.feed;
  if (Array.isArray(nested)) return nested;
  if (nested && typeof nested === 'object') {
    const inner = nested.posts || nested.items || nested.results || nested.rows;
    if (Array.isArray(inner)) return inner;
  }
  return [];
}

function toPost(p) {
  return {
    id: p.id,
    text: p.text,
    color: p.color || p.colour || '',
    created_at: p.created_at,
    author: toMember(p.author),
    reactions: (p.reactions || []).map((r) => ({
      emoji: r.emoji,
      count: r.count,
      mine: !!r.by_me,
      member_ids: r.member_ids || [],
    })),
  };
}

export function createRemoteStore() {
  return {
    kind: 'remote',

    async login(username, password) {
      const out = await api.login(username, password);
      setToken(out.token);
      return {
        member: toMember(out.member),
        mustChangePassword: !!out.must_change_password,
        profileCompleted: out.profile_completed !== false,
      };
    },

    logout() {
      // the token, the roster snapshot and anything an older build left in
      // localStorage: signing out leaves nothing behind on this device
      clearSession();
    },

    hasSession() {
      return !!getToken();
    },

    async currentMember() {
      try {
        return toMember(await api.me());
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          setToken('');
          return null;
        }
        throw e;
      }
    },

    async listMembers() {
      const out = await api.members();
      return (out.members || []).map(toMember);
    },

    async addMember(payload) {
      const out = await api.createMember(payload);
      // the password comes back exactly once, and the caller shows it once
      return { member: toMember(out.member), password: out.password };
    },

    async deleteMember(id) {
      await api.deleteMember(id);
      return true;
    },

    async resetPassword(id) {
      const out = await api.resetPassword(id);
      return { member: toMember(out.member), password: out.password };
    },

    async listPosts() {
      const out = await api.posts();
      return postsOf(out).map(toPost);
    },

    async positions(roomId) {
      const out = await api.positions(roomId);
      const rows = Array.isArray(out) ? out : (out && (out.positions || out.items || out.members || (out.data && out.data.positions))) || [];
      // the server says how long a row stays meaningful; a member missing from
      // one poll is not gone until that window has passed
      const stale = out && Number(out.stale_after_seconds);
      const parsed = rows
        .map((r) => ({
          // the read returns {member:{...}, x, z, heading, updated_at}; older
          // shapes put the id at the top, so take whichever is there
          id: (r.member && (r.member.id || r.member.member_id)) || r.member_id || r.memberId || r.id,
          x: Number(r.x),
          z: Number(r.z),
          yaw: Number(r.yaw !== undefined ? r.yaw : r.heading !== undefined ? r.heading : 0),
          at: r.updated_at || r.at || null,
          heading: Number(r.heading !== undefined ? r.heading : r.yaw !== undefined ? r.yaw : 0),
        }))
        .filter((r) => r.id && Number.isFinite(r.x) && Number.isFinite(r.z));
      if (Number.isFinite(stale) && stale > 0) parsed.staleAfter = stale;
      return parsed;
    },

    async putPosition(roomId, p) {
      await api.putPosition(roomId, p);
      return true;
    },

    async clearPosition(roomId) {
      await api.clearPosition(roomId);
      return true;
    },

    async addPost({ text, color }) {
      return toPost(await api.addPost(text, color));
    },

    async deletePost(id) {
      await api.deletePost(id);
      return true;
    },

    async toggleReaction(postId, emoji, mine = false) {
      const res = await api.react(postId, emoji, mine);
      return { post_id: postId, emoji: res.emoji, count: res.count, member_ids: res.member_ids || [], mine: !!res.by_me };
    },

    async boardSummary() {
      const s = await api.boardSummary();
      return {
        unseen: s.unseen_posts || 0,
        total: s.total_posts || 0,
        lastSeenAt: s.last_seen_at || '',
        latestPostAt: s.latest_post_at || '',
        awayNotice: s.away_notice || null,
      };
    },

    async markSeen(postId) {
      return api.markSeen(postId);
    },

    async meta() {
      return api.meta();
    },

    async listRooms() {
      const out = await api.rooms();
      return (out.rooms || []).map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        unread: r.unread_count || 0,
        lastMessageAt: r.last_message_at || '',
        lastPreview: r.last_message_preview || '',
      }));
    },

    async listMessages(roomId) {
      const out = await api.messages(roomId);
      return (out.messages || []).map((m) => ({
        id: m.id,
        body: m.body,
        kind: m.kind,
        createdAt: m.created_at,
        author: toMember(m.author),
      }));
    },

    async sendMessage(roomId, body) {
      const m = await api.sendMessage(roomId, body);
      return { id: m.id, body: m.body, kind: m.kind, createdAt: m.created_at, author: toMember(m.author) };
    },

    async listMeetings() {
      const out = await api.meetings();
      return out.meetings || [];
    },

    // the voice meeting endpoints: a token per participant, and the month's count
    async startMeeting(payload) {
      return api.startMeeting(payload);
    },

    async endMeeting(meetingId) {
      return api.endMeeting(meetingId);
    },

    async meetingUsage() {
      return api.meetingUsage();
    },

    async changePassword(currentPassword, newPassword) {
      await api.changePassword(currentPassword, newPassword);
      return true;
    },

    async saveAvatar(avatar) {
      return toMember(await api.updateMe({ avatar }));
    },

    async updateProfile(payload) {
      return toMember(await api.updateProfile(payload));
    },
  };
}
