/*
 * The model's own test: seats, the tube, items, the turn, the win, and what a
 * browser is allowed to see. Run with `npm run test:duel`.
 *
 * The rules piece is not tested here because it is not written here. What is
 * tested is everything the rules piece is not allowed to break: a bad load is
 * refused, the hidden order never leaves publicView, a seat may only act on its
 * own turn, health cannot go below nothing, and a cuffed seat loses exactly one
 * turn.
 */
import assert from 'node:assert/strict';
import {
  ITEMS,
  LIMITS,
  RULES,
  SEATS,
  advanceTurn,
  useCuffs,
  appendLog,
  closeSteal,
  canCarry,
  chambered,
  checkTube,
  damage,
  emptyTube,
  endGame,
  fire,
  giveItem,
  heal,
  itemBlocked,
  legalActions,
  markSeated,
  newGame,
  normaliseRules,
  openSteal,
  pause,
  publicView,
  resume,
  spendItem,
  start,
  takeSeat,
} from '../src/office/duel.js';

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

const seated = () => {
  let g = newGame({ id: 'g1' });
  g = takeSeat(g, 0, { memberId: 'm-a', name: 'A' });
  g = takeSeat(g, 1, { memberId: 'm-b', name: 'B' });
  g = markSeated(g, 0);
  return markSeated(g, 1);
};

test('a new game has two empty seats and nothing else', () => {
  const g = newGame({ id: 'g1' });
  assert.equal(SEATS, 2);
  assert.equal(g.seats.length, 2);
  assert.equal(g.phase, 'lobby');
  assert.equal(g.tube.length, 0);
  assert.equal(g.winner, null);
  assert.ok(g.seats.every((s) => s.memberId === null && s.hp === g.rules.hp));
});

test('both seats taken and seated makes the game ready', () => {
  let g = newGame({ id: 'g1' });
  g = takeSeat(g, 0, { memberId: 'm-a', name: 'A' });
  assert.equal(g.phase, 'lobby');
  g = takeSeat(g, 1, { memberId: 'm-b', name: 'B' });
  assert.equal(g.phase, 'lobby');
  g = markSeated(g, 0);
  assert.equal(g.phase, 'lobby');
  g = markSeated(g, 1);
  assert.equal(g.phase, 'seated');
});

test('one member cannot take both seats', () => {
  let g = newGame({ id: 'g1' });
  g = takeSeat(g, 0, { memberId: 'm-a', name: 'A' });
  const after = takeSeat(g, 1, { memberId: 'm-a', name: 'A' });
  assert.equal(after.seats[1].memberId, null);
});

test('a load outside the game is refused', () => {
  assert.ok(checkTube(['live']), 'one shell');
  assert.ok(checkTube(new Array(9).fill('blank')), 'nine shells');
  assert.ok(checkTube(['live', 'live']), 'no blank');
  assert.ok(checkTube(['live', 'blank', 'blank', 'blank']), 'even and uneven');
  assert.ok(checkTube(['live', 'live', 'live', 'live', 'blank']), 'odd and three apart');
  assert.ok(checkTube(['live', 'live', 'bang']), 'a shell that is neither');
});

test('a generated load is never live-ahead', () => {
  for (let total = 2; total <= 8; total += 1) {
    const live = Math.max(1, Math.floor(total / 2));
    const tube = new Array(live).fill('live').concat(new Array(total - live).fill('blank'));
    assert.equal(checkTube(tube), null, `${total} shells is ${live} live and ${total - live} blank`);
    assert.equal(checkTube(tube.slice().reverse()), null, 'the order does not matter');
  }
  assert.ok(checkTube(['live', 'live', 'blank']), 'two live and one blank is live-ahead');
  assert.ok(checkTube(['live', 'live', 'live', 'blank', 'blank']), 'three live and two blank is story mode');
  assert.ok(checkTube(['live', 'live', 'live', 'live', 'blank', 'blank']), 'more live than blank');
});

