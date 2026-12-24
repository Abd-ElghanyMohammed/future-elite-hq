/*
 * duel-redaction.test.mjs — the one thing that must never leak.
 *
 * publicView is the whole security of this game. If the tube's order can reach
 * a browser the game is a coin flip with extra steps, so this file does not
 * test a redaction; it attacks one. It takes the fullest state a match can be
 * in - items in hand, a revealed shell, an ejected shell, a sawed barrel, a
 * cuff, a paused seat, a log with entries - and runs it through every path a
 * client can take:
 *
 *   - publicView for seat 0, seat 1, and an onlooker
 *   - matchView for both seats and an onlooker
 *   - the JSON that would go on the wire
 *   - the client's own parser, given a frame a buggy server might send
 *
 * and fails if the order, or anything else that is the server's to know,
 * appears anywhere in it.
 */
import assert from 'node:assert/strict';
import {
  appendLog,
  damage,
  giveItem,
  newGame,
  pause,
  publicView,
  start,
  takeSeat,
  markSeated,
} from '../src/office/duel.js';
import { beginRound, matchView, newMatch, takeSeatInMatch } from '../src/office/duelMatch.js';
import { SERVER, findHidden, parseServer } from '../src/lib/duelProtocol.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    process.stdout.write(`ok   ${name}\n`);
  } catch (err) {
    process.stdout.write(`FAIL ${name}\n     ${err.message}\n`);
    process.exitCode = 1;
  }
}

const SHELLS = new Set(['live', 'blank']);

/* The deepest state the model can be in, so nothing is hidden by a code path
 * that happens to be empty. */
function richMatch() {
  let m = newMatch({ id: 'match-redaction' });
  m = takeSeatInMatch(m, 0, { memberId: 'm-a', name: 'A' });
  m = takeSeatInMatch(m, 1, { memberId: 'm-b', name: 'B' });
  /* Round one is two health with both charges faded, so one hit ends it. This
   * fixture wants damage, items and a pause in the same state, so it plays two
   * rounds and keeps the second one. */
  const first = beginRound(m, {
    tube: ['live', 'blank', 'live', 'blank', 'live', 'blank'],
    rng: () => 0.1,
    now: 1000,
  }).match;
  const round2 = beginRound({ ...first, phase: 'between', roundWins: [0, 0] }, {
    tube: ['live', 'blank', 'live', 'blank', 'live', 'blank'],
    rng: () => 0.1,
    now: 1000,
  }).match;
  let game = round2.game;
  game = giveItem(game, 0, 'beer');
  game = giveItem(game, 0, 'glass');
  game = giveItem(game, 1, 'saw');
  game = damage(game, 1, 1, 1100);
  game = appendLog(game, { kind: 'shot', seat: 0, detail: 'live', now: 1200 });
  game = { ...game, revealedTo: 0, ejected: 'blank', sawed: true, cuffed: 1 };
  game = pause(game, 0, 'away', 1300);
  return { ...round2, game, away: [{ since: 1300, deadline: 61300 }, null] };
}

/* The attack: walk the whole object and refuse any array of shells (that is an
 * order, however it got here) and any array under a name that means "the order".
 * A `tube` object carrying counts is what a view is supposed to have. */
