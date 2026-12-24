/*
 * duelFacts.js — the catalogue and the limits: the two facts both the model
 * and the items need, in one file so neither has to import the other.
 *
 * SEATS, LIMITS, ITEMS and ITEM_IDS live here and are re-exported by duel.js,
 * so every existing `import { ITEMS } from './duel.js'` keeps working. The
 * split is only there to keep duel.js under the size this project allows; the
 * public surface is unchanged.
 */

export const SEATS = 2;

/* The original game's limits, as he stated them: a tube of two to eight shells,
 * an even load is half live and half blank, an odd one is one ahead, and there
 * is always at least one of each. Health is two to five with both seats on the
 * same maximum, a player carries at most eight items, and a load hands out two
 * to five. */
export const LIMITS = {
  tube: { min: 2, max: 8 },
  hp: { min: 2, max: 5 },
  itemSlots: 4,
  itemsPerLoad: { min: 2, max: 5 },
};

/* Every item in the game, base and later-mode, with what it does in one line.
 * The effect itself is the rules piece; this is the catalogue both sides read,
 * so an item id is never spelled two different ways in two files. */
export const ITEMS = {
  cigarettes: { name: 'Cigarettes', mode: 'base', effect: 'restore one health, never past the maximum' },
  cuffs: { name: 'Handcuffs', mode: 'base', effect: 'the other seat loses their next turn; it cannot be used on the same opponent twice in a row, and the skip dies when the tube is reloaded' },
  glass: { name: 'Magnifying glass', mode: 'base', effect: 'reveal the chambered shell to the seat that used it' },
  beer: { name: 'Beer', mode: 'base', effect: 'eject the chambered shell and show it to both seats' },
  saw: { name: 'Handsaw', mode: 'base', effect: 'the next live shell does two points of damage' },
  adrenaline: { name: 'Adrenaline', mode: 'later', effect: 'take one of the other seat items and use it at once' },
  phone: { name: 'Burner phone', mode: 'later', effect: 'name a random shell after the chambered one, counted from the current shell; it may name the seventh or eighth - the original refusing to is a bug, not a rule' },
  inverter: { name: 'Inverter', mode: 'later', effect: 'flip the chambered shell from live to blank, or back' },
};

export const ITEM_IDS = Object.keys(ITEMS);

/* A seat is one of the two indexes and nothing else. Exported because the items
 * file needs the same answer and a second copy would be a second answer. */
export const isSeat = (value) => value === 0 || value === 1;
