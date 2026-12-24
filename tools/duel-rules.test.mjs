/*
 * The rules piece's own test: the load, the deal, the trigger pull and the
 * items, played through duelRules.js the way the server will play them. Run
 * with `npm run test:rules`, or as part of `npm test`.
 *
 * Everything here is a whole round or a whole exchange, not a unit of a
 * function: a shot that empties the tube is checked for the reload, the holder
 * and the health it left behind, because those are the things that go wrong.
 */
import assert from 'node:assert/strict';
import {
  DEFAULT_LOAD,
  dealItems,
  loadTube,
  resolveShot,
  useItem,
} from '../src/office/duelRules.js';
import { beginRound, newMatch, roundRules, takeSeatInMatch } from '../src/office/duelMatch.js';
import { checkTube, giveItem, publicView } from '../src/office/duel.js';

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

/* A fixed rng: the same sequence every run, so a shuffle is reproducible. */
const seq = (...values) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};
const fixed = (n) => () => n;

const ready = () => {
  let m = newMatch({ id: 'match-1' });
  m = takeSeatInMatch(m, 0, { memberId: 'm-a', name: 'A' });
  m = takeSeatInMatch(m, 1, { memberId: 'm-b', name: 'B' });
  return m;
};

/* A round already running: the tube is fixed, so every expectation below is
 * about the rules and not about the shuffle. */
const started = ({ tube = ['live', 'blank', 'live', 'blank'], first = 0, round = 1 } = {}) => {
  /* beginRound decides the round number: round one from the lobby, the next one
   * from between rounds. A test that wants round two arrives from between
   * rounds having played one. */
  const before = {
    ...ready(),
    round: Math.max(1, round - 1),
    coin: first,
    phase: round > 1 ? 'between' : 'lobby',
  };
  const { match, problem } = beginRound(before, { tube, now: 0, rng: fixed(0.5) });
  assert.equal(problem, null, `the round started: ${problem}`);
  return match;
};

/* ---- the load ----------------------------------------------------------- */

test('a generated load is half live, at least one of each, and legal', () => {
  for (const count of [2, 3, 4, 5, 6, 7, 8]) {
    const tube = loadTube({ count, rng: fixed(0.42) });
    assert.equal(tube.length, count, `${count} shells`);
    const live = tube.filter((s) => s === 'live').length;
    assert.equal(live, Math.max(1, Math.floor(count / 2)), 'half live, rounded down');
    assert.equal(checkTube(tube), null, 'and the model accepts it');
  }
});

test('a load size outside the tube is clamped, not trusted', () => {
  assert.equal(loadTube({ count: 1 }).length, 2);
  assert.equal(loadTube({ count: 99 }).length, 8);
  assert.equal(loadTube({ count: 'x' }).length, DEFAULT_LOAD);
  assert.equal(loadTube().length, DEFAULT_LOAD);
});

test('the shuffle changes the order and a broken rng cannot break the load', () => {
  const low = loadTube({ count: 8, rng: seq(0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9) });
  const high = loadTube({ count: 8, rng: seq(0, 0, 0, 0, 0, 0, 0) });
  assert.notDeepEqual(low, high, 'different rng, different order');
  assert.equal(checkTube(low), null);
  assert.equal(checkTube(high), null);
  const ones = loadTube({ count: 4, rng: fixed(1) });
  assert.equal(checkTube(ones), null, 'an rng that returns 1 is still inside the tube');
});

/* ---- the deal ----------------------------------------------------------- */

test('a load deals nothing in round one, two in round two and four in round three', () => {
  const at = (round) => dealItems({ match: { ...ready(), round, game: null }, seat: 0, rng: fixed(0) });
  assert.deepEqual(at(1), [], 'no items in round one');
  assert.equal(at(2).length, 2, 'two per load from round two');
  assert.equal(at(3).length, 4, 'four per load in the final round');
});

