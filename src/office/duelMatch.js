/*
 * duelMatch.js — the match around a round: best of three, the rules each round
 * is played under, who holds the gun on each load, and what a seat that goes
 * away costs.
 *
 * duel.js is one round and knows nothing about rounds two and three. This is
 * the layer that counts them, because the five decisions are the match's and
 * not the round's:
 *
 *   - the first load of a match is decided by a coin, and every load after it
 *     alternates, so nobody holds a host advantage
 *   - health is 2, then 3, then 4, the same for both seats
 *   - best of three: two rounds takes the match, and a rematch is offered
 *   - no items in round one, two per load from round two, the advanced items
 *     join in round three, and four in hand at most
 *   - a seat that drops is held for sixty seconds and comes back to exactly the
 *     state it left; after that it forfeits. Both seats gone cancels the match
 *     with no winner.
 *
 * Pure functions of the match object, like duel.js: no clock, no randomness, no
 * DOM. The caller passes `now` and `rng`, so a test can play a whole match in a
 * millisecond and the server can drive it from real time.
 */
import {
  ITEMS,
  RULES as DUEL_RULES,
  advanceTurn,
  appendLog,
  closeSteal,
  markSeated,
  newGame,
  pause,
  publicView,
  resume,
  start,
  takeSeat,
} from './duel.js';

/* ---- the numbers, each in one place, with the original's value beside it --- */

/* How many items a load deals out. The original: none in round one, two in
 * round two, four in round three. Dealt per load and not per round, and every
 * seat draws from the shared pool at the same moment. */
export const ITEMS_PER_LOAD = [0, 2, 4];

/* The health ladder, the original's own: 2, then 4, then 4, with two faded
 * charges that stop healing once only faded ones remain (duel.js RULES.faded).
 * Round one is therefore two health, both of them faded, and no items: the
 * first hit ends it, which is how the original plays. */
export const HP_BY_ROUND = [2, 4, 4];

/* The item pool. The original's base items are cigarettes, handcuffs, a
 * magnifying glass, beer and a handsaw; the later mode adds adrenaline, expired
 * medicine, a burner phone and an inverter.
 *
 * The official multiplayer pool drops handcuffs and expired medicine and adds a
 * jammer and a remote, and the remote does nothing at all with two players, so
 * it is out of any 1v1 pool. Which pool a two-human match draws from is his
 * call, so both lists here are the original's and the 1v1 pool is pending. */
export const BASE_ITEMS = ['cigarettes', 'cuffs', 'glass', 'beer', 'saw'];
export const LATER_ITEMS = ['adrenaline', 'medicine', 'phone', 'inverter'];
export const MULTIPLAYER_DROPS = ['cuffs', 'medicine'];
export const MULTIPLAYER_EXTRA = ['jammer', 'remote'];

/* What a two-human match actually draws from: the original multiplayer pool,
 * which drops handcuffs and expired medicine and adds a jammer. The remote is
 * out because it provably does nothing with two players. */
export const MULTIPLAYER_POOL = ['cigarettes', 'glass', 'beer', 'saw', 'jammer'];
export const MULTIPLAYER_LATER = ['adrenaline', 'phone', 'inverter'];

/* ---- ours, not the original's ------------------------------------------- */

/* A turn timer. The original has none at all - it was only ever a requested
 * feature - so this is our choice: 90 seconds, and on expiry the turn passes
 * without a shot, so nobody loses health to a distraction. */
export const TURN_SECONDS = 90;

/* The rematch. The original's only one is single player's yes/no after three
 * rounds and it waits forever; multiplayer offers none at all. Ours is offered
 * for 60 seconds and defaults to declined. */
export const REMATCH_SECONDS = 60;

/* The invite. The original has no invite, no ready check and no countdown. Ours
 * expires after 60 seconds, and the host may cancel it before both are seated. */
export const INVITE_SECONDS = 60;

/* ---- the original's own numbers ----------------------------------------- */

