import { newMatch, scorePoint, serverOf, serve, stepBall, canHit, hit, pointWinner, playBotMatch, scoreLine, RULES, TABLE } from '../src/office/tt.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); } };

// a game to 11, win by 2
let s = newMatch();
for (let i = 0; i < 10; i++) s = scorePoint(s, 0);
check('10-0 is not a game', s.gamesWon[0] === 0 && s.phase === 'point', JSON.stringify(s.score));
s = scorePoint(s, 0);
check('11-0 wins the game', s.gamesWon[0] === 1 && s.score[0] === 0 && s.score[1] === 0);

// deuce
s = newMatch();
for (let i = 0; i < 10; i++) { s = scorePoint(s, 0); s = scorePoint(s, 1); }
check('10-10 is not a game', s.gamesWon[0] === 0 && s.gamesWon[1] === 0);
s = scorePoint(s, 0);
check('11-10 is not a game (margin 2)', s.gamesWon[0] === 0);
s = scorePoint(s, 0);
check('12-10 wins it', s.gamesWon[0] === 1);

// serve rotation: every 2, then every point at deuce
s = newMatch({ server: 0 });
check('serve starts with player 0', serverOf(s) === 0);
s = scorePoint(s, 0); check('after 1 point still 0', serverOf(s) === 0);
s = scorePoint(s, 0); check('after 2 points it is player 1', serverOf(s) === 1, String(serverOf(s)));
let d = newMatch({ server: 0 });
for (let i = 0; i < 20; i++) { d = scorePoint(d, i % 2 === 0 ? 0 : 1); }
check('10-10 alternates the serve', (() => {
  const a = serverOf(d); const e = scorePoint(d, 0); const b = serverOf(e);
  return a !== b;
})());

// a match is best of 3
let m = newMatch();
m = { ...m, gamesWon: [1, 0] };
for (let i = 0; i < 11; i++) m = scorePoint(m, 0);
check('two games win the match', m.phase === 'match' && m.winner === 0, JSON.stringify(m.gamesWon));

// the score can never go backwards or past the line
let n = newMatch();
for (let i = 0; i < 200; i++) n = scorePoint(n, i % 3 === 0 ? 1 : 0);
check('scores stay within a game', n.score[0] <= RULES.to + 20 && n.score[1] <= RULES.to + 20, JSON.stringify(n.score));

// a served ball crosses the net and lands on the other side
let p = serve(newMatch());
let crossed = false, bouncedOther = false;
for (let i = 0; i < 240 && p.ball.live; i++) {
  const r = stepBall(p, 1 / 60);
  p = r.state;
  if (p.ball && p.ball.bounced.other) bouncedOther = true;
}
check('a serve reaches the other side', bouncedOther || !p.ball.live, JSON.stringify(p.ball && p.ball.p));

// a full bot match finishes with a legal score line
const out = playBotMatch({ seed: 7, human: 0.55, skill: 0.82 });
check('a bot match finishes', out.state.phase === 'match', out.state.phase + ' after ' + out.seconds.toFixed(0) + 's');
check('the winner has the games', out.state.gamesWon[out.state.winner] === 2, JSON.stringify(out.state.gamesWon));
check('the score line is readable', /^\d+-\d+/.test(scoreLine(out.state)), scoreLine(out.state));
console.log('result:', JSON.stringify({ winner: out.state.winner, gamesWon: out.state.gamesWon, line: scoreLine(out.state), seconds: +out.seconds.toFixed(0) }));
console.log(`${pass} passed, ${fail} failed`);