test('the deal never passes the four a seat can hold, and draws from the round pool', () => {
  const match = { ...ready(), round: 3, game: null };
  const pool = roundRules(match).items;
  const dealt = dealItems({ match, seat: 0, rng: fixed(0.999) });
  assert.ok(dealt.every((id) => pool.includes(id)), 'every item came from the round pool');
  assert.ok(!dealt.includes('medicine') && !dealt.includes('jammer'), 'and the dropped items are gone');

  const round = started({ round: 3 });
  let game = round.game;
  game = giveItem(giveItem(game, 0, 'beer'), 0, 'saw');
  game = giveItem(game, 0, 'glass');
  const short = dealItems({ match: { ...round, game }, seat: 0, rng: fixed(0) });
  assert.equal(short.length, 1, 'one slot left, one item dealt');
});

/* ---- the trigger pull --------------------------------------------------- */

test('a blank at yourself keeps the turn and the tube shrinks', () => {
  const match = started({ tube: ['blank', 'live', 'live', 'blank'] });
  const out = resolveShot({ match, game: match.game }, { by: 0, at: 'self' });
  assert.equal(out.problem, null);
  assert.equal(out.game.turn, 0, 'the turn stayed');
  assert.equal(out.game.tube.length, 3, 'one shell left the tube');
  assert.equal(out.game.seats[0].hp, out.game.seats[0].hpMax, 'a blank costs nothing');
  assert.ok(out.events.some((e) => e.kind === 'shot' && e.shell === 'blank'));
});

test('a live at the other seat takes one health and passes the turn', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 2 });
  const out = resolveShot({ match, game: match.game }, { by: 0, at: 'other' });
  assert.equal(out.game.seats[1].hp, out.game.seats[1].hpMax - 1);
  assert.equal(out.game.turn, 1, 'the turn moved');
  assert.ok(out.events.some((e) => e.kind === 'damage' && e.seat === 1 && e.amount === 1));
});

test('a live at yourself costs the health and the turn', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 2 });
  const out = resolveShot({ match, game: match.game }, { by: 0, at: 'self' });
  assert.equal(out.game.seats[0].hp, out.game.seats[0].hpMax - 1);
  assert.equal(out.game.turn, 1);
});

test('the saw doubles the next live shell and dies with the turn', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 3 });
  const sawed = useItem({ match, game: giveItem(match.game, 0, 'saw') }, { by: 0, item: 'saw' });
  assert.equal(sawed.problem, null);
  assert.equal(sawed.game.sawed, true);
  const out = resolveShot({ match: sawed.match, game: sawed.game }, { by: 0, at: 'other' });
  assert.equal(out.game.seats[1].hp, out.game.seats[1].hpMax - 2, 'two points came off');
  assert.equal(out.game.sawed, false, 'and the barrel regrew when the turn ended');
});

test('only the seat whose turn it is may shoot, and only at self or other', () => {
  const match = started();
  assert.equal(resolveShot({ match, game: match.game }, { by: 1, at: 'other' }).problem, 'it is not your turn');
  assert.equal(resolveShot({ match, game: match.game }, { by: 0, at: 'sky' }).problem, 'a shot is at self or other');
});

test('the last shell of a load reloads, alternates the holder and keeps the health', () => {
  const match = started({ tube: ['blank', 'live'], round: 2 });
  const first = resolveShot({ match, game: match.game }, { by: 0, at: 'self' });
  assert.equal(first.game.turn, 0, 'a blank at yourself kept the turn inside the load');
  const out = resolveShot({ match: first.match, game: first.game }, { by: 0, at: 'self' });
  assert.equal(out.game.tube.length, DEFAULT_LOAD, 'a new load went in');
  assert.equal(out.game.load, match.game.load + 1, 'the round counted the load');
  assert.equal(out.game.turn, 1, 'the alternation gave it to the other seat');
  assert.equal(out.match.loadsPlayed, 2, 'and the match counted it too');
  assert.equal(out.game.seats[0].hp, first.game.seats[0].hp - 1, 'the live shell cost its point');
  assert.ok(out.game.seats[0].hp < out.game.seats[0].hpMax, 'and the reload did not put it back');
  assert.ok(out.events.some((e) => e.kind === 'reload'));
});

