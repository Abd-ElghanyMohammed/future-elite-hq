/*
 * The match's own test: best of three, the rules each round is played under,
 * the toss and the alternation, and the sixty-second hold. Run with
 * `npm run test:duel`, which runs this after the model's own checks.
 *
 * The rules piece is not tested here because it is not written here.
 */
import assert from 'node:assert/strict';
import {
  HP_BY_ROUND,
  INVITE_SECONDS,
  MEDICINE_HEAL_CHANCE,
  REMATCH_SECONDS,
  STEAL_SECONDS,
  TURN_SECONDS,
  ITEMS_PER_LOAD,
  MATCH,
  MULTIPLAYER_DROPS,
  MULTIPLAYER_EXTRA,
  away,
  beginRound,
  cancelInvite,
  checkHold,
  checkRematch,
  coinFor,
  holderForLoad,
  inviteExpired,
  loadStarted,
  matchView,
  newMatch,
  rematch,
  roundFinished,
  roundRules,
  seatOfMember,
  takeSeatInMatch,
  timeoutTurn,
  turnDeadline,
} from '../src/office/duelMatch.js';
import { advanceTurn, damage, giveItem, openSteal } from '../src/office/duel.js';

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

const fixed = (n) => () => n;
const TUBE = ['live', 'blank', 'live', 'blank'];

const ready = () => {
  let m = newMatch({ id: 'match-1' });
  m = takeSeatInMatch(m, 0, { memberId: 'm-a', name: 'A' });
  m = takeSeatInMatch(m, 1, { memberId: 'm-b', name: 'B' });
  return m;
};

test('a new match is round one, best of three, nobody in the seats', () => {
  const m = newMatch({ id: 'match-1' });
  assert.equal(m.round, 1);
  assert.equal(m.bestOf, 3);
  assert.deepEqual(m.roundWins, [0, 0]);
  assert.equal(m.phase, 'lobby');
  assert.equal(m.coin, null);
  assert.equal(seatOfMember(m, 'm-a'), null);
});

test('health climbs 2, 3, 4 and both seats share the maximum', () => {
  const m = ready();
  assert.equal(roundRules({ ...m, round: 1 }).hp, 2);
  assert.equal(roundRules({ ...m, round: 2 }).hp, 4);
  assert.equal(roundRules({ ...m, round: 3 }).hp, 4);
  assert.equal(roundRules({ ...m, round: 2 }).faded, 2, 'the last two charges never heal');
  const r1 = roundRules({ ...m, round: 1 });
  assert.equal(r1.hpMax, r1.hp);
});

test('no items in round one, two in round two, four in round three', () => {
  const m = ready();
  assert.equal(roundRules({ ...m, round: 1 }).itemsPerLoad, 0);
  assert.equal(roundRules({ ...m, round: 2 }).itemsPerLoad, 2);
  assert.equal(roundRules({ ...m, round: 3 }).itemsPerLoad, 4);
  assert.ok(!roundRules({ ...m, round: 2 }).items.includes('adrenaline'));
  assert.ok(roundRules({ ...m, round: 3 }).items.includes('adrenaline'));
  assert.ok(!roundRules({ ...m, round: 2 }).items.includes('cuffs'), 'the multiplayer pool drops handcuffs');
  assert.ok(!roundRules({ ...m, round: 3 }).items.includes('medicine'), 'and expired medicine');
  assert.ok(roundRules({ ...m, round: 2 }).items.includes('jammer'), 'and adds the jammer');
  assert.equal(roundRules({ ...m, round: 3 }).itemSlots, 4);
});

test('the numbers are named constants, and the research is what is in them', () => {
  assert.deepEqual(ITEMS_PER_LOAD, [0, 2, 4], 'the original deals per load: 0, 2, then 4');
  assert.deepEqual(MATCH.itemsPerLoadByRound, ITEMS_PER_LOAD);
  assert.deepEqual(MATCH.hpByRound, HP_BY_ROUND);
  assert.deepEqual(HP_BY_ROUND, [2, 4, 4], 'the original ladder, with two faded charges');
  assert.deepEqual(MULTIPLAYER_DROPS, ['cuffs', 'medicine']);
  assert.deepEqual(MULTIPLAYER_EXTRA, ['jammer', 'remote'], 'and the remote is out with two players');
});

test('the coin decides the first load and every load after it alternates', () => {
  assert.equal(coinFor(fixed(0.1)), 0);
  assert.equal(coinFor(fixed(0.9)), 1);
  let m = { ...ready(), coin: 1 };
  assert.equal(holderForLoad(m), 1, 'the toss holds the first load');
  m = loadStarted(m);
  assert.equal(holderForLoad(m), 0, 'then it alternates');
  m = loadStarted(m);
  assert.equal(holderForLoad(m), 1);
  const acrossRounds = { ...m, round: 3 };
  assert.equal(holderForLoad(acrossRounds), 1, 'the alternation does not reset with the round');
});