test('a load the game allows is accepted', () => {
  assert.equal(checkTube(['live', 'blank']), null);
  assert.equal(checkTube(['live', 'blank', 'live', 'blank']), null);
  assert.equal(checkTube(['live', 'blank', 'blank']), null);
  assert.equal(checkTube(['live', 'blank', 'live', 'blank', 'live', 'blank', 'live', 'blank']), null);
});

test('starting refuses a bad load and leaves the game alone', () => {
  const g = seated();
  const { state, problem } = start(g, { tube: ['live', 'live'], first: 0 });
  assert.ok(problem);
  assert.equal(state.phase, 'seated');
  assert.equal(state.tube.length, 0);
});

test('starting puts the load in and hands the first turn over', () => {
  const g = seated();
  const { state, problem } = start(g, { tube: ['live', 'blank', 'live', 'blank'], first: 1 });
  assert.equal(problem, null);
  assert.equal(state.phase, 'turn');
  assert.equal(state.load, 1);
  assert.equal(state.turn, 1);
  assert.equal(state.tube.length, 4);
  assert.ok(state.seats.every((s) => s.hp === s.hpMax));
});

test('firing takes the chambered shell and nothing else', () => {
  const g = start(seated(), { tube: ['blank', 'live', 'live', 'blank'], first: 0 }).state;
  assert.equal(chambered(g), 'blank');
  const { state, shell } = fire(g);
  assert.equal(shell, 'blank');
  assert.equal(state.tube.length, 3);
  assert.equal(chambered(state), 'live');
  const emptied = { ...state, tube: [] };
  assert.equal(emptyTube(emptied), true);
});

test('the hidden order never leaves publicView', () => {
  const g = start(seated(), { tube: ['live', 'blank', 'live', 'blank'], first: 0 }).state;
  const seen = JSON.stringify(publicView(g, 0));
  assert.equal(seen.includes('"tube":['), false);
  assert.equal(seen.includes('"live","blank"'), false);
  const view = publicView(g, 0);
  assert.deepEqual(view.tube, { left: 4, live: 2, blank: 2 });
  assert.equal(view.chamber, null);
});

test('a revealed shell is shown to the seat that looked, and to nobody else', () => {
  const g = start(seated(), { tube: ['live', 'blank', 'live', 'blank'], first: 0 }).state;
  const revealed = { ...g, revealedTo: 0 };
  assert.equal(publicView(revealed, 0).chamber, 'live');
  assert.equal(publicView(revealed, 1).chamber, null);
  assert.equal(publicView(revealed, null).chamber, null);
});

test('only the seat whose turn it is has legal actions', () => {
  const g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  const mine = legalActions(g, 0);
  assert.deepEqual(mine[0], { kind: 'shoot', at: 'self' });
  assert.deepEqual(mine[1], { kind: 'shoot', at: 'other' });
  assert.deepEqual(legalActions(g, 1), []);
  const over = endGame(g, 1);
  assert.deepEqual(legalActions(over, 0), []);
});

test('items: given, capped, spent, and refused for the right reasons', () => {
  let g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  g = giveItem(g, 0, 'glass');
  assert.deepEqual(g.seats[0].items, ['glass']);
  assert.equal(itemBlocked(g, 0, 'glass'), null);
  assert.equal(itemBlocked(g, 1, 'glass'), 'you do not have it');
  assert.equal(itemBlocked(g, 0, 'saw'), 'you do not have it');
  g = giveItem(g, 0, 'saw');
  g = giveItem(g, 0, 'cigarettes');
  assert.equal(itemBlocked(g, 0, 'cigarettes'), null, 'a cigarette at full health is allowed');
  g = { ...g, sawed: true };
  assert.equal(itemBlocked(g, 0, 'saw'), 'the barrel is already sawed');
  g = { ...g, revealedTo: 0 };
  assert.equal(itemBlocked(g, 0, 'glass'), 'you have already looked');
  const after = spendItem(g, 0, 'glass');
  assert.deepEqual(after.seats[0].items, ['saw', 'cigarettes']);
  assert.deepEqual(spendItem(after, 0, 'glass').seats[0].items, ['saw', 'cigarettes']);
  let full = g;
  for (let i = 0; i < LIMITS.itemSlots + 3; i += 1) full = giveItem(full, 0, 'beer');
  assert.equal(full.seats[0].items.length, LIMITS.itemSlots);
  assert.equal(canCarry(full, 0), false);
});

