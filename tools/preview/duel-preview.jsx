/*
 * A preview page for the duel's seated view, for looking at the table without
 * walking to it in the office. Not part of the build: vite only bundles
 * index.html, and nothing in the app imports this file.
 *
 * ?state=play   the table with a card up and the plate at the side
 * ?state=stats  the end-of-match totals over the cash case
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import DuelSeatView from '../../src/components/office/DuelSeat.jsx';
import DuelHud from '../../src/components/office/DuelHud.jsx';
import '../../src/styles.css';

const state = new URLSearchParams(location.search).get('state') || 'play';

const match = {
  id: 'preview',
  phase: state === 'stats' ? 'over' : 'playing',
  round: 2,
  roundWins: [1, 0],
  winner: state === 'stats' ? 0 : null,
  you: 0,
  bestOf: 3,
  seats: [
    { name: 'A', hp: 3, hpMax: 4, items: ['beer', 'glass', 'cuffs'] },
    { name: 'B', hp: 2, hpMax: 4, items: [] },
  ],
  game: { tube: { live: 2, blank: 1, left: 3 }, sawed: false, cuffed: null, turn: 0, phase: 'turn' },
  stats: [
    { shots: 16, ejected: 36, loaded: 40, cigarettes: 2, beerMl: 990 },
    { shots: 9, ejected: 14, loaded: 20, cigarettes: 0, beerMl: 330 },
  ],
};

createRoot(document.getElementById('root')).render(
  <DuelSeatView
    seat={0}
    over={state === 'stats'}
    panel={<DuelHud match={match} lastEvent={null} />}
  />,
);