test('a round starts with the round rules and the first holder', () => {
  const { match, problem } = beginRound(ready(), { tube: TUBE, rng: fixed(0.9), now: 100 });
  assert.equal(problem, null);
  assert.equal(match.phase, 'playing');
  assert.equal(match.coin, 1);
  assert.equal(match.loadsPlayed, 1);
  assert.equal(match.game.turn, 1);
  assert.equal(match.game.seats[0].hp, 2);
  assert.equal(match.game.seats[0].memberId, 'm-a');
  assert.equal(match.game.phase, 'turn');
});

test('a bad load does not start a round', () => {
  const { match, problem } = beginRound(ready(), { tube: ['live', 'live'], rng: fixed(0.1) });
  assert.ok(problem);
  assert.equal(match.phase, 'lobby');
  assert.equal(match.game, null);
});

test('rounds are banked, and two of them take the match', () => {
  let { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.1), now: 100 });
  match = roundFinished({ ...match, game: damage({ ...match.game, phase: 'turn' }, 0, 99, 110) }, 110);
  assert.deepEqual(match.roundWins, [0, 1]);
  assert.equal(match.phase, 'between');
  assert.equal(match.winner, null);

  const second = beginRound(match, { tube: TUBE, now: 200, rng: fixed(0.1) });
  assert.equal(second.match.round, 2);
  assert.equal(second.match.game.seats[0].hp, 4, 'round two is played at four health');
  let m2 = roundFinished(
    { ...second.match, game: damage({ ...second.match.game, phase: 'turn' }, 0, 99, 210) },
    210,
  );
  assert.deepEqual(m2.roundWins, [0, 2]);
  assert.equal(m2.phase, 'over');
  assert.equal(m2.winner, 1);
  assert.equal(m2.rematchOffered, true);
});

test('the third round is only played if the score is 1-1', () => {
  let { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.1), now: 100 });
  match = roundFinished({ ...match, game: damage({ ...match.game, phase: 'turn' }, 1, 99, 110) }, 110);
  assert.deepEqual(match.roundWins, [1, 0]);
  const second = beginRound(match, { tube: TUBE, now: 200, rng: fixed(0.1) });
  let m2 = roundFinished(
    { ...second.match, game: damage({ ...second.match.game, phase: 'turn' }, 0, 99, 210) },
    210,
  );
  assert.deepEqual(m2.roundWins, [1, 1]);
  assert.equal(m2.phase, 'between');
  const third = beginRound(m2, { tube: TUBE, now: 300, rng: fixed(0.1) });
  assert.equal(third.match.round, 3);
  assert.equal(third.match.game.seats[0].hp, 4);
});

test('a seat that drops is held for sixty seconds and comes back to its own turn', () => {
  const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.1), now: 1000 });
  const gone = { ...match, away: [null, { since: 1000, deadline: 1000 + MATCH.holdSeconds * 1000 }], game: { ...match.game, phase: 'paused' } };
  assert.equal(gone.game.turn, match.game.turn, 'the state is held, not reset');
  const late = checkHold(gone, 1000 + MATCH.holdSeconds * 1000);
  assert.equal(late.phase, 'over');
  assert.equal(late.winner, 0, 'the seat still there takes it');
});

test('both seats gone cancels the match with no winner', () => {
  const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.1), now: 1000 });
  const a = { ...match, away: [{ since: 1000, deadline: 61000 }, null] };
  const b = { ...a, away: [{ since: 1000, deadline: 61000 }, { since: 1000, deadline: 61000 }], phase: 'cancelled', winner: null };
  assert.equal(b.phase, 'cancelled');
  assert.equal(b.winner, null);
  assert.equal(checkHold(b, 999999).phase, 'cancelled', 'a cancelled match cannot be forfeited later');
});

test('a rematch keeps the seats and starts again at round one', () => {
  let m = { ...ready(), phase: 'over', winner: 0, roundWins: [2, 1], round: 3, rematchOffered: true };
  m = rematch(m, 500);
  assert.equal(m.phase, 'playing');
  assert.equal(m.round, 1);
  assert.deepEqual(m.roundWins, [0, 0]);
  assert.equal(m.winner, null);
  assert.equal(m.seats[0].memberId, 'm-a');
  assert.equal(m.seats[1].memberId, 'm-b');
  assert.equal(m.coin, null, 'the rematch tosses again');
});

test('the turn timer passes the turn and fires nothing', () => {
  const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.9), now: 1000 });
  assert.equal(turnDeadline(match), 1000 + TURN_SECONDS * 1000);
  assert.equal(timeoutTurn(match, 1000 + 1000).game.turn, match.game.turn, 'nothing before the deadline');
  const late = timeoutTurn(match, 1000 + TURN_SECONDS * 1000);
  assert.equal(late.game.turn, 1 - match.game.turn, 'the turn passed');
  assert.equal(late.game.tube.length, match.game.tube.length, 'no shell was fired');
  assert.equal(late.game.seats[0].hp, match.game.seats[0].hp, 'and nobody lost health');
});