test('a legal item shows up in the legal actions and an illegal one does not', () => {
  let g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  g = giveItem(g, 0, 'beer');
  g = giveItem(g, 0, 'cigarettes');
  const kinds = legalActions(g, 0).map((a) => `${a.kind}:${a.item || a.at}`);
  assert.ok(kinds.includes('item:beer'));
  assert.ok(kinds.includes('item:cigarettes'), 'and it is still offered at full health');
});

test('a cuff on the last shell is allowed and wasted, as the document says', () => {
  let g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  g = giveItem(g, 0, 'cuffs');
  const { state } = fire(g);
  assert.equal(state.tube.length, 1);
  assert.equal(itemBlocked(state, 0, 'cuffs'), null, 'it may be played and lost');
});

test('the saw survives a beer inside the turn and dies with the turn', () => {
  const g = start(seated(), { tube: ['blank', 'live'], first: 0 }).state;
  const sawed = { ...g, sawed: true };
  const { state } = fire(sawed);
  assert.equal(state.sawed, true, 'a beer that ejects the sawed shell leaves the saw on');
  assert.equal(advanceTurn(state).sawed, false, 'and the turn ends it');
});

test('an open steal can be closed without moving anything', () => {
  let g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  g = giveItem(g, 1, 'beer');
  const open = openSteal(g, { by: 0, item: 'beer', deadline: 5000, now: 1000 });
  assert.deepEqual(open.steal, { by: 0, item: 'beer', deadline: 5000 });
  assert.deepEqual(open.seats[1].items, ['beer'], 'nothing has moved yet');
  const closed = closeSteal(open, 2000);
  assert.equal(closed.steal, null);
  assert.deepEqual(closed.seats[1].items, ['beer'], 'a reverted steal leaves the item where it was');
});

test('health comes off, stops at nothing, and the other seat wins', () => {
  const g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  const hurt = damage(g, 0, 1);
  assert.equal(hurt.seats[0].hp, g.rules.hpMax - 1);
  assert.equal(hurt.winner, null);
  const down = damage(hurt, 0, 99);
  assert.equal(down.seats[0].hp, 0);
  assert.equal(down.winner, 1);
  assert.equal(down.phase, 'over');
  assert.equal(down.log[down.log.length - 1].kind, 'over');
});

test('healing stops at the maximum', () => {
  let g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  g = damage(g, 0, 2);
  const back = heal(g, 0, 99);
  assert.equal(back.seats[0].hp, back.seats[0].hpMax);
});

test('a blank at yourself keeps the turn; everything else ends it', () => {
  const g = start(seated(), { tube: ['blank', 'live'], first: 0 }).state;
  const kept = advanceTurn(g, { keep: true });
  assert.equal(kept.turn, 0, 'blanks can be chained indefinitely');
  const passed = advanceTurn(g);
  assert.equal(passed.turn, 1, 'a live at yourself, or anything at them, ends it');
  const cleared = advanceTurn({ ...g, revealedTo: 0, ejected: 'live', sawed: true }, { keep: true });
  assert.equal(cleared.revealedTo, null, 'but the reveal still clears');
  assert.equal(cleared.ejected, null);
  assert.equal(cleared.sawed, false, 'and the barrel regrows even when the turn is kept');
});

test('a cuffed seat loses exactly one turn', () => {
  const g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  const cuffed = { ...g, cuffed: 1 };
  const skipped = advanceTurn(cuffed);
  assert.equal(skipped.turn, 0, 'the cuff sent the turn back to the shooter');
  assert.equal(skipped.cuffed, null, 'and the cuff is spent');
  const after = advanceTurn(skipped);
  assert.equal(after.turn, 1, 'the next pass is normal again');
});

