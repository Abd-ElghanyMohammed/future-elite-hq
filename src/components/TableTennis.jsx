/*
 * TableTennis.jsx — the table in the plaza, and the match played at it.
 *
 * The rules, the ball and the bot live in ../office/tt.js and are tested on
 * their own; this file only draws them and turns the pointer into a paddle.
 *
 * What the player looks like matters as much as what the ball does, so the
 * figure is given a stance at the table and a swing that follows the hit: the
 * paddle leaves the hand, the arm travels with it, and the body settles back
 * between points.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import Figure from './Figure.jsx';
import { lookOf } from '../office/look.js';
import { TABLE, newMatch, scorePoint, serve, stepBall, canHit, hit, botStep, pointWinner, serverOf, scoreLine, RULES } from '../office/tt.js';
import { play } from '../lib/sound.js';
import { sendTt, onTtMessage } from '../lib/ttLink.js';import { api } from '../lib/api.js';
import { newPose, onHit, onPoint, stepPose } from '../office/ttPose.js';
import { ballPacket, paddlePacket, readBall } from '../office/ttNet.js';

/* The plot the table stands on, out in the plaza between the office and the
 * cafe. The winners board hangs beside it. */
export const TT_SPOT = { x: 30, z: 7 };

const TABLE_TOP = TABLE.h;
// the ball travels over the room socket ten times a second while a match runs
const BALL_SEND_MS = 100;
const SCALE = 1;

/* One table: top, lines, net, legs. Drawn once in the world and again inside a
 * match, so the thing you walk up to is the thing you play on. */
export function TtTable({ x = 0, z = 0 }) {
  const w = TABLE.w;
  const l = TABLE.l;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, TABLE_TOP, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.05, l]} />
        <meshLambertMaterial color="#2f6a8f" />
      </mesh>
      {[
        [0, TABLE_TOP + 0.026, 0, w, 0.002, 0.03],
        [0, TABLE_TOP + 0.026, -l / 2 + 0.03, w, 0.002, 0.03],
        [0, TABLE_TOP + 0.026, l / 2 - 0.03, w, 0.002, 0.03],
        [-w / 2 + 0.03, TABLE_TOP + 0.026, 0, 0.03, 0.002, l],
        [w / 2 - 0.03, TABLE_TOP + 0.026, 0, 0.03, 0.002, l],
      ].map(([px, py, pz, sx, sy, sz], i) => (
        <mesh key={`ln${i}`} position={[px, py, pz]}>
          <boxGeometry args={[sx, sy, sz]} />
          <meshBasicMaterial color="#f4f6f7" />
        </mesh>
      ))}
      {/* the net */}
      <mesh position={[0, TABLE_TOP + TABLE.net / 2, 0]}>
        <boxGeometry args={[w + 0.12, TABLE.net, 0.012]} />
        <meshLambertMaterial color="#e8eef2" transparent opacity={0.75} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`post${s}`} position={[s * (w / 2 + 0.05), TABLE_TOP + TABLE.net / 2, 0]}>
          <boxGeometry args={[0.03, TABLE.net + 0.06, 0.03]} />
          <meshLambertMaterial color="#4a5560" />
        </mesh>
      ))}
      {/* legs */}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <mesh key={`leg${i}`} position={[sx * (w / 2 - 0.16), TABLE_TOP / 2, sz * (l / 2 - 0.2)]} castShadow>
          <boxGeometry args={[0.06, TABLE_TOP, 0.06]} />
          <meshLambertMaterial color="#5b6470" />
        </mesh>
      ))}
    </group>
  );
}

/* The paddle: a red face, a black back and a short handle, in a hand that
 * swings it. Kept as its own small object so both players can hold one. */
