/*
 * duelRules.js — the rules piece: the load, the trigger pull, and the items.
 *
 * This is the file somebody takes. It is one module on purpose: the shells and
 * the items are one job (what is in the tube, what a pull costs, what an item
 * does to the tube or to a seat), and splitting them leaves two people editing
 * the same resolution order.
 *
 * It is written, and it is the reference the Python port has to agree with:
 * tools/duel-rules.test.mjs plays whole rounds through it. duel.js owns the round and refuses anything that
 * would break it; duelMatch.js owns the rounds, the toss and the hold; this file
 * only decides what happens inside those rules.
 *
 * Every function is pure: it takes the match and the round from those two
 * modules, returns new ones, and reads no clock and no DOM. `rng` is a function
 * returning 0 <= n < 1, so a test hands it a fixed sequence and the server hands
 * it Math.random.
 *
 * The events a function returns are what the client plays and animates. They
 * are the only vocabulary the screen has, so they are listed here once:
 *
 *   { kind: 'toss',   seat }                       the coin landed: that seat holds the first load
 *   { kind: 'load',   seat, count, live, blank }   a new load went in
 *   { kind: 'shot',   by, at, shell }              the trigger was pulled
 *   { kind: 'damage', seat, amount, hp }           health came off
 *   { kind: 'heal',   seat, amount, hp }           health came back
 *   { kind: 'eject',  shell }                      a beer threw the chambered shell out
 *   { kind: 'reveal', seat, shell }                a glass (private) or a phone
 *   { kind: 'cuff',   seat }                       a seat loses their next turn
 *   { kind: 'saw' }                                the barrel is sawed
 *   { kind: 'steal',  seat, item }                 adrenaline took an item
 *   { kind: 'flip',   seat }                       an inverter changed the chambered shell
 *   { kind: 'turn',   seat }                       the turn moved
 *   { kind: 'reload', count }                      the tube was empty and a new load went in
 *   { kind: 'round',  winner }                     the round ended
 *   { kind: 'match',  winner }                     the match ended
 *
 * `docs/duel-foundation.md` is the prose version of this file, and it is what
 * the rest of the team reads.
 */

import {
  ITEMS,
  LIMITS,
  advanceTurn,
  appendLog,
  canCarry,
  chambered,
  damage,
  emptyTube,
  fire,
  giveItem,
  heal,
  itemBlocked,
  reload,
  spendItem,
  useCuffs,
} from './duel.js';
import { holderForLoad, loadStarted, roundFinished, roundRules } from './duelMatch.js';

/* A load the model will accept: 2 to 8 shells, half of them live rounded down
 * with at least one live and one blank, shuffled because the order is the game.
 * `count` is the size the round wants; it is clamped rather than trusted, so a
 * bad caller cannot produce a tube the model would refuse.
 *
 * The size of a load is not in the rules document. Four is our judgement for
 * now, and the server passes the number it wants. */
export const DEFAULT_LOAD = 4;

function clampInt(value, lo, hi, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}

export function loadTube({ count = DEFAULT_LOAD, rng = Math.random } = {}) {
  const size = clampInt(count, LIMITS.tube.min, LIMITS.tube.max, DEFAULT_LOAD);
  const live = Math.max(1, Math.floor(size / 2));
  const shells = [];
  for (let i = 0; i < size; i += 1) shells.push(i < live ? 'live' : 'blank');
  /* Fisher-Yates, with rng pinned inside its own range so a broken rng cannot
   * index past the array. */
  for (let i = shells.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.max(0, Math.floor(rng() * (i + 1))));
    const swap = shells[i];
    shells[i] = shells[j];
    shells[j] = swap;
  }
  return shells;
}

/* The items a load deals, per the round's rules: none in round one, two from
 * round two, four from round three, drawn from the round's pool. Duplicates are
 * allowed - the pool is a bag, not a hand of cards - and nothing is dealt past
 * the four a seat can hold.
 *
 * The caller gives the items to the seats with duel.giveItem; this decides what
 * the load offers, and the deal to both seats happens at the same moment. */
