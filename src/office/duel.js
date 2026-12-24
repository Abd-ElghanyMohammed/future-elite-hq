/*
 * duel.js — the shape of a two-seat duel: the seats, the turn, the tube, the
 * items and the win condition.
 *
 * Same discipline as tt.js: every function here is a pure function of a state
 * object, so this file runs unchanged in the browser, in the test runner and on
 * the server that owns the game. Anything only the server can know - the order
 * in the tube, a random deal, the clock - is passed in, never read here.
 *
 * What this file owns:
 *   - the state, and the only legal ways it may change (takeSeat, markSeated,
 *     start, fire, spendItem, damage, advanceTurn, pause, resume, endGame)
 *   - what each seat may do right now (legalActions)
 *   - what each seat may SEE (publicView). The server sends this and nothing
 *     else, so the hidden order never reaches a browser
 *   - the win condition
 *
 * What it does not own: how a shot resolves. Damage on a trigger pull, what an
 * item does, generating a load and dealing items are the rules piece, in
 * duelRules.js, and that is a separate file on purpose - it is the piece most
 * likely to be taken by someone else.
 *
 * The numbers the two-human version has to settle - who holds the gun first,
 * how much health, one round or a series, how many items, what a disconnect
 * does - are RULES fields and call arguments here, never constants buried in a
 * function. See docs/duel-foundation.md, "The open questions".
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

/* A game's rules. Every value here is a decision somebody still has to make,
 * so every value here is a field: change the field, not the code. The defaults
 * are the original game's base mode with the smallest legal item load. */
export const RULES = {
  hp: 4,                        // the match sets this per round: 2, then 4, then 4
  hpMax: LIMITS.hp.max,         // both seats always share this maximum
  /* Faded charges: the last two points of health do not heal. Once only faded
   * charges remain, a cigarette does nothing and the next hit kills. That is
   * the original's rule, and it is why round one - two health, both faded, no
   * items - is decided by a single hit. */
  /* No faded charges: the rules spec settles that every charge heals, so the
   * fade that stopped the last two from healing is gone. */
  faded: 0,
  itemSlots: LIMITS.itemSlots,
  itemsPerLoad: LIMITS.itemsPerLoad.min,   // open: 2 to 5
  items: ['cigarettes', 'cuffs', 'glass', 'beer', 'saw'],   // the match passes the multiplayer pool
  damage: { live: 1, sawed: 2 },
};

export const PHASES = ['lobby', 'seated', 'turn', 'paused', 'over'];

/* A seat before anybody has taken it. */
function emptySeat(index, rules) {
  return {
    index,
    memberId: null,
    name: '',
    hp: rules.hp,
    hpMax: rules.hpMax,
    faded: rules.faded,
    items: [],
    seated: false,
  };
}

const isSeat = (value) => value === 0 || value === 1;

/* Rules from whatever the caller passed: clamped to what the game allows, with
 * unknown item ids dropped rather than carried around and failing later. */
export function normaliseRules(input = {}) {
  const merged = { ...RULES, ...(input || {}) };
  const clamp = (n, lo, hi, fallback) => {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.max(lo, Math.min(hi, Math.round(v)));
  };
  const items = (Array.isArray(merged.items) ? merged.items : RULES.items)
    .filter((id) => ITEMS[id]);
  return {
    hp: clamp(merged.hp, LIMITS.hp.min, LIMITS.hp.max, RULES.hp),
    hpMax: clamp(merged.hpMax, LIMITS.hp.min, LIMITS.hp.max, RULES.hpMax),
    faded: clamp(merged.faded, 0, LIMITS.hp.max, RULES.faded),
    itemSlots: clamp(merged.itemSlots, 1, LIMITS.itemSlots, RULES.itemSlots),
    itemsPerLoad: clamp(
      merged.itemsPerLoad,
      LIMITS.itemsPerLoad.min,
      LIMITS.itemsPerLoad.max,
      RULES.itemsPerLoad,
    ),
    items: items.length ? items : RULES.items.slice(),
    damage: { ...RULES.damage, ...(merged.damage || {}) },
  };
}

