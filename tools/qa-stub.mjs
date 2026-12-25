/*
 * qa-stub.mjs — a local stand-in for the room API, for QA.
 *
 * It serves the built app from ./dist and answers the same paths the app asks
 * for, so the whole meeting flow (start, join banner, mic gate, hidden notes)
 * can be exercised without spending a live meeting start and without touching
 * the real server. Nothing here is imported by the app: it is a test harness.
 *
 *   node tools/qa-stub.mjs            # http://localhost:8080
 *   PORT=9000 node tools/qa-stub.mjs
 *
 * Everyone signs in with any of the seeded usernames and any password.
 * m0 is the host. Control endpoints, for scripted checks:
 *
 *   GET  /__state                      every message in the room, as JSON
 *   POST /__inject/meeting?min=30&room=0&people=m0,m1   start a meeting
 *   POST /__inject/end?min=30          end the newest meeting
 *   POST /__reset                      empty the room
 *
 * A client that is already sitting in the room must show the join banner
 * within about five seconds of /__inject/meeting returning.
 */
import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = Number(process.env.PORT || 8080);
const DIST = path.resolve(process.cwd(), 'dist');

const POSTS = [];
const names = ['Mohamed hamdi', 'Nour', 'Sara', 'Ali', 'Hana', 'Youssef', 'Mariam', 'Omar',
  'Layla', 'Karim', 'Dina', 'Tarek', 'Salma', 'Hesham', 'Rana', 'Amr',
  'Ziad', 'Farida', 'Mostafa', 'Nada', 'Yara'];
const users = ['mohamed', 'nour', 'sara', 'ali', 'hana', 'youssef', 'mariam', 'omar',
  'layla', 'karim', 'dina', 'tarek', 'salma', 'hesham', 'rana', 'amr',
  'ziad', 'farida', 'mostafa', 'nada', 'yara'];

const loginFails = {};
const MEMBERS = names.map((n, i) => ({
  id: 'm' + i,
  display_name: n,
  username: users[i],
  department: 'Cybersecurity',
  section: i < 3 ? 'Lead' : 'Blue',
  desk_slot: i,
  is_admin: i === 0,
  avatar: { gender: i % 2 ? 'boy' : 'girl' },
  is_online: true,
  profile_completed: true,
}));
const byId = new Map(MEMBERS.map((m) => [m.id, m]));
const byUser = new Map(MEMBERS.map((m) => [m.username, m]));

let seq = 0;
let MSGS = [];
const ROOM_NAMES = ['ROOM A', 'ROOM B'];

const json = (r, o, code = 200) => {
  r.statusCode = code;
  r.setHeader('content-type', 'application/json');
  r.end(JSON.stringify(o));
};
const raw = async (q) => {
  let s = '';
  for await (const c of q) s += c;
  return s;
};
const who = (q) => {
  const h = String(q.headers.authorization || '');
  const m = h.match(/m\d+/);
  return (m && byId.get(m[0])) || MEMBERS[0];
};

function startMeeting(minutes, room, people) {
  const at = Date.now();
  const id = 'mt' + at.toString(36);
  const ids = people && people.length ? people : MEMBERS.map((m) => m.id);
  seq += 1;
  MSGS.push({
    id: 'msg' + seq,
    body: `\u{1F4C5} Mohamed hamdi started a ${minutes}-minute meeting in ${ROOM_NAMES[room] || ROOM_NAMES[0]} - join \u27E6mtg:${id}|m0|${minutes}|${at}|${room}|${ids.join(',')}|\u27E7`,
    author: { id: 'm0', display_name: 'Mohamed hamdi' },
    createdAt: new Date(at).toISOString(),
  });
  return id;
}