export function dealItems({ match, seat = 0, rng = Math.random } = {}) {
  if (!match) return [];
  const rules = roundRules(match);
  const pool = rules.items;
  if (!pool.length) return [];
  const held = match.game && match.game.seats[seat] ? match.game.seats[seat].items.length : 0;
  const room = Math.max(0, rules.itemSlots - held);
  const count = Math.min(rules.itemsPerLoad, room);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const at = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
    out.push(pool[at]);
  }
  return out;
}

/* A fresh load inside the same round: the tube goes in, the holder comes from
 * the match's alternation, and health is left alone. Returns the match and the
 * round, because a reload moves the match's load counter too. */
function reloadRound(match, game, { count = DEFAULT_LOAD, rng = Math.random } = {}) {
  const first = holderForLoad(match);
  const nextMatch = loadStarted(match);
  const tube = loadTube({ count, rng });
  const { state } = reload(game, { tube, first });
  const live = tube.filter((s) => s === 'live').length;
  return {
    match: nextMatch,
    game: state,
    events: [
      { kind: 'reload', count: tube.length },
      { kind: 'load', seat: first, count: tube.length, live, blank: tube.length - live },
    ],
  };
}

/* The phone's call is a position counted from the chambered shell, so every
 * shell that leaves the tube moves it one closer. When it arrives at the
 * chamber it stops being a call and becomes what that seat can see. */
function shiftCall(state) {
  const called = state.called;
  if (!called) return state;
  const index = called.index - 1;
  if (index <= 0) return { ...state, called: null, revealedTo: called.seat };
  return { ...state, called: { ...called, index } };
}

/* The whole trigger pull, in the order the game resolves it. */
export function resolveShot({ match, game } = {}, { by, at, rng = Math.random, count = DEFAULT_LOAD } = {}) {
  if (!match || !game) return { match, game, events: [], problem: 'there is no round to shoot in' };
  if (game.phase !== 'turn') return { match, game, events: [], problem: 'the round is not running' };
  if (game.turn !== by) return { match, game, events: [], problem: 'it is not your turn' };
  if (at !== 'self' && at !== 'other') return { match, game, events: [], problem: 'a shot is at self or other' };
  const { state: fired, shell } = fire(game);
  if (!shell) return { match, game, events: [], problem: 'there is nothing chambered' };

  const target = at === 'self' ? by : 1 - by;
  const events = [{ kind: 'shot', by, at, shell }];
  let next = fired;
  let keep = false;

  if (shell === 'live') {
    const amount = next.sawed ? next.rules.damage.sawed : next.rules.damage.live;
    next = damage(next, target, amount);
    events.push({ kind: 'damage', seat: target, amount, hp: next.seats[target].hp });
  } else if (at === 'self') {
    /* a blank at yourself keeps the turn, and blanks chain */
    keep = true;
  }

  if (next.phase === 'over') {
    events.push({ kind: 'round', winner: next.winner });
    const banked = roundFinished({ ...match, game: next });
    if (banked.phase === 'over') events.push({ kind: 'match', winner: banked.winner });
    return { match: banked, game: next, events, problem: null };
  }

  /* The end of a load always ends the turn, even on a blank at yourself: the
   * next holder is the alternation's, not the shooter's. */
  if (emptyTube(next)) {
    const out = reloadRound(match, next, { count, rng });
    events.push({ kind: 'turn', seat: out.game.turn });
    return { match: out.match, game: out.game, events: events.concat(out.events), problem: null };
  }

  /* The turn is settled first and the phone's call moves after it: arriving at
   * the chamber is knowledge the seat keeps, and advanceTurn would clear it. */
  next = shiftCall(advanceTurn(next, { keep }));
  events.push({ kind: 'turn', seat: next.turn });
  return { match, game: next, events, problem: null };
}

/* What an item does, with possession already answered. Split out so adrenaline
 * can apply a stolen item without owning it first. */