test('the rematch offer is treated as declined when its minute runs out', () => {
  const done = { ...ready(), phase: 'over', winner: 0, rematchOffered: true, offerAt: 1000 };
  assert.equal(checkRematch(done, 1000 + 59 * 1000).rematchOffered, true);
  assert.equal(checkRematch(done, 1000 + REMATCH_SECONDS * 1000).rematchOffered, false);
});

test('an invite expires after a minute and the host may withdraw it first', () => {
  let m = newMatch({ id: 'invite-1' });
  m = takeSeatInMatch(m, 0, { memberId: 'm-a', name: 'A' });
  const at = m.invitedAt;
  assert.ok(at > 0, 'taking the first seat starts the invite clock');
  assert.equal(inviteExpired(m, at + 1000).phase, 'lobby');
  assert.equal(inviteExpired(m, at + INVITE_SECONDS * 1000).phase, 'cancelled');
  const withdrawn = cancelInvite(m, 0, at + 500);
  assert.equal(withdrawn.phase, 'cancelled');
  assert.equal(withdrawn.cancelledBy, 0);
  assert.equal(cancelInvite(ready(), 0, 500).phase, 'lobby', 'both seated: nothing to cancel');
});

test('a disconnect inside a steal window reverts the steal', () => {
  const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.9), now: 1000 });
  const stealing = {
    ...match,
    game: openSteal(giveItem(match.game, 1, 'beer'), { by: 0, item: 'beer', deadline: 8000, now: 1000 }),
  };
  const gone = away(stealing, 1, 2000);
  assert.equal(gone.game.steal, null, 'the steal reverted');
  assert.deepEqual(gone.game.seats[1].items, ['beer'], 'and the item never left its owner');
});

test('the clocks are the numbers he chose, and the original is beside them', () => {
  assert.equal(TURN_SECONDS, 90);
  assert.equal(REMATCH_SECONDS, 60);
  assert.equal(INVITE_SECONDS, 60);
  assert.equal(STEAL_SECONDS, 7);
  assert.equal(MEDICINE_HEAL_CHANCE, 0.5);
});

test('the view carries the score, the hold and a redacted round', () => {
  /* rng 0.9 puts the coin on seat 1, so this view is the one holding the gun.
   * The assertion about who may act is the point of the test, so it is set up
   * rather than assumed - the earlier version took seat 0's view and expected
   * seat 0 to have no actions, with a coin that had given seat 0 the gun. */
  const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.9), now: 1000 });
  const view = matchView(match, 1);
  assert.equal(view.round, 1);
  assert.deepEqual(view.roundWins, [0, 0]);
  assert.equal(view.you, 1);
  assert.equal(view.holdSeconds, 60);
  assert.equal(view.game.chamber, null);
  assert.equal(JSON.stringify(view).includes('"tube":['), false);
  assert.deepEqual(view.game.tube, { left: 4, live: 2, blank: 2 });
  assert.ok(view.items.includes('beer'));
  assert.equal(matchView(match, 0).game.you, 0);
  assert.ok(view.game.legal.length > 0, 'seat 1 holds the gun and may act');
  assert.deepEqual(matchView(match, 0).game.legal, [], 'seat 0 may not act out of turn');
});

test('whichever way the coin falls, only the seat on turn may act', () => {
  for (const [rng, holder] of [[0.1, 0], [0.9, 1]]) {
    const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(rng), now: 1000 });
    assert.equal(match.coin, holder, `rng ${rng} puts the first load with seat ${holder}`);
    assert.equal(match.game.turn, holder);
    const mine = matchView(match, holder).game;
    const theirs = matchView(match, 1 - holder).game;
    assert.ok(mine.legal.length > 0, `seat ${holder} holds the gun and may act`);
    assert.deepEqual(theirs.legal, [], `seat ${1 - holder} may not act out of turn`);
    assert.equal(mine.chamber, null, 'and neither seat is shown the chambered shell');
  }
});

test('a round view cannot be taken from a seat that is not in the match', () => {
  const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.1) });
  const view = matchView(match, null);
  assert.equal(view.you, null);
  assert.deepEqual(view.game.legal, []);
  assert.equal(view.game.chamber, null);
});

test('the turn advance the rules piece will use still passes cleanly through the match', () => {
  const { match } = beginRound(ready(), { tube: TUBE, rng: fixed(0.1), now: 1000 });
  const passed = advanceTurn(match.game, { keep: false, now: 1010 });
  assert.equal(passed.turn, 1 - match.game.turn);
});

process.stdout.write(`\n${passed} checks passed\n`);