/* A game that has not started: two empty seats, no tube, no winner. */
export function newGame({ id = null, rules = RULES, now = 0 } = {}) {
  const r = normaliseRules(rules);
  return {
    id,
    rules: r,
    phase: 'lobby',
    seats: [emptySeat(0, r), emptySeat(1, r)],
    turn: 0,
    load: 0,             // which load we are on, 1-based once the game starts
    tube: [],            // the order, chambered shell first. Server-only: see publicView
    revealedTo: null,    // the seat that has been shown the chambered shell
    ejected: null,       // the shell a beer threw out, shown to both seats
    sawed: false,        // the next live shell does the sawed damage
    cuffed: null,        // the seat that loses their next turn
    cuffLastBy: null,    // who used the handcuffs last: the no-repeat rule reads this
    /* A jammed seat also loses their next turn, and it is a separate field on
     * purpose: a handcuff is spent by the turn it skips, while a jammer expires
     * when the tube empties. Do not merge the two - a jammer that outlived a
     * reload, or a cuff that vanished with one, would be the other item. */
    jammed: null,
    steal: null,         // an open adrenaline steal: { by, item, deadline }
    paused: null,        // { seat, reason, at } while a seat is away
    log: [],
    winner: null,
    startedAt: null,
    updatedAt: now,
  };
}

/* ---- who is in the seats ------------------------------------------------ */

export function takeSeat(state, seat, { memberId, name = '', now = state.updatedAt } = {}) {
  if (!isSeat(seat) || !memberId) return state;
  if (state.phase !== 'lobby') return state;
  const taken = state.seats.some((s) => s.memberId === memberId && s.index !== seat);
  if (taken) return state;
  const seats = state.seats.map((s) => (s.index === seat ? { ...s, memberId, name } : s));
  return { ...state, seats, updatedAt: now };
}

/* Seated is not the same as taken: a seat is taken when the invite is accepted,
 * and seated when that member's character is actually at the table and their
 * screen is in first person. The game starts when both are seated. */
export function markSeated(state, seat, now = state.updatedAt) {
  if (!isSeat(seat)) return state;
  const seats = state.seats.map((s) => (s.index === seat ? { ...s, seated: true } : s));
  const both = seats.every((s) => s.seated && s.memberId);
  return { ...state, seats, phase: both && state.phase === 'lobby' ? 'seated' : state.phase, updatedAt: now };
}

/* ---- the tube ----------------------------------------------------------- */

/* Is this a legal load? A generated load is two to eight shells, and the live
 * count is max(1, total / 2) in integer division with blank taking the rest: on
 * an odd count the extra shell is always a blank, and live is capped at four.
 * A load is therefore never live-ahead.
 *
 * The only live-ahead load in the original game is story mode's fixed preset
 * table, and this game does not use presets, so a live-ahead tube is refused
 * here rather than quietly allowed. The generation is the rules piece's job;
 * refusing a bad load is the model's, so a server bug cannot start a game
 * nobody can win. */
export function checkTube(tube) {
  if (!Array.isArray(tube)) return 'the tube is not a list';
  if (tube.length < LIMITS.tube.min || tube.length > LIMITS.tube.max) {
    return `a load is ${LIMITS.tube.min} to ${LIMITS.tube.max} shells`;
  }
  const live = tube.filter((s) => s === 'live').length;
  const blank = tube.filter((s) => s === 'blank').length;
  if (live + blank !== tube.length) return 'a shell is live or blank, nothing else';
  const wantLive = Math.max(1, Math.floor(tube.length / 2));
  if (live !== wantLive) {
    return `a generated load is ${wantLive} live and ${tube.length - wantLive} blank`;
  }
  return null;
}

export function chambered(state) {
  return state.tube.length ? state.tube[0] : null;
}

/* Put a load in the gun and hand the first turn to whoever the caller names.
 * `first` is an argument and not a decision made here: who holds the gun on a
 * load is one of the open questions in docs/duel-foundation.md. */