test('a round ends on a live shell that takes the last health, and the match banks it', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 1 });
  const sawed = useItem({ match, game: giveItem(match.game, 0, 'saw') }, { by: 0, item: 'saw' });
  const out = resolveShot({ match: sawed.match, game: sawed.game }, { by: 0, at: 'other' });
  assert.equal(out.game.phase, 'over');
  assert.equal(out.game.winner, 0);
  assert.ok(out.events.some((e) => e.kind === 'round' && e.winner === 0));
  assert.deepEqual(out.match.roundWins, [1, 0], 'the round went on the score');
  assert.equal(out.match.phase, 'between', 'and the match wants a second round');
});

test('the second round win ends the match, not the round', () => {
  let match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 1 });
  match = { ...match, roundWins: [1, 0] };
  const sawed = useItem({ match, game: giveItem(match.game, 0, 'saw') }, { by: 0, item: 'saw' });
  const out = resolveShot({ match: sawed.match, game: sawed.game }, { by: 0, at: 'other' });
  assert.equal(out.match.phase, 'over');
  assert.equal(out.match.winner, 0);
  assert.ok(out.events.some((e) => e.kind === 'match' && e.winner === 0), 'the screen is told the match is over');
});

/* ---- the items ---------------------------------------------------------- */

test('a cigarette heals one and clamps at the maximum', () => {
  const match = started({ round: 3 });
  const hurt = {
    ...match,
    game: { ...match.game, seats: match.game.seats.map((s) => (s.index === 0 ? { ...s, hp: 2 } : s)) },
  };
  const healed = useItem({ match: hurt, game: giveItem(hurt.game, 0, 'cigarettes') }, { by: 0, item: 'cigarettes' });
  assert.equal(healed.game.seats[0].hp, 3);
  const full = useItem({ match, game: giveItem(match.game, 0, 'cigarettes') }, { by: 0, item: 'cigarettes' });
  assert.equal(full.game.seats[0].hp, full.game.seats[0].hpMax, 'at full health it heals nothing');
  assert.ok(!full.game.seats[0].items.includes('cigarettes'), 'and is spent anyway');
});

test('the handcuffs skip the other seat and set the no-repeat mark', () => {
  const match = started({ round: 2 });
  const out = useItem({ match, game: giveItem(match.game, 0, 'cuffs') }, { by: 0, item: 'cuffs' });
  assert.equal(out.game.cuffed, 1);
  assert.equal(out.game.cuffLastBy, 0);
  assert.equal(out.game.turn, 0, 'an item does not end the turn');
});

test('the glass shows the chambered shell to the seat that used it and to nobody else', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 2 });
  const out = useItem({ match, game: giveItem(match.game, 0, 'glass') }, { by: 0, item: 'glass' });
  assert.equal(publicView(out.game, 0).chamber, 'live');
  assert.equal(publicView(out.game, 1).chamber, null);
});

test('a beer ejects the chambered shell and shows it to both', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 2 });
  const out = useItem({ match, game: giveItem(match.game, 0, 'beer') }, { by: 0, item: 'beer' });
  assert.equal(out.game.tube.length, 3);
  assert.equal(out.game.ejected, 'live');
  assert.equal(publicView(out.game, 1).ejected, 'live', 'the other seat sees it too');
  assert.equal(out.game.turn, 0, 'a beer inside the load does not end the turn');
});

test('a beer over the last shell ends the turn and reloads', () => {
  const match = started({ tube: ['blank', 'live'], round: 2 });
  const shot = resolveShot({ match, game: match.game }, { by: 0, at: 'self' });
  const out = useItem({ match: shot.match, game: giveItem(shot.game, 0, 'beer') }, { by: 0, item: 'beer' });
  assert.equal(out.game.tube.length, DEFAULT_LOAD, 'a new load went in');
  assert.equal(out.game.turn, 1, 'and the turn ended with the load');
});

