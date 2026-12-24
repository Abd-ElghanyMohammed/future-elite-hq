/*
 * DuelHud.jsx — what the table shows over itself.
 *
 * Three things, and they are the three the clip puts on screen:
 *
 *   - one item card at a time, over the near half, inside the painted box: white
 *     caps with a soft shadow, a title and one line, no plate behind it;
 *   - a small plate at the side with the round, the score and both healths, out
 *     of the middle of the table where the game is;
 *   - the block of counters the match ends on, with dot leaders, over the table.
 *
 * Plus the one thing that moves: the white bloom and the unsteady frame of a
 * shot. Nothing here decides anything - every number comes from the match the
 * server sent.
 */
import { useEffect, useRef, useState } from 'react';

/* The cards, in the clip's voice: caps, wide tracking, a title and one line of
 * plain instruction. The three the clip spells out are its own words; the rest
 * say what the item does in our rules, in the same voice. */
export const ITEM_COPY = {
  shotgun: ['SHOTGUN', "SHOOTING YOURSELF WITH A BLANK SKIPS THE DEALER'S TURN."],
  beer: ['BEER', 'YOU RACK THE SHOTGUN. ENDS ROUND ON LAST SHELL.'],
  saw: ['HAND SAW', 'SHOTGUN DEALS 2 DAMAGE.'],
  cigarettes: ['CIGARETTES', 'ONE MORE HEALTH. NEVER PAST THE LIMIT.'],
  jammer: ['JAMMER', 'THEY LOSE THEIR NEXT TURN. NOT TWICE IN A ROW.'],
  glass: ['MAGNIFYING GLASS', 'THE CHAMBERED SHELL. YOUR EYES ONLY.'],
  adrenaline: ['ADRENALINE', 'TAKE ONE OF THEIRS AND USE IT NOW.'],
  phone: ['BURNER PHONE', 'THE SHELL AFTER THIS ONE. THEY NEVER HEAR IT.'],
  inverter: ['INVERTER', 'FLIP THE CHAMBERED SHELL. LIVE BECOMES BLANK.'],
};

/* The counters, in the order the clip reads them. */
export const STAT_LINES = [
  ['SHOTS FIRED', 'shots'],
  ['SHELLS EJECTED', 'ejected'],
  ['SHELLS LOADED', 'loaded'],
  ['CIGARETTES SMOKED', 'cigarettes'],
  ['ML OF BEER DRANK', 'beerMl'],
];

/* Which card is up: the newest item this seat has been dealt and has not been
 * shown yet, held until it leaves the inventory. One at a time, swapped
 * straight, the way the clip does it. */
export function useItemCard(match) {
  const [card, setCard] = useState(null);
  const shown = useRef(new Set());
  const round = match ? match.round : null;

  const you = match && match.you !== null && match.you !== undefined ? match.you : null;
  const items = you !== null && match.seats && match.seats[you] ? match.seats[you].items || [] : [];
  const held = items.join(',');

  useEffect(() => {
    shown.current = new Set();
  }, [round]);

  useEffect(() => {
    if (!match || match.phase !== 'playing') {
      setCard(null);
      return;
    }
    if (card && !items.includes(card)) setCard(null);
    const fresh = items.find((id) => !shown.current.has(id));
    if (fresh && ITEM_COPY[fresh]) {
      shown.current.add(fresh);
      setCard(fresh);
    }
    // the inventory and the round are the only inputs; the card is not
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, round, match && match.phase]);

  return card;
}

/* The small plate: the round, the score, both healths. */
function Plate({ match }) {
  const seats = match.seats || [];
  const you = match.you;
  if (you === null || you === undefined) return null;
  const me = seats[you] || {};
  const them = seats[1 - you] || {};
  return (
    <div className="duel-plate" aria-label="Match">
      <div className="duel-plate-round">ROUND {match.round}</div>
      <div className="duel-plate-score">
        {match.roundWins[you]}<span>–</span>{match.roundWins[1 - you]}
      </div>
      <div className="duel-plate-hp">
        <span className="duel-plate-me">YOU {me.hp ?? '–'}/{me.hpMax ?? '–'}</span>
        <span className="duel-plate-them">
          {them.name || 'THEM'} {them.hp ?? '–'}/{them.hpMax ?? '–'}
        </span>
      </div>
    </div>
  );
}

/* The end of the match: five counters and a headline, in white caps. */
function Stats({ match }) {
  const you = match.you;
  const row = match.stats && you !== null && you !== undefined ? match.stats[you] || {} : {};
  const won = match.winner === you;
  /* A match can end without a shot being fired: a seat that leaves is held for
   * sixty seconds and then forfeits. With nothing said, that reads as the game
   * giving up on the player, so the screen names who left, how long their seat
   * was held, and who takes the match. */
  const held = (match.away || []).find(Boolean);
  const forfeitSeat =
    held && match.cancelledBy === null && match.winner !== null && match.winner !== undefined
      ? 1 - match.winner
      : null;
  const forfeitSeatRow = forfeitSeat !== null && match.seats ? match.seats[forfeitSeat] : null;
  const winnerRow = match.winner !== null && match.winner !== undefined && match.seats
    ? match.seats[match.winner]
    : null;
  const forfeit = forfeitSeatRow
    ? `${forfeitSeatRow.name || 'The other player'} left the table and did not come back within ` +
      `${match.holdSeconds || 60} seconds. ${(winnerRow && winnerRow.name) || 'The other player'} takes the match.`
    : null;
  return (
    <div className="duel-stats" aria-label="Match totals">
      <div className="duel-stats-head">{won ? 'CONGRATULATIONS' : 'THE MATCH IS OVER'}</div>
      {forfeit && <div className="duel-stats-note">{forfeit}</div>}
      {STAT_LINES.map(([label, key]) => (
        <div className="duel-stats-row" key={key}>
          <span className="duel-stats-label">{label}</span>
          <span className="duel-stats-leader" />
          <span className="duel-stats-value">{row[key] ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

/* The bloom and the unsteady frame. The flash is a white sheet over the view;
 * the shake is the view itself moving for half a second, which is what a low
 * camera does under a shot without a camera rig to drive. */
function useShot(lastEvent) {
  const [flash, setFlash] = useState(0);
  const seen = useRef(null);
  useEffect(() => {
    if (!lastEvent || lastEvent.kind !== 'shot' || lastEvent === seen.current) return;
    seen.current = lastEvent;
    setFlash((n) => n + 1);
    const view = typeof document !== 'undefined' ? document.querySelector('.duel-seat-view') : null;
    if (view) {
      view.classList.remove('shake');
      void view.offsetWidth;
      view.classList.add('shake');
      setTimeout(() => view.classList.remove('shake'), 620);
    }
  }, [lastEvent]);
  return flash;
}

export default function DuelHud({ match = null, lastEvent = null }) {
  const card = useItemCard(match);
  const flash = useShot(lastEvent);
  if (!match) return null;
  const copy = card ? ITEM_COPY[card] : null;
  return (
    <div className="duel-hud">
      {copy && (
        <div className="duel-card" key={`${card}-${match.round}`}>
          <div className="duel-card-title">{copy[0]}</div>
          <div className="duel-card-line">{copy[1]}</div>
        </div>
      )}
      {match.phase === 'playing' && <Plate match={match} />}
      {match.phase === 'over' && <Stats match={match} />}
      {flash > 0 && <div className="duel-flash" key={flash} />}
    </div>
  );
}