function Paddle({ x, y, z, swing, flip }) {
  const arc = Math.sin(swing * Math.PI);
  return (
    <group position={[x, y + arc * 0.32, z]} rotation={[(-0.9 + arc * 1.5) * (flip ? -1 : 1), 0, 0]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.085, 0.085, 0.014, 16]} />
        <meshLambertMaterial color="#c0392b" />
      </mesh>
      <mesh position={[0, 0, -0.008]}>
        <cylinderGeometry args={[0.085, 0.085, 0.01, 16]} />
        <meshLambertMaterial color="#22262b" />
      </mesh>
      <mesh position={[0, -0.11, 0]}>
        <boxGeometry args={[0.035, 0.12, 0.02]} />
        <meshLambertMaterial color="#8a6a45" />
      </mesh>
    </group>
  );
}

/* A player at one end: the member's own figure, the paddle in its hand, and
 * the stance and swing the match is asking for. */
function Player({ member, side, paddleX, swing, reaction, look }) {
  const anim = useRef({ moving: 0, cycle: 0, sit: 0, stance: 1, swing: 0 });
  useFrame(() => {
    anim.current.stance = 1;
    anim.current.swing = swing.current;
    // a point won or lost: the figure lifts or drops for a moment
    anim.current.moving = 0;
  });
  const z = side === 0 ? -(TABLE.l / 2 + 0.75) : TABLE.l / 2 + 0.75;
  const face = side === 0 ? 0 : Math.PI;
  return (
    <group position={[paddleX * 0.5, 0, z]} rotation={[0, face, 0]}>
      <group scale={0.92}>
        <Figure look={look} anim={anim} />
      </group>
      <Paddle x={paddleX * 0.5} y={1.05} z={0.32} swing={swing.current} flip={side === 1} />
      {reaction > 0 && (
        <mesh position={[0, 2.25 + reaction * 0.25, 0]}>
          <sphereGeometry args={[0.06, 8, 6]} />
          <meshBasicMaterial color={reaction > 0 ? '#67a659' : '#e2564a'} transparent opacity={Math.max(0, 1 - reaction)} />
        </mesh>
      )}
    </group>
  );
}

