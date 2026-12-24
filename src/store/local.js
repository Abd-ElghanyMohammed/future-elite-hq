/*
 * local.js — the demo store. Same shape as remote.js, no network.
 *
 * The published build carries only this generic roster, so nothing real ever
 * ends up on a public page. It is also the fallback when the API cannot be
 * reached, which is why the app still shows a room instead of a blank screen.
 */

const SEED = [
  { id: 'm1', display_name: 'Ava Reed', username: 'ava', role: 'Team Lead', department: 'Cybersecurity', section: 'Lead', desk_slot: 0, is_admin: true, avatar: '' },
  { id: 'm2', display_name: 'Noah Park', username: 'noah', role: 'Analyst', department: 'Cybersecurity', section: 'Analysis', desk_slot: 1, is_admin: false, avatar: '' },
  { id: 'm3', display_name: 'Mia Okafor', username: 'mia', role: 'Engineer', department: 'Cybersecurity', section: 'Analysis', desk_slot: 2, is_admin: false, avatar: '' },
  { id: 'm4', display_name: 'Leo Haddad', username: 'leo', role: 'Researcher', department: 'Cybersecurity', section: 'Research', desk_slot: 3, is_admin: false, avatar: '' },
];

const POSTS = [
  {
    id: 'p1',
    text: 'Welcome to Future Elite HQ. This board is where the team writes updates, wins and questions.',
    created_at: new Date(Date.now() - 3600e3).toISOString(),
    author: SEED[0],
    reactions: [{ emoji: '🔥', count: 2, mine: false, member_ids: ['m2', 'm3'] }],
  },
];

function load() {
  try {
    const raw = localStorage.getItem('fe.demo.v1');
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return { members: SEED.map((m) => ({ ...m })), posts: POSTS.map((p) => ({ ...p })) };
}

function save(db) {
  try {
    localStorage.setItem('fe.demo.v1', JSON.stringify(db));
  } catch {
    /* ignore */
  }
}

let db = load();
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));

export function createLocalStore() {
  return {
    kind: 'local',

    async login(username) {
      const member = db.members.find((m) => m.username === username) || db.members[0];
      return { member, mustChangePassword: false, profileCompleted: true };
    },

    logout() {},

    hasSession() {
      return true;
    },

    async currentMember() {
      return db.members[0];
    },

    async listMembers() {
      await wait(60);
      return db.members.map((m) => ({ ...m }));
    },

    async addMember(payload) {
      await wait();
      const member = {
        id: `m${Date.now()}`,
        display_name: payload.display_name,
        username: payload.username,
        role: payload.role || '',
        department: payload.department || 'Cybersecurity',
        section: payload.section || '',
        desk_slot: payload.desk_slot ?? db.members.length,
        is_admin: !!payload.is_admin,
        avatar: '',
      };
      db.members.push(member);
      save(db);
      return { member, password: 'demo-only-password' };
    },

    async deleteMember(id) {
      await wait();
      db.members = db.members.filter((m) => m.id !== id);
      save(db);
      return true;
    },

    async resetPassword(id) {
      await wait();
      const member = db.members.find((m) => m.id === id);
      return { member, password: 'demo-only-password' };
    },

    async listPosts() {
      await wait(80);
      return db.posts.map((p) => ({ ...p }));
    },

    async positions() {
      return [];
    },

    async putPosition() {
      return true;
    },

    async clearPosition() {
      return true;
    },

    async addPost({ text, color }) {
      await wait();
      const post = { id: `p${Date.now()}`, text, color: color || '', created_at: new Date().toISOString(), author: db.members[0], reactions: [] };
      db.posts.unshift(post);
      save(db);
      return post;
    },

    async deletePost(id) {
      await wait();
      db.posts = db.posts.filter((p) => p.id !== id);
      save(db);
      return true;
    },

    async toggleReaction(postId, emoji) {
      await wait(40);
      const post = db.posts.find((p) => p.id === postId);
      if (!post) return null;
      const found = post.reactions.find((r) => r.emoji === emoji);
      if (found && found.mine) {
        found.count -= 1;
        found.mine = false;
        if (found.count <= 0) post.reactions = post.reactions.filter((r) => r.emoji !== emoji);
      } else if (found) {
        found.count += 1;
        found.mine = true;
      } else {
        post.reactions.push({ emoji, count: 1, mine: true, member_ids: [] });
      }
      save(db);
      const r = post.reactions.find((x) => x.emoji === emoji);
      return { post_id: postId, emoji, count: r ? r.count : 0, mine: r ? r.mine : false };
    },

    async boardSummary() {
      return { unseen: 0, total: db.posts.length, lastSeenAt: '', latestPostAt: '', awayNotice: null };
    },

    async markSeen() {
      return { marked: true };
    },

    async meta() {
      return {
        emojis: ['🔥', '👏', '😂', '🎯', '👍'],
        department: 'Cybersecurity',
        max_post_length: 2000,
        max_submission_mb: 10,
        max_voice_mb: 10,
        submission_types: [],
        voice_types: [],
        task_statuses: ['todo', 'in_progress', 'submitted', 'done'],
        meeting_kinds: ['one_on_one', 'team'],
        room_kinds: ['team', 'direct'],
        message_kinds: ['text', 'voice'],
      };
    },

    async listRooms() {
      return [{ id: 'demo-room', name: 'Team room', kind: 'team', unread: 0, lastMessageAt: '', lastPreview: '' }];
    },

    async listMessages() {
      return [
        {
          id: 'demo-1',
          body: 'Welcome to the office. Call someone to a meeting: "call the security analyst", or use the Call buttons.',
          kind: 'text',
          createdAt: new Date().toISOString(),
          author: db.members[0],
        },
      ];
    },

    // no voice in the offline brain: the meeting runs with indicator microphones
    async startMeeting() {
      throw new Error('No audio without the server.');
    },

    async endMeeting() {
      return null;
    },

    async meetingUsage() {
      return null;
    },

    async sendMessage(roomId, body) {
      return { id: `m${Date.now()}`, body, kind: 'text', createdAt: new Date().toISOString(), author: db.members[0] };
    },

    async listMeetings() {
      return [];
    },

    async changePassword() {
      return true;
    },

    async saveAvatar(avatar) {
      const me = db.members[0];
      me.avatar = avatar;
      save(db);
      return me;
    },

    async updateProfile(payload) {
      const me = db.members[0];
      Object.assign(me, payload);
      save(db);
      return me;
    },
  };
}
