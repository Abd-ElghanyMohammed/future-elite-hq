/*
 * duel-client.test.mjs — the client's own state, without a socket or a browser.
 *
 * duelClient.reduce is the whole of the client's logic: one server message in,
 * one state out. The panel draws that state and nothing else, so if the reducer
 * is right the panel cannot offer a move the server did not.
 *
 *   node tools/duel-client.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EMPTY, inviteable, myActions, myTurn, panelMode, reduce } from '../src/lib/duelClient.js';
import { ERRORS, SERVER } from '../src/lib/duelProtocol.js';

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

const VIEWS = JSON.parse(fs.readFileSync(new URL('./fixtures/duel-views.json', import.meta.url), 'utf8'));
const SELF = 'm-a';

test('the online list arrives with the connection and clears an error', () => {
  const state = reduce({ ...EMPTY, error: { code: 'x', detail: 'y' } }, {
    type: SERVER.ONLINE,
    members: [{ id: 'm-a', name: 'A' }, { id: 'm-b', name: 'B' }],
  });
  assert.equal(state.connected, true);
  assert.equal(state.online.length, 2);
  assert.equal(state.error, null);
});

test('a member may not invite themselves, and nobody while a match is on', () => {
  const state = { ...EMPTY, connected: true, online: [{ id: 'm-a', name: 'A' }, { id: 'm-b', name: 'B' }] };
  assert.deepEqual(inviteable(state, SELF).map((m) => m.id), ['m-b']);
  const playing = { ...state, match: { phase: 'playing' } };
  assert.deepEqual(inviteable(playing, SELF), [], 'a match on means no inviting');
});

test('the panel says what is happening, in four states and no more', () => {
  assert.equal(panelMode(EMPTY, SELF), 'offline');
  assert.equal(panelMode({ ...EMPTY, connected: true }, SELF), 'idle');
  assert.equal(panelMode({ ...EMPTY, connected: true, invite: { id: 'c', from: 'm-b', name: 'B' } }, SELF), 'invited');
  assert.equal(panelMode({ ...EMPTY, connected: true, match: { id: 'x', phase: 'playing' } }, SELF), 'table');
});

test('a state frame puts the match on the panel and answers the invite', () => {
  const state = reduce(
    { ...EMPTY, connected: true, invite: { id: 'c', from: 'm-b', name: 'B' } },
    { type: SERVER.STATE, match: VIEWS['matchView seat 0'] },
  );
  assert.equal(state.invite, null, 'the invite is answered by the match itself');
  assert.equal(state.match.id, VIEWS['matchView seat 0'].id);
});

test('the end of a match leaves the result and stops offering moves', () => {
  const state = reduce(
    { ...EMPTY, connected: true, match: VIEWS['matchView seat 0'] },
    { type: SERVER.ENDED, match: VIEWS['matchView seat 0'], winner: 0 },
  );
  assert.equal(state.match.phase, 'over');
  assert.equal(state.invite, null);
  assert.deepEqual(inviteable(state, SELF), [], 'and the panel goes back to the online list');
});

test('an error shows until the next thing the server says', () => {
  const withError = reduce({ ...EMPTY, connected: true }, { type: SERVER.ERROR, code: 'invite_declined', detail: 'They said no.' });
  assert.equal(withError.error.code, 'invite_declined');
  const cleared = reduce(withError, { type: SERVER.ONLINE, members: [] });
  assert.equal(cleared.error, null);
});

test('the moves on the panel are the server list, and only on your turn', () => {
  const mine = VIEWS['matchView running'];
  const playing = { ...EMPTY, match: mine };
  assert.equal(myTurn(playing), true);
  assert.ok(myActions(playing).length > 0, 'a running round offers its seat a move');

  const theirs = { ...EMPTY, match: { ...mine, game: { ...mine.game, turn: 1 - mine.you } } };
  assert.equal(myTurn(theirs), false, 'not your turn');
  assert.deepEqual(myActions({ ...EMPTY, match: null }), [], 'and no match, no moves');
});

test('a client that is not in a seat is offered nothing', () => {
  const view = VIEWS['matchView onlooker'];
  const state = { ...EMPTY, match: { ...view, phase: 'playing' } };
  assert.deepEqual(myActions(state), []);
  assert.equal(myTurn(state), false);
});

test('the client knows the code the host gets when an invite is declined', () => {
  assert.equal(ERRORS.INVITE_DECLINED, 'invite_declined');
  for (const code of Object.values(ERRORS)) assert.equal(typeof code, 'string');
});

test('a withdrawn invite stops being offered', () => {
  const invited = reduce(
    { ...EMPTY, connected: true },
    { type: SERVER.INVITED, challenge: { id: 'c1', from: 'm-b', name: 'B', expires: 1 } },
  );
  assert.equal(panelMode(invited), 'invited');
  const gone = reduce(invited, { type: SERVER.WITHDRAWN, challenge: 'c1' });
  assert.equal(gone.invite, null);
  assert.equal(panelMode(gone), 'idle');
});

test('a withdrawal for another invite leaves this one alone', () => {
  const invited = reduce(
    { ...EMPTY, connected: true },
    { type: SERVER.INVITED, challenge: { id: 'c1', from: 'm-b', name: 'B', expires: 1 } },
  );
  const other = reduce(invited, { type: SERVER.WITHDRAWN, challenge: 'c2' });
  assert.equal(other.invite.id, 'c1');
});

process.stdout.write(`\n${passed} checks passed\n`);