test('the inverter flips the chambered shell', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 2 });
  const out = useItem({ match, game: giveItem(match.game, 0, 'inverter') }, { by: 0, item: 'inverter' });
  assert.equal(out.game.tube[0], 'blank');
  const back = useItem({ match: out.match, game: giveItem(out.game, 0, 'inverter') }, { by: 0, item: 'inverter' });
  assert.equal(back.game.tube[0], 'live');
});

test('the phone names a shell after the chambered one, and only that seat hears it', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 3 });
  const out = useItem({ match, game: giveItem(match.game, 0, 'phone') }, { by: 0, item: 'phone' });
  assert.equal(out.problem, null);
  const called = publicView(out.game, 0).called;
  assert.ok(called && called.index >= 1 && called.index <= 3, 'a position after the chambered shell');
  assert.equal(called.shell, out.game.tube[called.index], 'and the shell that is really there');
  assert.equal(publicView(out.game, 1).called, null, 'the other seat is told nothing');
  assert.equal(publicView(out.game, null).called, null);
});

test('the phone call walks toward the chamber as shells leave, and arrives', () => {
  const tube = ['blank', 'blank', 'blank', 'blank', 'live', 'live', 'live', 'live'];
  const match = started({ tube, round: 3 });
  const out = useItem(
    { match, game: giveItem(match.game, 0, 'phone') },
    { by: 0, item: 'phone', rng: fixed(0.2) },
  );
  assert.equal(publicView(out.game, 0).called.index, 2, 'the third shell from the chamber');
  const shot = resolveShot({ match: out.match, game: out.game }, { by: 0, at: 'self' });
  assert.equal(publicView(shot.game, 0).called.index, 1, 'one closer');
  const shot2 = resolveShot({ match: shot.match, game: shot.game }, { by: 0, at: 'self' });
  assert.equal(publicView(shot2.game, 0).called, null, 'the call is spent');
  assert.equal(publicView(shot2.game, 0).chamber, 'blank', 'and the seat knows the chambered shell');
  assert.equal(publicView(shot2.game, 1).chamber, null, 'the other seat still does not');
});

test('adrenaline takes one of the other seat items and uses it at once', () => {
  const match = started({ round: 3 });
  let game = giveItem(match.game, 0, 'adrenaline');
  game = giveItem(game, 1, 'beer');
  const out = useItem({ match, game }, { by: 0, item: 'adrenaline', steal: 'beer' });
  assert.equal(out.problem, null);
  assert.ok(!out.game.seats[1].items.includes('beer'), 'the beer left their hand');
  assert.equal(out.game.tube.length, 3, 'and was used');
  assert.ok(out.events.some((e) => e.kind === 'steal' && e.item === 'beer'));
});

test('a stolen adrenaline goes into the hand instead of chaining', () => {
  const match = started({ round: 3 });
  let game = giveItem(match.game, 0, 'adrenaline');
  game = giveItem(game, 1, 'adrenaline');
  const out = useItem({ match, game }, { by: 0, item: 'adrenaline' });
  assert.ok(out.game.seats[0].items.includes('adrenaline'), 'the thief now holds one');
  assert.ok(!out.game.seats[1].items.includes('adrenaline'));
});

test('an item the seat does not hold is refused by the model, not resolved', () => {
  const match = started({ round: 2 });
  const out = useItem({ match, game: match.game }, { by: 0, item: 'beer' });
  assert.equal(out.problem, 'you do not have it');
  assert.equal(out.events.length, 0);
});

test('no shot ever puts the order in a view, even after the tube changes', () => {
  const match = started({ tube: ['live', 'blank', 'live', 'blank'], round: 2 });
  const out = resolveShot({ match, game: match.game }, { by: 0, at: 'other' });
  const view = publicView(out.game, 1);
  assert.equal(JSON.stringify(view).includes('"live","blank"'), false, 'no array of shells');
  assert.deepEqual(Object.keys(view.tube).sort(), ['blank', 'left', 'live']);
});

process.stdout.write(`\n${passed} checks passed\n`);
