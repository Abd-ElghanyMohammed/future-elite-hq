/*
 * duelItems.js — the inventory: what a seat carries, what it may use, and the
 * one open steal. These are the model's rules about items, not the items'
 * effects; the effects are duelRules.js.
 *
 * Split out of duel.js to keep that file inside the size this project allows.
 * duel.js re-exports every name here, so nothing that imported them from there
 * has to change.
 */
import { ITEMS, isSeat } from './duelFacts.js';

/* ---- items -------------------------------------------------------------- */

export function canCarry(state, seat) {
  return !!state.seats[seat] && state.seats[seat].items.length < state.rules.itemSlots;
}

export function giveItem(state, seat, itemId) {
  if (!isSeat(seat) || !ITEMS[itemId] || !canCarry(state, seat)) return state;
  const seats = state.seats.map((s) =>
    s.index === seat ? { ...s, items: [...s.items, itemId] } : s,
  );
  return { ...state, seats };
}

/* Why this seat may not use this item right now, or null when they may. The
 * effect is the rules piece; whether the button may be pressed at all is here,
 * so the client and the server cannot disagree about it. */
export function itemBlocked(state, seat, itemId) {
  const me = state.seats[seat];
  if (!me) return 'no such seat';
  if (!ITEMS[itemId]) return 'no such item';
  if (!me.items.includes(itemId)) return 'you do not have it';
  if (state.phase !== 'turn') return 'the game is not running';
  if (state.turn !== seat) return 'it is not your turn';
  /* A cigarette at full health is allowed and consumed, the heal just clamps:
   * that is the original's behaviour, and refusing it here would be our
   * invention. */
  if (itemId === 'saw' && state.sawed) return 'the barrel is already sawed';
  /* A cuff or a jammer played with only the chambered shell left is wasted: the
   * rules document says so in as many words, so it is allowed and spent rather
   * than refused. */
  if (itemId === 'cuffs' && state.cuffed === 1 - seat) return 'they are already cuffed';
  /* Not on two of your own turns in a row. With two seats a skip hands the turn
   * straight back, so without this a cuff on one turn could be followed by
   * another on the next and the other seat would never act. */
  if (itemId === 'cuffs' && state.cuffLastBy === seat) return 'not on two of your own turns in a row';
  /* The burner phone needs two shells left after the current one. The tube
   * holds the chambered shell too, so a load of two leaves only one behind it
   * and is refused; three is the shortest load the phone can be used on. The
   * original spends the phone even when the call is wasted - that is the
   * caller's business, not this guard's. */
  if (itemId === 'phone' && state.tube.length < 3) return 'two shells have to be left after this one';
  if (itemId === 'beer' && !state.tube.length) return 'there is nothing to eject';
  if (itemId === 'glass' && state.revealedTo === seat) return 'you have already looked';
  if (itemId === 'adrenaline' && !state.seats[1 - seat].items.length) return 'they have nothing to take';
  return null;
}

/* Spend one of an item: the inventory side only, so the rules piece applies
 * the effect and the model keeps the count. */
export function spendItem(state, seat, itemId) {
  if (!isSeat(seat)) return state;
  const me = state.seats[seat];
  const at = me.items.indexOf(itemId);
  if (at < 0) return state;
  const items = me.items.slice(0, at).concat(me.items.slice(at + 1));
  const seats = state.seats.map((s) => (s.index === seat ? { ...s, items } : s));
  return { ...state, seats };
}

/* An open adrenaline steal. The original gives the thief seven seconds to pick
 * an item; on timeout the steal reverts and the adrenaline is spent (it was
 * spent when it was used). The window itself is the match's constant; this is
 * the state it lives in. */
export function openSteal(state, { by, item, deadline, now = state.updatedAt } = {}) {
  if (!isSeat(by) || !ITEMS[item]) return state;
  return { ...state, steal: { by, item, deadline }, updatedAt: now };
}

export function closeSteal(state, now = state.updatedAt) {
  if (!state.steal) return state;
  return { ...state, steal: null, updatedAt: now };
}