function scan(value, path = '') {
  if (Array.isArray(value)) {
    if (value.length > 1 && value.every((v) => SHELLS.has(v))) return `${path}[]`;
    for (let i = 0; i < value.length; i += 1) {
      const hit = scan(value[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  for (const [key, child] of Object.entries(value)) {
    const here = path ? `${path}.${key}` : key;
    if (/^(stack|order|deck|shells|chambered)$/i.test(key) && Array.isArray(child)) return here;
    const hit = scan(child, here);
    if (hit) return hit;
  }
  return null;
}

const VIEWS = () => {
  const match = richMatch();
  return {
    match,
    views: {
      'publicView seat 0': publicView(match.game, 0),
      'publicView seat 1': publicView(match.game, 1),
      'publicView onlooker': publicView(match.game, null),
      'matchView seat 0': matchView(match, 0),
      'matchView seat 1': matchView(match, 1),
      'matchView onlooker': matchView(match, null),
    },
  };
};

test('no view carries an order, a stack or anything shaped like one', () => {
  const { views } = VIEWS();
  for (const [name, view] of Object.entries(views)) {
    const hit = scan(view, name);
    assert.equal(hit, null, `${name} leaks at ${hit}`);
    const wire = scan(JSON.parse(JSON.stringify(view)), name);
    assert.equal(wire, null, `${name} leaks once serialised at ${wire}`);
  }
});

test('the counts a player is entitled to are still there', () => {
  const { views } = VIEWS();
  assert.deepEqual(views['publicView seat 0'].tube, { left: 6, live: 3, blank: 3 });
  assert.equal(views['publicView seat 0'].phase, 'paused');
  assert.deepEqual(views['publicView seat 0'].seats[0].items, ['beer', 'glass']);
  assert.equal(views['publicView seat 0'].sawed, true);
  assert.equal(views['publicView seat 0'].cuffed, 1);
  assert.equal(views['publicView seat 0'].ejected, 'blank');
});

test('the chambered shell reaches only the seat that looked', () => {
  const { views } = VIEWS();
  assert.equal(views['publicView seat 0'].chamber, 'live');
  assert.equal(views['publicView seat 1'].chamber, null);
  assert.equal(views['publicView onlooker'].chamber, null);
  assert.equal(views['matchView seat 1'].game.chamber, null);
});

test('nothing is revealed before anybody looks, in any phase', () => {
  let g = newGame({ id: 'g' });
  g = takeSeat(g, 0, { memberId: 'm-a', name: 'A' });
  g = takeSeat(g, 1, { memberId: 'm-b', name: 'B' });
  g = markSeated(g, 0);
  g = markSeated(g, 1);
  const { state } = start(g, { tube: ['blank', 'live'], first: 0 });
  for (const seat of [0, 1, null]) {
    assert.equal(publicView(state, seat).chamber, null);
    assert.equal(scan(publicView(state, seat)), null);
  }
});

test("the phone's call reaches the seat that paid for it and no one else", () => {
  const state = { ...richMatch().game, called: { seat: 0, index: 2, shell: 'live' } };
  assert.deepEqual(publicView(state, 0).called, { index: 2, shell: 'live' });
  assert.equal(publicView(state, 1).called, null, 'the other seat is told nothing');
  assert.equal(publicView(state, null).called, null, 'and a spectator is told nothing');
  assert.equal(scan(publicView(state, 1)), null, 'no order leaks with it');
});

test('publicView has exactly the fields it is allowed to have', () => {
  const view = publicView(richMatch().game, 0);
  assert.deepEqual(Object.keys(view).sort(), [
    'called', 'chamber', 'cuffed', 'ejected', 'id', 'jammed', 'legal', 'load', 'log', 'paused',
    'phase',
    'rules', 'sawed', 'seats', 'steal', 'tube', 'turn', 'updatedAt', 'winner', 'you',
  ]);
  assert.deepEqual(Object.keys(view.seats[0]).sort(), [
    'faded', 'hp', 'hpMax', 'index', 'items', 'memberId', 'name', 'seated',
  ]);
  assert.deepEqual(Object.keys(view.rules).sort(), ['damage', 'faded', 'hpMax', 'itemSlots']);
});

test('matchView has exactly the fields it is allowed to have', () => {
  const view = matchView(richMatch(), 1);
  assert.deepEqual(Object.keys(view).sort(), [
    'away', 'bestOf', 'cancelledBy', 'game', 'holdSeconds', 'id', 'inviteSeconds', 'items',
    'medicineHealChance', 'phase', 'round', 'roundWins', 'rounds', 'rules', 'seats',
    'stealSeconds', 'updatedAt', 'winner', 'you',
  ]);
});

test('a seat that is not playing gets no legal actions and no reveal', () => {
  const match = richMatch();
  const view = matchView(match, null);
  assert.equal(view.you, null);
  assert.deepEqual(view.game.legal, []);
  assert.equal(view.game.chamber, null);
  const other = matchView(match, 0);
  assert.ok(Array.isArray(other.game.legal));
  assert.deepEqual(matchView(match, 1).game.legal, []);
});

test('the client refuses a state frame that carries the order, even from a buggy server', () => {
  const match = richMatch();
  const honest = { type: SERVER.STATE, match: matchView(match, 0) };
  assert.ok(parseServer(JSON.stringify(honest)), 'an honest frame is accepted');

  const leaky = {
    type: SERVER.STATE,
    match: { ...matchView(match, 0), game: { ...matchView(match, 0).game, tube: ['live', 'blank'] } },
  };
  assert.equal(parseServer(JSON.stringify(leaky)), null, 'a frame with the order is refused');

  const renamed = {
    type: SERVER.STATE,
    match: { ...matchView(match, 0), future: { order: ['blank', 'live', 'blank'] } },
  };
  assert.equal(parseServer(JSON.stringify(renamed)), null, 'a renamed order is refused too');
});

test('findHidden is what both the parser and this test agree a leak looks like', () => {
  assert.equal(findHidden({ tube: { left: 3, live: 2, blank: 1 } }), null);
  assert.ok(findHidden({ game: { tube: ['live', 'blank'] } }));
  assert.ok(findHidden({ stack: ['blank', 'live', 'blank'] }));
  assert.ok(findHidden({ a: { b: [{ c: 'x' }, ['live', 'blank']] } }));
  assert.equal(findHidden({ shell: 'live', eject: 'blank' }), null, 'one fired shell is not an order');
});

test('every server message the client knows is one it can act on', () => {
  for (const type of Object.values(SERVER)) {
    if (type === SERVER.PONG) continue;
    const frame = { type };
    if (type === SERVER.ONLINE) frame.members = [];
    if (type === SERVER.STATE || type === SERVER.ENDED) frame.match = { id: 'm' };
    if (type === SERVER.INVITED) frame.challenge = { id: 'c' };
    if (type === SERVER.EVENT) frame.event = { kind: 'toss' };
    if (type === SERVER.ERROR) frame.code = 'not_legal';
    assert.ok(parseServer(JSON.stringify(frame)), `${type} parses`);
  }
  assert.equal(parseServer(JSON.stringify({ type: 'duel.somethingelse' })), null);
});

process.stdout.write(`\n${passed} checks passed\n`);