/* Adrenaline's steal window: seven seconds, then the steal reverts and the
 * adrenaline is spent. A seat that disconnects inside the window gets the same
 * treatment. */
export const STEAL_SECONDS = 7;

/* Expired medicine: a float roll under 0.5, so exactly 50 percent. The 40
 * percent in older guides is an old build. */
export const MEDICINE_HEAL_CHANCE = 0.5;

export const MATCH = {
  bestOf: 3,
  hpByRound: HP_BY_ROUND,
  itemsPerLoadByRound: ITEMS_PER_LOAD,
  advancedFromRound: 3,
  itemSlots: 4,
  holdSeconds: 60,
};

export const PHASES = ['lobby', 'playing', 'between', 'over', 'cancelled'];

export function newMatch({ id = null, now = 0 } = {}) {
  return {
    id,
    bestOf: MATCH.bestOf,
    phase: 'lobby',
    round: 1,
    roundWins: [0, 0],
    rounds: [],              // one { round, winner } per round that finished
    seats: [
      { index: 0, memberId: null, name: '' },
      { index: 1, memberId: null, name: '' },
    ],
    coin: null,              // who won the toss: decides the first load
    loadsPlayed: 0,          // how many loads this match has started
    game: null,              // the current round, a duel.js state
    away: [null, null],      // per seat: { since, deadline } while it is held
    invitedAt: null,         // when the first seat was taken: the invite's clock
    turnStartedAt: null,     // when the seat holding the gun got it: the turn's clock
    offerAt: null,           // when the rematch was offered: its clock
    cancelledBy: null,       // the seat that cancelled an invite, if one did
    winner: null,
    rematchOffered: false,
    updatedAt: now,
  };
}

/* The rules this round is played under. Round one has no items and two health;
 * every round after it is harder to survive and busier with items. */
export function roundRules(match) {
  const round = Math.max(1, Math.min(MATCH.bestOf, match.round));
  const hp = MATCH.hpByRound[Math.min(round, MATCH.hpByRound.length) - 1];
  const itemsPerLoad = MATCH.itemsPerLoadByRound[Math.min(round, MATCH.itemsPerLoadByRound.length) - 1];
  const items = round >= MATCH.advancedFromRound
    ? MULTIPLAYER_POOL.concat(MULTIPLAYER_LATER)
    : MULTIPLAYER_POOL.slice();
  return {
    hp,
    hpMax: hp,
    faded: DUEL_RULES.faded,
    itemsPerLoad,
    items,
    itemSlots: MATCH.itemSlots,
    damage: { live: 1, sawed: 2 },
  };
}

/* Who holds the gun for the next load: the coin for the first, then strictly
 * alternating, whichever round it is. */
export function holderForLoad(match) {
  const coin = match.coin === null ? 0 : match.coin;
  return (coin + match.loadsPlayed) % 2;
}

export function loadStarted(match, now = match.updatedAt) {
  return { ...match, loadsPlayed: match.loadsPlayed + 1, updatedAt: now };
}

/* The toss. There is no coin toss in the original game at all - this one is his
 * idea, a design choice of our own, and it is never described as a rule of the
 * game anywhere it is shown.
 *
 * Only the server calls this, once, and the result is carried in
 * `match.coin` for everybody: the coin on the table is a real object with its
 * own model and its own sound, but it is an animation of this number, not a
 * second source of it. A client that flipped its own coin could land on heads
 * while the other landed on tails, and the match would start in disagreement. */
export function coinFor(rng = Math.random) {
  return rng() < 0.5 ? 0 : 1;
}

/* ---- the seats ---------------------------------------------------------- */

export function takeSeatInMatch(match, seat, { memberId, name = '' } = {}) {
  if (seat !== 0 && seat !== 1) return match;
  if (match.phase !== 'lobby') return match;
  if (!memberId) return match;
  if (match.seats.some((s) => s.memberId === memberId && s.index !== seat)) return match;
  const seats = match.seats.map((s) => (s.index === seat ? { ...s, memberId, name } : s));
  const first = match.invitedAt === null && seats.some((s) => s.memberId);
  return { ...match, seats, invitedAt: first ? Date.now() : match.invitedAt };
}