const server = http.createServer(async (q, r) => {
  const url = new URL(q.url, 'http://stub');
  const p = url.pathname;
  const qs = url.searchParams;
  const body = await raw(q);
  const parse = () => {
    try { return JSON.parse(body || '{}'); } catch { return {}; }
  };

  if (p === '/__state') return json(r, { messages: MSGS });
  if (p === '/__reset') { MSGS = []; return json(r, { ok: true }); }
  if (p === '/__inject/meeting') {
    const id = startMeeting(Number(qs.get('min') || 30), Number(qs.get('room') || 0),
      (qs.get('people') || '').split(',').filter(Boolean));
    return json(r, { ok: true, meeting: id, messages: MSGS.length });
  }
  if (p === '/__inject/end') {
    seq += 1;
    MSGS.push({
      id: 'msg' + seq,
      body: `\u{1F4C5} Meeting ended \u27E6mtgend:${qs.get('id') || 'mt'}\u27E7`,
      author: { id: 'm0', display_name: 'Mohamed hamdi' },
      createdAt: new Date().toISOString(),
    });
    return json(r, { ok: true });
  }

  if (p === '/api/auth/login') {
    const b = parse();
    // 'x' is the password every gate uses. Anything else is a wrong password,
    // and four of them in a row get the 429 the real server sends, so the login
    // screen's ladder can be walked without a real backend.
    if (String(b.password || '') !== 'x') {
      const k = String(b.username || '').toLowerCase();
      loginFails[k] = (loginFails[k] || 0) + 1;
      if (loginFails[k] >= 4) {
        loginFails[k] = 0;
        return json(r, { detail: 'too_many_attempts', code: 'too_many_attempts', retry_after_seconds: 60 }, 429);
      }
      return json(r, { detail: 'Wrong username or password', code: 'bad_credentials' }, 401);
    }
    const u = byUser.get(String(b.username || '').toLowerCase()) || MEMBERS[0];
    loginFails[String(b.username || '').toLowerCase()] = 0;
    return json(r, { token: u.id, member: u, must_change_password: false, profile_completed: true });
  }
  if (p === '/api/me') return json(r, who(q));
  if (p === '/api/members') return json(r, { members: MEMBERS });
  if (p === '/api/meta') return json(r, { department: 'Cybersecurity' });
  if (p === '/api/rooms') return json(r, { rooms: [{ id: 'r1', name: 'Team Lounge' }] });
  if (/\/messages$/.test(p)) {
    if (q.method === 'POST') {
      const b = parse();
      const m = who(q);
      seq += 1;
      const msg = {
        id: 'msg' + seq,
        body: String(b.body || ''),
        author: { id: m.id, display_name: m.display_name },
        createdAt: new Date().toISOString(),
      };
      MSGS.push(msg);
      return json(r, msg);
    }
    return json(r, { messages: MSGS });
  }
  if (p === '/api/tasks' || p === '/api/tasks/') {
    // the shape the API really returns: assignee and creator as people, the
    // assigned/submitted/missed statuses, and is_overdue from the server
    const now = Date.now();
    const him = { id: 'm0', display_name: 'Mohamed hamdi', username: 'mohamed' };
    const nour = { id: 'm1', display_name: 'Nour', username: 'nour' };
    const sara = { id: 'm2', display_name: 'Sara', username: 'sara' };
    const iso = (ms) => new Date(now + ms).toISOString();
    return json(r, {
      tasks: [
        { id: 't1', title: 'Review the access log', description: 'Last week only', assignee: him, assignee_id: 'm0', creator: nour, created_by: 'm1', due_at: iso(6 * 3600e3), status: 'assigned', is_overdue: false, submission_count: 0 },
        { id: 't2', title: 'Submit the weekly summary', description: null, assignee: him, assignee_id: 'm0', creator: sara, created_by: 'm2', due_at: iso(-2 * 3600e3), status: 'assigned', is_overdue: true, submission_count: 0 },
        { id: 't3', title: 'Draft the incident report', description: null, assignee: sara, assignee_id: 'm2', creator: him, created_by: 'm0', due_at: iso(3 * 86400e3), status: 'assigned', is_overdue: false, submission_count: 0 },
        { id: 't4', title: 'Patch the staging box', description: null, assignee: nour, assignee_id: 'm1', creator: him, created_by: 'm0', due_at: iso(-86400e3), status: 'missed', is_overdue: false, submission_count: 0 },
      ],
    });
  }
  if (p === '/api/tt/recent') {
    // five finished matches, newest first, so the board can be checked full
    const base = Date.now();
    const names = ['Mohamed hamdi', 'Nour', 'Sara', 'Ali', 'Hana'];
    return json(r, {
      results: names.map((n, i) => ({
        winner_name: n,
        score: i === 1 ? '2-0' : '2-1',
        played_at: new Date(base - (i + 1) * 3600e3).toISOString(),
      })),
    });
  }
  if (p === '/api/tasks' || p === '/api/tasks/') {
    // the shape the API really returns: assignee and creator as people, the
    // assigned/submitted/missed statuses, and is_overdue from the server
    const now = Date.now();
    const him = { id: 'm0', display_name: 'Mohamed hamdi', username: 'mohamed' };
    const nour = { id: 'm1', display_name: 'Nour', username: 'nour' };
    const sara = { id: 'm2', display_name: 'Sara', username: 'sara' };
    const iso = (ms) => new Date(now + ms).toISOString();
    return json(r, {
      tasks: [
        { id: 't1', title: 'Review the access log', description: 'Last week only', assignee: him, assignee_id: 'm0', creator: nour, created_by: 'm1', due_at: iso(6 * 3600e3), status: 'assigned', is_overdue: false, submission_count: 0 },
        { id: 't2', title: 'Submit the weekly summary', description: null, assignee: him, assignee_id: 'm0', creator: sara, created_by: 'm2', due_at: iso(-2 * 3600e3), status: 'assigned', is_overdue: true, submission_count: 0 },
        { id: 't3', title: 'Draft the incident report', description: null, assignee: sara, assignee_id: 'm2', creator: him, created_by: 'm0', due_at: iso(3 * 86400e3), status: 'assigned', is_overdue: false, submission_count: 0 },
        { id: 't4', title: 'Patch the staging box', description: null, assignee: nour, assignee_id: 'm1', creator: him, created_by: 'm0', due_at: iso(-86400e3), status: 'missed', is_overdue: false, submission_count: 0 },
      ],
    });
  }
  if (p === '/api/tt/recent') {
    // the winners board: two finished matches, newest first, the way the API
    // returns them, so the lobby can be checked with real-looking rows
    return json(r, {
      results: [
        { winner_name: 'Mohamed hamdi', score: '2-1', played_at: new Date(Date.now() - 3600e3).toISOString() },
        { winner_name: 'Nour', score: '2-0', played_at: new Date(Date.now() - 7200e3).toISOString() },
      ],
    });
  }
  if (/\/positions$/.test(p)) return json(r, { positions: [], stale_after_seconds: 3 });
  if (/\/position$/.test(p)) return json(r, { ok: true });
  if (p === '/api/posts' && q.method === 'POST') {
    // a posted note is kept in memory so a QA run sees its own write come back,
    // which is the only way to check the board's write path end to end
    const b = parse();
    const m = who(q);
    const item = {
      id: 'p' + (POSTS.length + 100),
      text: String(b.text || ''),
      color: b.color || 'NORMAL',
      author: { id: m.id, display_name: m.display_name },
      created_at: new Date().toISOString(),
      reactions: [],
    };
    POSTS.push(item);
    return json(r, item);
  }
  if (p === '/api/posts') {
    // seeded notes in all three colours, so a QA run sees the board the way a
    // team's board looks: an ordinary note, something worth attention, and one
    // the leader marked urgent
    const SEED = [
      { text: 'Section 3 lab report is due Sunday 23:59', color: 'NORMAL', who: 'Karim' },
      { text: 'Meeting moved to 7pm tonight', color: 'ATTENTION', who: 'Mohamed hamdi' },
      { text: 'Server password rotation tomorrow - everyone re-login', color: 'IMPORTANT', who: 'Mohamed hamdi' },
      { text: 'Anyone free to review my pentest writeup?', color: 'NORMAL', who: 'Nour' },
      { text: 'Bring your laptops to the Thursday session', color: 'ATTENTION', who: 'Sara' },
      { text: 'Do not share the deploy link outside the team', color: 'IMPORTANT', who: 'Karim' },
    ];
    const items = SEED.map((x, i) => ({
      id: 'p' + i,
      text: x.text,
      color: x.color,
      author: { id: 'm' + i, display_name: x.who },
      created_at: new Date(Date.now() - i * 3600e3).toISOString(),
      reactions: [],
    }));
    return json(r, { items: POSTS.concat(items), total: POSTS.length + items.length });
  }
  if (p === '/api/board/summary') return json(r, { unseen_posts: 0, total_posts: 0 });
  if (p === '/api/meetings/usage') return json(r, { used: 0, limit: 0 });
  if (p.startsWith('/api/')) return json(r, {});
  if (p === '/config.json') return json(r, { apiBase: '' });

  const file = path.join(DIST, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
  fs.readFile(file, (err, buf) => {
    if (err) { r.statusCode = 404; r.end('not found'); return; }
    /* the built app is split into html, js, css and the model files now, so the
     * stub has to name them the way a static server does - a module script with
     * an octet-stream type is refused by the browser before it runs */
    const type = file.endsWith('.html') ? 'text/html; charset=utf-8'
      : file.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : file.endsWith('.css') ? 'text/css; charset=utf-8'
          : file.endsWith('.json') ? 'application/json'
            : file.endsWith('.svg') ? 'image/svg+xml'
              : file.endsWith('.glb') ? 'model/gltf-binary'
                : file.endsWith('.mp3') ? 'audio/mpeg'
                  : 'application/octet-stream';
    r.setHeader('content-type', type);
    r.end(buf);
  });
});

// the app opens a websocket for positions; this stub has none, so the app
// falls back to its own poll, which is the path a QA run should exercise
server.on('upgrade', (s) => s.destroy());

server.listen(PORT, () => {
  console.log(`qa-stub on http://localhost:${PORT}  (dist: ${DIST})`);
  console.log(`sign in as mohamed (host, m0) or nour (m1), any password`);
  console.log(`start a meeting: curl -X POST "http://localhost:${PORT}/__inject/meeting?min=30&room=0"`);
});