function applyEffect(state, by, item, events, rng) {
  switch (item) {
    case 'cigarettes': {
      const before = state.seats[by].hp;
      const next = heal(state, by, 1);
      events.push({ kind: 'heal', seat: by, amount: next.seats[by].hp - before, hp: next.seats[by].hp });
      return next;
    }
    case 'cuffs': {
      events.push({ kind: 'cuff', seat: 1 - by });
      return useCuffs(state, by);
    }
    case 'glass': {
      events.push({ kind: 'reveal', seat: by, shell: chambered(state) });
      return { ...state, revealedTo: by };
    }
    case 'saw': {
      events.push({ kind: 'saw' });
      return { ...state, sawed: true };
    }
    case 'beer': {
      const { state: emptied, shell } = fire(state);
      events.push({ kind: 'eject', shell });
      return { ...emptied, ejected: shell };
    }
    case 'inverter': {
      const tube = state.tube.slice();
      if (tube.length) tube[0] = tube[0] === 'live' ? 'blank' : 'live';
      events.push({ kind: 'flip', seat: by });
      return { ...state, tube };
    }
    case 'phone': {
      const index = 1 + Math.min(
        state.tube.length - 2,
        Math.max(0, Math.floor(rng() * Math.max(1, state.tube.length - 1))),
      );
      const shell = state.tube[index];
      events.push({ kind: 'reveal', seat: by, shell, at: index });
      return { ...state, called: { seat: by, index, shell } };
    }
    default:
      return state;
  }
}

/* One item, used by the seat whose turn it is. The model's own legality check
 * answers whether it may be used at all; this decides what it does.
 *
 * An item never ends the turn by itself, with one exception: a beer over the
 * last shell empties the tube, and the end of a load always ends the turn.
 *
 * Adrenaline takes one of the other seat's items and uses it at once. The
 * thief picks it in the real game; the caller may pass `steal`, and without it
 * the pick is random. A stolen adrenaline is not chained - it goes into the
 * thief's hand if there is room, and is spent for nothing if there is not. */
export function useItem({ match, game } = {}, { by, item, rng = Math.random, steal = null, count = DEFAULT_LOAD } = {}) {
  if (!match || !game) return { match, game, events: [], problem: 'there is no round to play in' };
  const problem = itemBlocked(game, by, item);
  if (problem) return { match, game, events: [], problem };

  const events = [{ kind: 'item', seat: by, item }];
  let next = spendItem(game, by, item);

  if (item === 'adrenaline') {
    const other = 1 - by;
    const theirs = next.seats[other].items;
    if (!theirs.length) return { match, game, events, problem: 'they have nothing to take' };
    const pick = steal && theirs.includes(steal)
      ? steal
      : theirs[Math.min(theirs.length - 1, Math.max(0, Math.floor(rng() * theirs.length)))];
    const taken = spendItem(next, other, pick);
    events.push({ kind: 'steal', seat: by, item: pick });
    next = pick === 'adrenaline'
      ? (canCarry(taken, by) ? giveItem(taken, by, pick) : taken)
      : applyEffect(taken, by, pick, events, rng);
  } else {
    next = applyEffect(next, by, item, events, rng);
  }

  /* The end of a load always ends the turn, and a beer can be the thing that
   * ends it - whether the seat used it or stole it with adrenaline. */
  if (emptyTube(next)) {
    const out = reloadRound(match, next, { count, rng });
    events.push({ kind: 'turn', seat: out.game.turn });
    return { match: out.match, game: out.game, events: events.concat(out.events), problem: null };
  }
  return { match, game: next, events, problem: null };
}

function notWired(name) {
  throw new Error(
    `duelRules.${name} is the rules piece and is not written yet - see docs/duel-foundation.md`,
  );
}

/* Re-exported so the rules piece, the server and the tests all reach the two
 * models through one import when they are working on this file. */
export {
  ITEMS,
  LIMITS,
  advanceTurn,
  appendLog,
  chambered,
  damage,
  emptyTube,
  fire,
  heal,
  holderForLoad,
  loadStarted,
  reload,
  roundRules,
  spendItem,
};
