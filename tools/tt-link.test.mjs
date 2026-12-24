/*
 * tt-link.test.mjs — the wire between the room socket and the game.
 *
 * The socket is opened in one place and the game lives in another, so the two
 * meet through a small link: App hands in the socket's send, the game sends its
 * frames, and messages coming back reach whoever listens. This checks that link
 * on its own, including the case that matters most - no socket at all, where the
 * game must stay local instead of throwing.
 */
import { attachTtSender, sendTt, onTtMessage, dispatchTt, ttAttached } from '../src/lib/ttLink.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); }
};

// with nothing attached the game stays local
check('nothing is attached at the start', !ttAttached());
check('sending with no socket reports false', sendTt({ type: 'tt_challenge', to: 'm2' }) === false);

// attach the socket's send and watch a frame go through it
const sent = [];
const detach = attachTtSender((payload) => { sent.push(payload); return true; });
check('attaching reports attached', ttAttached());
check('a challenge goes out through the socket', sendTt({ type: 'tt_challenge', to: 'm2', mode: '1v1' }) === true);
check('the frame is what the game asked for', sent.length === 1 && sent[0].type === 'tt_challenge' && sent[0].to === 'm2', JSON.stringify(sent));

// a socket that throws must not take the game down with it
const detachThrowing = attachTtSender(() => { throw new Error('socket gone'); });
check('a socket that throws reports false', sendTt({ type: 'tt_ball' }) === false);

// a stale unsubscribe from an older socket must not unhook the newer one
detach();
check('a stale detach leaves the newer socket attached', ttAttached());

// messages from the server reach every listener, and one bad listener is contained
const got = [];
const off = onTtMessage((m) => got.push(m.type));
const offBad = onTtMessage(() => { throw new Error('listener bug'); });
const off2 = onTtMessage((m) => got.push('second:' + m.type));
dispatchTt({ type: 'tt_start', match_id: 'x', seat: 0, players: ['a', 'b'] });
check('both listeners got the message', got.length === 2 && got[0] === 'tt_start' && got[1] === 'second:tt_start', JSON.stringify(got));
off();
off2();
offBad();
got.length = 0;
dispatchTt({ type: 'tt_result' });
check('unsubscribed listeners hear nothing', got.length === 0);

// detaching the socket leaves the game local again
detachThrowing();
check('detaching clears the sender', !ttAttached());
check('sending after detach reports false', sendTt({ type: 'tt_ball' }) === false);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