export function seatsFull(match) {
  return match.seats.every((s) => !!s.memberId);
}

export function seatOfMember(match, memberId) {
  const found = match.seats.find((s) => s.memberId === memberId);
  return found ? found.index : null;
}

/* ---- starting a round, and the one after it ----------------------------- */

/* Put a load in and begin the round. The first call starts round one; a call
 * while the match is between rounds starts the next one. The caller supplies
 * the tube (the rules piece makes it) and the toss, so a test can fix both. */
export function beginRound(match, { tube, now = match.updatedAt, rng = Math.random } = {}) {
  if (match.phase !== 'lobby' && match.phase !== 'between') return { match, problem: 'not between rounds' };
  if (!seatsFull(match)) return { match, problem: 'both seats are not taken' };
  const round = match.phase === 'between' ? match.round + 1 : 1;
  const coin = match.coin === null ? coinFor(rng) : match.coin;
  const base = { ...match, round, coin, phase: 'playing', winner: null, rematchOffered: false };

  let game = newGame({ id: `${match.id || 'match'}:r${round}`, rules: roundRules(base), now });
  game = takeSeat(game, 0, match.seats[0]);
  game = takeSeat(game, 1, match.seats[1]);
  game = markSeated(game, 0, now);
  game = markSeated(game, 1, now);
  const first = holderForLoad(base);
  const { state, problem } = start(game, { tube, first, now });
  if (problem) return { match, problem };
  const next = loadStarted({ ...base, game: state, turnStartedAt: now }, now);
  return { match: next, problem: null };
}

/* The round has ended: bank it, and say whether that was the match. */
export function roundFinished(match, now = match.updatedAt) {
  if (!match.game || match.game.phase !== 'over') return match;
  const w = match.game.winner;
  if (w !== 0 && w !== 1) return match;
  const roundWins = match.roundWins.slice();
  roundWins[w] += 1;
  const rounds = match.rounds.concat({ round: match.round, winner: w });
  const need = Math.ceil(match.bestOf / 2);
  const done = roundWins[w] >= need;
  return {
    ...match,
    roundWins,
    rounds,
    phase: done ? 'over' : 'between',
    winner: done ? w : null,
    rematchOffered: done,
    offerAt: done ? now : null,
    updatedAt: now,
  };
}

export function matchWinner(match) {
  return match.winner;
}

/* A rematch keeps the two seats and the table, and starts again at round one
 * with a fresh toss. Offered, never automatic: somebody has to say yes. */
export function rematch(match, now = match.updatedAt) {
  if (match.phase !== 'over') return match;
  return {
    ...newMatch({ id: match.id, now }),
    seats: match.seats.map((s) => ({ ...s })),
    phase: 'playing',
    updatedAt: now,
  };
}

/* ---- the clocks --------------------------------------------------------- */

export function turnDeadline(match) {
  return match.turnStartedAt === null ? null : match.turnStartedAt + TURN_SECONDS * 1000;
}

export function noteTurn(match, now = match.updatedAt) {
  return { ...match, turnStartedAt: now, updatedAt: now };
}

/* The turn timer ran out: the turn passes and nothing is fired, so a distracted
 * seat loses the gun and not a point of health. Returns the match unchanged
 * when there is nothing to time out. */
export function timeoutTurn(match, now) {
  if (match.phase !== 'playing' || !match.game || match.game.phase !== 'turn') return match;
  const deadline = turnDeadline(match);
  if (deadline === null || now < deadline) return match;
  const game = advanceTurn(match.game, { keep: false, now });
  const next = noteTurn({ ...match, game }, now);
  return { ...next, game: appendLog(next.game, { kind: 'timeout', now, detail: 'the turn passed' }) };
}

/* The rematch offer runs out and is treated as declined. */
export function checkRematch(match, now) {
  if (match.phase !== 'over' || !match.rematchOffered || match.offerAt === null) return match;
  if (now < match.offerAt + REMATCH_SECONDS * 1000) return match;
  return { ...match, rematchOffered: false, updatedAt: now };
}

