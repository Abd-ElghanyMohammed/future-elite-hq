/*
 * remote.js — the store adapter that talks to the real API.
 *
 * Components never call fetch themselves. Everything they need from the team
 * lives behind this adapter, so a demo build can swap in local.js and nothing
 * else changes.
 */
import { api, ApiError, getToken, setToken } from '../lib/api.js';

function toMember(m) {
  if (!m) return null;
  return {
    id: m.id,
    display_name: m.display_name,
    username: m.username,
    role: m.role || '',
    department: m.department || '',
    avatar: m.avatar || '',
    desk_slot: m.desk_slot ?? null,
    section: m.section || '',
    is_admin: !!m.is_admin,
    joined_at: m.joined_at || '',
    last_seen_at: m.last_seen_at || '',
    must_change_password: !!m.must_change_password,
    profile_completed: m.profile_completed !== false,
  };
}

function toPost(p) {
  return {
    id: p.id,
    text: p.text,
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
      setToken('');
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
      return (out.posts || []).map(toPost);
    },

    async addPost({ text }) {
      return toPost(await api.addPost(text));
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

    async updateProfile(payload) {
      return toMember(await api.updateProfile(payload));
    },
  };
}