export function start(state, { tube, first = 0, now = state.updatedAt } = {}) {
  const problem = checkTube(tube);
  if (problem) return { state, problem };
  const seats = state.seats.map((s) => ({ ...s, hp: s.hpMax }));
  const next = {
    ...state,
    phase: 'turn',
    load: state.load + 1,
    tube: tube.slice(),
    seats,
    turn: isSeat(first) ? first : 0,
    revealedTo: null,
    ejected: null,
    sawed: false,
    cuffed: null,
    cuffLastBy: null,
    jammed: null,
    paused: null,
    winner: null,
    startedAt: state.startedAt || now,
    updatedAt: now,
  };
  return { state: appendLog(next, { kind: 'load', now, detail: `${tube.length} shells` }), problem: null };
}

/* Take the chambered shell out of the tube. The caller resolves what it hit;
 * this only keeps the tube honest. */
export function fire(state, now = state.updatedAt) {
  if (!state.tube.length) return { state, shell: null };
  const shell = state.tube[0];
  const next = { ...state, tube: state.tube.slice(1), revealedTo: null, updatedAt: now };
  return { state: next, shell };
}

export function emptyTube(state) {
  return state.tube.length === 0;
}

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

/* ---- health and the turn ------------------------------------------------ */

/* The only way health changes: clamped at nothing, and the win settled in the
 * same place, so there is one definition of losing. */
export function damage(state, seat, amount, now = state.updatedAt) {
  if (!isSeat(seat)) return state;
  const points = Math.max(0, Math.round(Number(amount) || 0));
  if (!points) return state;
  const me = state.seats[seat];
  /* Only faded charges left: the next hit kills, whatever it is. */
  const hp = me.hp <= me.faded ? 0 : Math.max(0, me.hp - points);
  const seats = state.seats.map((s) => (s.index === seat ? { ...s, hp } : s));
  const next = { ...state, seats, updatedAt: now };
  const down = seats[seat].hp <= 0;
  return down ? endGame(next, 1 - seat, 'health', now) : next;
}

export function heal(state, seat, amount, now = state.updatedAt) {
  if (!isSeat(seat)) return state;
  const points = Math.max(0, Math.round(Number(amount) || 0));
  const me = state.seats[seat];
  /* Faded charges do not heal: once only faded ones are left a cigarette is
   * spent for nothing, and the rules piece is expected to allow the use. */
  if (me.hp <= me.faded) return { ...state, updatedAt: now };
  const seats = state.seats.map((s) =>
    s.index === seat ? { ...s, hp: Math.min(s.hpMax, s.hp + points) } : s,
  );
  return { ...state, seats, updatedAt: now };
}

/* Whose turn is next.
 *
 * A blank fired at yourself does NOT end the turn: you act again, and blanks can
 * be chained indefinitely. That is the mechanic the whole game is built on and
 * the only case that keeps it. Shooting yourself live ends it, shooting the
 * other seat ends it whether the shell was live or blank, and being shot does
 * not cost the victim a turn. The only way a turn ends without firing is a beer
 * on the last shell of a load, and the end of a load always ends the turn -
 * which is why the rules piece passes keep: false when it reloads.
 *
 * Nothing survives a turn: the saw regrows when the turn ends (it survives a beer
 * inside the same turn, which is a different thing), the private reveal clears,
 * and an ejected shell stops being shown.
 *
 * A cuffed or jammed seat loses the turn they were about to take, once. */
export function advanceTurn(state, { keep = false, now = state.updatedAt } = {}) {
  const next = { ...state, revealedTo: null, ejected: null, sawed: false, updatedAt: now };
  if (keep) return next;
  const other = 1 - state.turn;
  if (next.cuffed === other) return { ...next, cuffed: null, turn: state.turn };
  /* the turn went to the other seat: the seat that cuffed last has had a turn
   * taken away from them in between, so their next turn may cuff again */
  if (next.jammed === other) return { ...next, jammed: null, turn: state.turn };
  return { ...next, turn: other, cuffLastBy: null };
}