test('handcuffs cannot be used on two of your own turns in a row', () => {
  const g = { ...start(seated(), { tube: ['live', 'blank', 'blank'], first: 0 }).state, phase: 'turn', turn: 0 };
  const withCuff = giveItem(g, 0, 'cuffs');
  assert.equal(itemBlocked(withCuff, 0, 'cuffs'), null, 'the first use is allowed');
  const used = useCuffs(withCuff, 0);
  assert.equal(used.cuffed, 1, 'the other seat loses their next turn');
  assert.equal(used.cuffLastBy, 0);
  const skipped = advanceTurn(used);
  assert.equal(skipped.turn, 0, 'the skip hands the turn back');
  const again = giveItem(skipped, 0, 'cuffs');
  assert.equal(itemBlocked(again, 0, 'cuffs'), 'not on two of your own turns in a row');
  const passed = advanceTurn(again);
  assert.equal(passed.cuffLastBy, null, 'a normal pass clears the mark');
});



test('the burner phone needs two shells left after the chambered one', () => {
  const seat = (tube) => giveItem(
    { ...start(seated(), { tube, first: 0 }).state, phase: 'turn', turn: 0 }, 0, 'phone');
  assert.equal(itemBlocked(seat(['live', 'blank']), 0, 'phone'),
    'two shells have to be left after this one',
    'one shell behind the chambered one is not enough to name a shell');
  assert.equal(itemBlocked(seat(['live', 'blank', 'blank']), 0, 'phone'), null,
    'two shells behind it is enough');
  assert.equal(itemBlocked(seat(['live', 'blank', 'live', 'blank']), 0, 'phone'), null);
});

test('the handcuffs skip the next turn, and the skip dies at the reload', () => {
  const g = start(seated(), { tube: ['live', 'blank', 'live', 'blank'], first: 0 }).state;
  const jammed = { ...g, jammed: 1 };
  const skipped = advanceTurn(jammed);
  assert.equal(skipped.turn, 0, 'the jam sent the turn back to the shooter');
  assert.equal(skipped.jammed, null, 'and the jammer is spent');
  const reloaded = start({ ...jammed, phase: 'seated' }, { tube: ['live', 'blank'], first: 0 }).state;
  assert.equal(reloaded.jammed, null, 'a reload clears the jam');

});

test('a seat that goes away can be paused and brought back', () => {
  const g = start(seated(), { tube: ['live', 'blank'], first: 0 }).state;
  const away = pause(g, 0, 'socket closed', 500);
  assert.equal(away.phase, 'paused');
  assert.equal(away.paused.seat, 0);
  assert.deepEqual(legalActions(away, 0), []);
  const back = resume(away, 600);
  assert.equal(back.phase, 'turn');
  assert.equal(back.paused, null);
});

test('the rules are clamped to what the game allows', () => {
  const r = normaliseRules({ hp: 9, hpMax: 1, itemsPerLoad: 99, itemSlots: 40, items: ['beer', 'nope'] });
  assert.equal(r.hp, LIMITS.hp.max);
  assert.equal(r.hpMax, LIMITS.hp.min);
  assert.equal(r.itemsPerLoad, LIMITS.itemsPerLoad.max);
  assert.equal(r.itemSlots, LIMITS.itemSlots);
  assert.deepEqual(r.items, ['beer']);
  assert.deepEqual(normaliseRules({ items: [] }).items, RULES.items);
});

test('every catalogued item has a name and an effect, and every mode in use is listed', () => {
  const modes = new Set();
  for (const [id, item] of Object.entries(ITEMS)) {
    assert.ok(id && item.name && item.effect, `${id} is incomplete`);
    modes.add(item.mode);
  }
  /* the jammer and expired medicine are gone, so no item carries the
   * multiplayer mode any more: handcuffs is a base item now */
  assert.deepEqual([...modes].sort(), ['base', 'later']);
});

test('the log keeps the order and stops at two hundred', () => {
  let g = newGame({ id: 'g1' });
  for (let i = 0; i < 260; i += 1) g = appendLog(g, { kind: 'shot', detail: String(i), now: i });
  assert.equal(g.log.length, 200);
  assert.equal(g.log[199].detail, '259');
});

process.stdout.write(`\n${passed} checks passed\n`);