/* The match: its own canvas, its own camera behind one end, and the HUD. */
function Match({ me, opponent, net, onEnd, onLeave }) {
  const [state, setState] = useState(() => newMatch({ rules: RULES }));
  // In a match between two members one side owns the ball: seat 0 steps the
  // physics and streams it, the other side draws what it receives. A bot match
  // has no net at all, so it is always its own authority.
  const authority = !net || net.seat === 0;
  const [remoteBall, setRemoteBall] = useState(null);
  const [remoteHud, setRemoteHud] = useState('');
  const [remoteGames, setRemoteGames] = useState(null);
  const remotePaddle = useRef(null);
  const resultSent = useRef(false);
  const [hud, setHud] = useState({ score: [0, 0], line: '', server: 0, games: [0, 0] });
  const [over, setOver] = useState(null);
  const paddle = useRef([0, 0]);
  const swing = useRef([0, 0]);
  const reaction = useRef(0);
  // what the figure is doing: stance, swing, reaction, on their own clocks
  const pose = useRef(newPose());
  const stateRef = useRef(state);
  const pointer = useRef(0);
  const endedRef = useRef(false);
  stateRef.current = state;

  // the pointer across the table is where the paddle goes
  const onPointer = useCallback((e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.current = Math.max(-1, Math.min(1, t));
  }, []);

  useEffect(() => {
    let raf;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // both sides move their own paddle with the pointer: the far side sends
      // its position so the side running the physics can use the real one
      paddle.current[0] += (pointer.current * (TABLE.w / 2) - paddle.current[0]) * Math.min(1, dt * 12);
      if (!authority) {
        // the far side of a match draws the ball it is sent; it does not step it
        raf = requestAnimationFrame(tick);
        return;
      }
      let s = stateRef.current;
      if (s.phase === 'match') {
        if (!endedRef.current) {
          endedRef.current = true;
          setOver(s);
          onEnd && onEnd(s);
        }
        raf = requestAnimationFrame(tick);
        return;
      }
      if (s.phase === 'serve' || s.phase === 'point') {
        s = serve(s);
        stateRef.current = s;
        setState(s);
      }
      // the opponent's paddle: the real member's position when it has arrived,
      // otherwise the bot's chase, which is what a bot match uses
      if (remotePaddle.current === null) {
        paddle.current[1] = botStep(s, dt, paddle.current[1], 0.8);
      } else {
        paddle.current[1] += (remotePaddle.current * (TABLE.w / 2) - paddle.current[1]) * Math.min(1, dt * 12);
      }
      const { state: s1, event } = stepBall(s, dt);
      s = s1;
      if (event === 'bounce') play.step && play.step();
      if (event === 'point' || event === 'net') {
        const who = event === 'net' ? (s.ball.lastHitBy === 0 ? 1 : 0) : pointWinner(s);
        s = scorePoint(s, who);
        pose.current = onPoint(pose.current, who);
        play.step && play.step();
      }
      for (const p of [0, 1]) {
        const contact = canHit(s, p, paddle.current[p]);
        if (contact && p === 1) {
          const { state: s2 } = hit(s, p, contact);
          s = s2;
          pose.current = onHit(pose.current, p);
        } else if (contact && p === 0 && Math.abs(contact.x) < 0.9) {
          const { state: s2 } = hit(s, p, contact);
          s = s2;
          pose.current = onHit(pose.current, p);
        }
      }
      // the pose runs on its own clocks: the swing ends in about a third of a
      // second, the reaction fades over about two
      pose.current = stepPose(pose.current, dt);
      swing.current = pose.current.swing;
      reaction.current = pose.current.reaction;
      stateRef.current = s;
      setState(s);
      setHud({ score: s.score, line: scoreLine(s), server: serverOf(s), games: s.gamesWon });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onEnd]);

  // the ball, streamed: the authority sends its physics ten times a second
  useEffect(() => {
    if (!net || !authority) return undefined;
    const id = setInterval(() => {
      const packet = ballPacket(net.matchId, stateRef.current);
      if (packet) sendTt(packet);
    }, BALL_SEND_MS);
    return () => clearInterval(id);
  }, [net, authority]);

  // the far side sends only its paddle, so the authority plays against the real
  // player's position rather than against a guess
  useEffect(() => {
    if (!net || authority) return undefined;
    const id = setInterval(() => {
      const packet = paddlePacket(net.matchId, paddle.current[0]);
      if (packet) sendTt(packet);
    }, BALL_SEND_MS);
    return () => clearInterval(id);
  }, [net, authority]);

  // the other side of a match: the streamed ball, its score, and the end
  useEffect(() => {
    if (!net) return undefined;
    return onTtMessage((msg) => {
      if (!msg || !msg.type || msg.match_id !== net.matchId) return;
      if (msg.type === 'tt_ball') {
        const got = readBall(msg);
        if (!got) return;
        if (got.p) setRemoteBall({ p: got.p });
        if (got.px !== undefined) remotePaddle.current = got.px;
        if (got.hud) setRemoteHud(got.hud);
        if (got.games) setRemoteGames(got.games);
        return;
      }
      if (msg.type === 'tt_result') {
        const mine = !!(msg.winner && me && msg.winner === me.id);
        setOver((prev) => prev || { winner: mine ? 0 : 1, line: msg.score || '' });
        return;
      }
      if (msg.type === 'tt_end') onLeave && onLeave();
    });
  }, [net, me, onLeave]);

  // the result goes to the server once. It writes the row on the board and
  // tells both screens, so the name on the board is not one this client typed.
  useEffect(() => {
    if (!over || !net || !authority || resultSent.current) return;
    const winnerId = over.winner === 0 ? (me && me.id) : (opponent && opponent.id);
    if (!winnerId) return;
    resultSent.current = true;
    const g = over.gamesWon || [0, 0];
    sendTt({ type: 'tt_result', match_id: net.matchId, winner: winnerId, score: `${g[0]}-${g[1]}` });
  }, [over, net, authority, me, opponent]);

  const lookMe = useMemo(() => lookOf(me || { display_name: 'You' }), [me]);
  const lookOpp = useMemo(() => lookOf(opponent || { display_name: 'Bot' }), [opponent]);
  const shownBall = net && !authority ? remoteBall : state.ball;
  // the far side's score arrives with the ball: the last segment of the line
  const shownScore = net && !authority && /\d+\s*-\s*\d+/.test(remoteHud || '')
    ? (remoteHud.split(',').pop() || '').split('-').map((n) => Number(n) || 0)
    : hud.score;
  // the games come from the authority's stream too, so both screens agree
  const shownGames = net && !authority && remoteGames ? remoteGames : hud.games;

  return (
    <div className="tt-overlay" role="dialog" aria-label="Table tennis">
      <div className="tt-hud">
        <span className="tt-who">{me ? me.display_name : 'You'}</span>
        <strong className="tt-score">
          {shownGames[0]} · {shownScore[0]} — {shownScore[1]} · {shownGames[1]}
        </strong>
        <span className="tt-who">{opponent ? opponent.display_name : 'Bot'}</span>
      </div>
      <div className="tt-serve">{over ? '' : hud.server === 0 ? 'Your serve' : 'Their serve'}</div>
      <div
        className="tt-canvas"
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
      >
        <Canvas shadows dpr={[1, 2]} camera={{ position: [1.85, 4.15, -6.1], fov: 46 }} gl={{ antialias: true }}>
          <Aim />
          <color attach="background" args={['#0d1420']} />
          <ambientLight intensity={0.75} />
          <directionalLight position={[4, 9, 6]} intensity={1.5} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
          <directionalLight position={[-5, 6, -4]} intensity={0.5} />
          <TtTable />
          <Player member={me} side={0} paddleX={paddle.current[0]} swing={swing} reaction={reaction.current} look={lookMe} />
          <Player member={opponent} side={1} paddleX={paddle.current[1]} swing={swing} reaction={0} look={lookOpp} />
          {shownBall && (
            <mesh position={[shownBall.p[0], shownBall.p[1], shownBall.p[2]]} castShadow>
              <sphereGeometry args={[0.032, 12, 10]} />
              <meshLambertMaterial color="#f7f3e8" />
            </mesh>
          )}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
            <planeGeometry args={[9, 12]} />
            <meshLambertMaterial color="#5c7a4a" />
          </mesh>
        </Canvas>
      </div>
      <div className="tt-actions">
        {over ? (
          <>
            <strong>{over.winner === 0 ? 'You win the match' : `${opponent ? opponent.display_name : 'Bot'} wins the match`}</strong>
            <span className="muted small">{hud.line}</span>
            <button type="button" className="primary" onClick={onLeave}>Leave the table</button>
          </>
        ) : (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              if (net && authority) sendTt({ type: 'tt_leave', match_id: net.matchId });
              onLeave();
            }}
          >
            Leave the table
          </button>
        )}
      </div>
    </div>
  );
}

