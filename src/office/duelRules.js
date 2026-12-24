/*
 * duelRules.js — the rules piece: the load, the trigger pull, and the items.
 *
 * This is the file somebody takes. It is one module on purpose: the shells and
 * the items are one job (what is in the tube, what a pull costs, what an item
 * does to the tube or to a seat), and splitting them leaves two people editing
 * the same resolution order.
 *
 * Nothing here is written yet. The signatures, the contract and the invariants
 * are here so the piece can be taken and finished without touching the model,
 * the transport or the room. duel.js owns the round and refuses anything that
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
  chambered,
  damage,
  fire,
  heal,
  spendItem,
} from './duel.js';
import { holderForLoad, loadStarted, roundRules } from './duelMatch.js';

/* A load the model will accept: 2 to 8 shells, at least one live and one blank,
 * even loads split evenly, odd loads one apart. Shuffled, because the order is
 * the game. `count` is the size of the load the round wants. */
/* The toss is not here: it is duelMatch.coinFor, because the match owns it and
 * both players have to be told the same number. What this file owns is the
 * 'toss' event that carries it to the screen. */
export function loadTube({ count = 4, rng = Math.random } = {}) {
  throw notWired('loadTube');
}

/* The items a load deals, per the round's rules: none in round one, two from
 * round two, and from round three the advanced ones are in the pool. Never past
 * the four a seat can hold. */
export function dealItems({ match, seat, rng = Math.random } = {}) {
  throw notWired('dealItems');
}

/* The whole trigger pull, in the order the game resolves it:
 *
 *   1. take the chambered shell out of the tube (fire)
 *   2. if it was live: damage the target - the shooter when at === 'self', the
 *      other seat when at === 'other' - and clear the saw
 *   3. if it was blank and at === 'self': keep the turn
 *   4. anything else: pass the turn (advanceTurn, which also spends a cuff)
 *   5. an empty tube reloads: a new tube, the next holder from
 *      duelMatch.holderForLoad, and back to the item phase
 *   6. a seat at zero health ends the round (damage already does that), and
 *      duelMatch.roundFinished banks it
 *
 * Returns { match, game, events }. */
export function resolveShot({ match, game } = {}, { by, at, rng = Math.random } = {}) {
  throw notWired('resolveShot');
}

/* One item, used by the seat whose turn it is, with the model's own legality
 * check already answered (legalActions). Cigarettes heal, cuffs skip, glass
 * reveals to the user only, beer ejects and reveals to both, the saw doubles
 * the next live shell, adrenaline steals and immediately uses, medicine is a
 * gamble, the phone reveals a shell further down the tube, the inverter flips
 * the chambered one.
 *
 * Returns { match, game, events }. An item never ends the turn by itself. */
export function useItem({ match, game } = {}, { by, item, rng = Math.random } = {}) {
  throw notWired('useItem');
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
  fire,
  heal,
  holderForLoad,
  loadStarted,
  roundRules,
  spendItem,
};