/* An invite that nobody took inside its minute is withdrawn, and the host may
 * withdraw it himself before the second seat is taken. */
export function inviteExpired(match, now) {
  if (match.phase !== 'lobby' || match.invitedAt === null) return match;
  if (now < match.invitedAt + INVITE_SECONDS * 1000) return match;
  return { ...match, phase: 'cancelled', updatedAt: now };
}

export function cancelInvite(match, seat, now = match.updatedAt) {
  if (match.phase !== 'lobby' || (seat !== 0 && seat !== 1)) return match;
  if (!match.seats[seat].memberId || match.seats[1 - seat].memberId) return match;
  return { ...match, phase: 'cancelled', cancelledBy: seat, updatedAt: now };
}

/* ---- a seat that goes away --------------------------------------------- */

/* Hold the seat for sixty seconds and pause the round where it is. The state is
 * not touched beyond the pause, which is what lets the returning socket resume
 * exactly what it left. */
export function away(match, seat, now) {
  if (seat !== 0 && seat !== 1) return match;
  if (match.phase === 'over' || match.phase === 'cancelled') return match;
  if (match.away[seat]) return match;
  const list = match.away.slice();
  list[seat] = { since: now, deadline: now + MATCH.holdSeconds * 1000 };
  const both = list[0] && list[1];
  let game = match.game;
  if (game && game.steal) game = closeSteal(game, now);
  if (game && game.phase === 'turn') game = pause(game, seat, 'away', now);
  return {
    ...match,
    away: list,
    game,
    phase: both ? 'cancelled' : match.phase,
    winner: both ? null : match.winner,
    updatedAt: now,
  };
}

export function back(match, seat, now = match.updatedAt) {
  if (seat !== 0 && seat !== 1 || !match.away[seat]) return match;
  const list = match.away.slice();
  list[seat] = null;
  let game = match.game;
  if (game && game.phase === 'paused' && (!match.paused || match.paused.seat === seat)) {
    game = resume(game, now);
  }
  return { ...match, away: list, game, updatedAt: now };
}

/* Called on a timer: a held seat whose sixty seconds are up forfeits, and the
 * other seat takes the match. */
export function checkHold(match, now) {
  if (match.phase === 'over' || match.phase === 'cancelled') return match;
  const late = match.away.findIndex((a) => a && now >= a.deadline);
  if (late < 0) return match;
  return {
    ...match,
    phase: 'over',
    winner: 1 - late,
    rematchOffered: true,
    updatedAt: now,
  };
}

/* ---- what a seat may see ----------------------------------------------- */

/* The whole match as one screen sees it: the score, the round, who is being
 * held and until when, and the round itself already redacted for this seat. */
export function matchView(match, seat = null) {
  const you = seat === 0 || seat === 1 ? seat : null;
  return {
    id: match.id,
    phase: match.phase,
    bestOf: match.bestOf,
    round: match.round,
    roundWins: match.roundWins.slice(),
    rounds: match.rounds.map((r) => ({ ...r })),
    winner: match.winner,
    rematchOffered: match.rematchOffered,
    you,
    seats: match.seats.map((s) => ({ ...s })),
    holdSeconds: MATCH.holdSeconds,
    turnSeconds: TURN_SECONDS,
    turnStartedAt: match.turnStartedAt,
    inviteSeconds: INVITE_SECONDS,
    rematchSeconds: REMATCH_SECONDS,
    stealSeconds: STEAL_SECONDS,
    medicineHealChance: MEDICINE_HEAL_CHANCE,
    cancelledBy: match.cancelledBy,
    away: match.away.map((a, i) => (a ? { seat: i, until: a.deadline } : null)),
    rules: roundRules(match),
    items: roundRules(match).items.filter((id) => ITEMS[id]),
    game: match.game ? publicView(match.game, you) : null,
    updatedAt: match.updatedAt,
  };
}