/* The shot: over the near player's right shoulder and above them, looking down
 * the table. Straight behind the player put their own back across the near half
 * of the table; offsetting to the right and raising the eye line keeps the whole
 * table clear, with the near player at the edge of frame rather than in the way. */
function Aim() {
  const { camera } = useThree();
  useEffect(() => {
    camera.lookAt(-0.15, 0.75, 0.55);
    camera.updateProjectionMatrix();
  }, [camera]);
  return null;
}


/* The winners board beside the table: the same rows the lobby shows, standing in
 * the plaza where the match was played, so the result is read where it happened
 * rather than in a panel over the office. It is a noticeboard read from across
 * the plaza, so its face is three metres wide and the type on it is sized for
 * that distance rather than for someone standing at the panel: three results at
 * a size that carries, instead of five that do not. */
export function TtBoard({ x = 0, z = 0, results, error, loading = false }) {
  const rows = (results || []).slice(0, 1);
  // the face carries the first name, not a cut-down string: an ellipsis in
  // someone's own name reads as a bug, and the panel has the whole name anyway
  const firstName = (n) => (String(n || '').trim().split(/\s+/)[0] || '');
  return (
    <group position={[x, 0, z]} rotation={[0, -Math.PI / 2, 0]}>
      {[-1.4, 1.4].map((dx) => (
        <mesh key={dx} position={[dx, 0.42, 0]} castShadow>
          <boxGeometry args={[0.1, 1.0, 0.1]} />
          <meshLambertMaterial color="#3f434a" />
        </mesh>
      ))}
      <mesh position={[0, 1.4, 0]} castShadow>
        <boxGeometry args={[3.2, 1.8, 0.07]} />
        <meshLambertMaterial color="#0f1c2b" />
      </mesh>
      {/* sprite: the face turns to whoever is looking at it, so the text reads
          level from the table instead of running downhill across the board.
          The z-index sits above the name tags (20/21) so a member's own pill
          never covers the board he walked over to read, and below the HUD (24
          and up) so the board never covers the controls. */}
      <Html position={[0, 1.4, 0.05]} center transform sprite distanceFactor={5.6} zIndexRange={[23, 23]} style={{ pointerEvents: 'none' }}>
        <div className="tt-world-board">
          <div className="tt-world-title">WINNERS</div>
          {error ? (
            <div className="tt-world-empty">The board could not be read</div>
          ) : !rows.length && loading ? (
            <div className="tt-world-empty">Reading…</div>
          ) : rows.length ? (
            rows.map((r, i) => (
              <div className="tt-world-row tt-world-latest" key={`${r.played_at || ''}-${i}`}>
                <span>{firstName(r.winner_name)}</span>
                {r.score ? <b>{r.score}</b> : null}
              </div>
            ))
          ) : (
            <div className="tt-world-empty">No matches yet</div>
          )}
        </div>
      </Html>
    </group>
  );
}