/* Apply the handcuffs. The rules piece calls this rather than setting the two
 * fields itself, because the no-repeat rule and the skip have to be written in
 * the same place or one of them gets forgotten. */
export function useCuffs(state, seat, now = state.updatedAt) {
  if (!isSeat(seat)) return state;
  return appendLog(
    { ...state, cuffed: 1 - seat, cuffLastBy: seat, updatedAt: now },
    { kind: 'item', seat, now, item: 'cuffs' },
  );
}

export function endGame(state, seat, reason = 'health', now = state.updatedAt) {
  if (!isSeat(seat)) return state;
  return appendLog(
    { ...state, phase: 'over', winner: seat, paused: null, updatedAt: now },
    { kind: 'over', seat, now, detail: reason },
  );
}

/* ---- a seat that goes away --------------------------------------------- */

/* The policy for a disconnect is an open question, so the state can hold the
 * fact without deciding what it means: pause, and the caller either resumes,
 * forfeits (endGame) or lets the round void. */
export function pause(state, seat, reason = 'away', now = state.updatedAt) {
  if (state.phase !== 'turn') return state;
  return { ...state, phase: 'paused', paused: { seat, reason, at: now }, updatedAt: now };
}

export function resume(state, now = state.updatedAt) {
  if (state.phase !== 'paused') return state;
  return { ...state, phase: 'turn', paused: null, updatedAt: now };
}

/* ---- what a seat may do, and what it may see ---------------------------- */

export function legalActions(state, seat) {
  if (!isSeat(seat) || state.phase !== 'turn' || state.turn !== seat) return [];
  const me = state.seats[seat];
  const other = state.seats[1 - seat];
  if (!me.memberId || !other.memberId) return [];
  const out = [
    { kind: 'shoot', at: 'self' },
    { kind: 'shoot', at: 'other' },
  ];
  for (const id of new Set(me.items)) {
    if (!itemBlocked(state, seat, id)) out.push({ kind: 'item', item: id });
  }
  return out;
}

/* The one view a browser is allowed to have. The tube is a count, never an
 * order: the chambered shell appears only for the seat a magnifying glass was
 * used by, and the shell a beer ejected is public because the game shows it to
 * both seats. Everything else here is on the table anyway. */
export function publicView(state, seat = null) {
  const you = isSeat(seat) ? seat : null;
  const live = state.tube.filter((s) => s === 'live').length;
  const blank = state.tube.length - live;
  return {
    id: state.id,
    phase: state.phase,
    load: state.load,
    turn: state.turn,
    you,
    rules: { hpMax: state.rules.hpMax, faded: state.rules.faded, itemSlots: state.rules.itemSlots, damage: state.rules.damage },
    seats: state.seats.map((s) => ({
      index: s.index,
      memberId: s.memberId,
      name: s.name,
      hp: s.hp,
      hpMax: s.hpMax,
      faded: s.faded,
      items: s.items.slice(),
      seated: s.seated,
    })),
    tube: { left: state.tube.length, live, blank },
    chamber: you !== null && state.revealedTo === you ? chambered(state) : null,
    ejected: state.ejected,
    sawed: state.sawed,
    cuffed: state.cuffed,
    jammed: state.jammed,
    steal: state.steal ? { by: state.steal.by, item: state.steal.item, deadline: state.steal.deadline } : null,
    paused: state.paused,
    legal: you === null ? [] : legalActions(state, you),
    log: state.log.slice(-20),
    winner: state.winner,
    updatedAt: state.updatedAt,
  };
}

/* ---- the log ------------------------------------------------------------ */

/* A short, ordered account of what happened, for the panel and for the tests.
 * Kept to the last 200 entries: it is a running commentary, not a record. */
export function appendLog(state, { kind, seat = null, detail = '', now = state.updatedAt } = {}) {
  const entry = { at: now, kind, seat, detail };
  const log = state.log.concat(entry).slice(-200);
  return { ...state, log };
}