/* The winners board by the court: the last finished matches, read from the API
 * so every screen shows the same rows. Rows are written by the server when a
 * match ends, never by the client that won. */
export function TtWinners({ results, error, loading = false }) {
  return (
    <div className="tt-winners">
      <strong>WINNERS</strong>
      {error ? (
        <p className="muted small">The board could not be read just now.</p>
      ) : loading && !(results && results.length) ? (
        // a read is in flight and there is nothing older to keep: say nothing
        // rather than "no matches", which would read as a lost result
        <p className="muted small">Reading the board…</p>
      ) : results && results.length ? (
        <ul className="tt-winners-list">
          {results.map((r, i) => (
            <li key={`${r.played_at || ''}-${i}`}>
              <span className="tt-winner-name">{r.winner_name}</span>
              {r.score ? <span className="tt-winner-score">{r.score}</span> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">No matches yet. The first one takes the board.</p>
      )}
    </div>
  );
}

/* The lobby: what you get when you walk up to the table. */
export function TtLobby({
  members, me, onStart, onChallenge, onClose, invite, waiting, onAccept, onDecline, results, error,
}) {
  const online = (members || []).filter((m) => m && m.id !== (me && me.id)).slice(0, 6);
  return (
    <div className="tt-lobby" role="dialog" aria-label="Table tennis">
      <div className="tt-lobby-head">
        <strong>TABLE TENNIS</strong>
        <button type="button" className="ghost" onClick={onClose} aria-label="Close">×</button>
      </div>
      <p className="muted small">First to 11, best of 3. The serve changes every two points.</p>
      {invite && (
        <div className="tt-invite">
          <strong>{(invite.from && invite.from.name) || 'A member'} challenges you</strong>
          <div className="tt-invite-row">
            <button type="button" className="primary" onClick={() => onAccept(invite)}>Accept</button>
            <button type="button" className="ghost" onClick={onDecline}>Not now</button>
          </div>
        </div>
      )}
      {waiting ? <p className="muted small">Waiting for {waiting} to accept...</p> : null}
      <button type="button" className="primary" onClick={() => onStart(null)}>Play the bot</button>
      <ul className="tt-lobby-list">
        {online.map((m) => (
          <li key={m.id}>
            <span>{m.display_name}</span>
            <button type="button" className="ghost" onClick={() => onChallenge(m)}>Challenge</button>
          </li>
        ))}
      </ul>
      <TtWinners results={results} error={error} />
    </div>
  );
}

export default Match;
