/*
 * DuelInvite.jsx — the room's panel: who is online, who is asking, and what the
 * table is doing right now.
 *
 * It is drawn from the room's own parts on purpose - the prompt row and the
 * board buttons the office already uses - so it reads as part of the room
 * rather than a dialog dropped on top of it. It holds no state: the panel is a
 * function of what the server last said, which is the only way the two screens
 * can agree.
 */
import { inviteable, myActions, myTurn } from '../../lib/duelClient.js';

function Row({ children }) {
  return <div className="duel-invite-row">{children}</div>;
}

function Shot({ at, onShoot }) {
  return (
    <button type="button" className="board-btn" onClick={() => onShoot(at)}>
      {at === 'self' ? 'Shoot yourself' : 'Shoot them'}
    </button>
  );
}

/* The table's own numbers, as the server sends them: counts, never an order. */
function Table({ match }) {
  const game = match.game;
  const seats = match.seats || [];
  const me = seats[match.you] || {};
  const them = seats[1 - match.you] || {};
  return (
    <>
      <Row>
        <span className="duel-invite-note">
          Round {match.round} · {match.roundWins[0]}–{match.roundWins[1]}
        </span>
      </Row>
      <Row>
        <span className="duel-invite-note">
          You {me.hp ?? '–'}/{me.hpMax ?? '–'} · {them.name || 'them'} {them.hp ?? '–'}/
          {them.hpMax ?? '–'}
        </span>
      </Row>
      {game && (
        <Row>
          <span className="duel-invite-note">
            {game.tube.live} live, {game.tube.blank} blank · {game.tube.left} in the gun
            {game.sawed ? ' · sawed' : ''}
            {game.cuffed === match.you ? ' · you are cuffed' : ''}
          </span>
        </Row>
      )}
    </>
  );
}

export default function DuelInvite({
  mode,
  online = [],
  invite = null,
  match = null,
  error = null,
  self = null,
  onInvite = null,
  onAccept = null,
  onDecline = null,
  onReady = null,
  onLeave = null,
  onShoot = null,
  onItem = null,
}) {
  const others = inviteable({ online, match }, self);
  const actions = match ? myActions({ match }) : [];
  const turn = match ? myTurn({ match }) : false;

  return (
    <div className="duel-invite" role="region" aria-label="Duel table">
      {error && <Row><span className="duel-invite-error">{error.detail || error.code}</span></Row>}

      {mode === 'offline' && (
        <Row><span className="duel-invite-note">Connecting to the table…</span></Row>
      )}

      {mode === 'invited' && invite && (
        <>
          <Row><span className="duel-invite-note">{invite.name || 'Somebody'} wants to play.</span></Row>
          <Row>
            <button type="button" className="board-btn" onClick={() => onAccept && onAccept(invite)}>
              Accept
            </button>
            <button type="button" className="board-btn ghost" onClick={() => onDecline && onDecline(invite)}>
              Decline
            </button>
          </Row>
        </>
      )}

      {mode === 'table' && match && (
        <>
          <Table match={match} />
          {match.phase === 'lobby' && (
            <Row>
              <button type="button" className="board-btn" onClick={() => onReady && onReady(match)}>
                Sit down
              </button>
              <button type="button" className="board-btn ghost" onClick={() => onLeave && onLeave(match)}>
                Leave
              </button>
            </Row>
          )}
          {match.phase === 'playing' && (
            <>
              <Row>
                <span className="duel-invite-note">{turn ? 'Your turn.' : 'Their turn.'}</span>
              </Row>
              {turn && (
                <Row>
                  {actions.some((a) => a.kind === 'shoot' && a.at === 'self') && (
                    <Shot at="self" onShoot={onShoot} />
                  )}
                  {actions.some((a) => a.kind === 'shoot' && a.at === 'other') && (
                    <Shot at="other" onShoot={onShoot} />
                  )}
                  {actions.filter((a) => a.kind === 'item').map((a) => (
                    <button
                      key={a.item}
                      type="button"
                      className="board-btn ghost"
                      onClick={() => onItem && onItem(a.item)}
                    >
                      {a.item}
                    </button>
                  ))}
                </Row>
              )}
            </>
          )}
          {match.phase === 'over' && (
            <Row><span className="duel-invite-note">The match is over.</span></Row>
          )}
        </>
      )}

      {mode === 'idle' && (
        <>
          {others.length === 0 && (
            <Row><span className="duel-invite-note">Nobody else is online.</span></Row>
          )}
          {others.map((m) => (
            <Row key={m.id}>
              <span className="duel-invite-note">{m.name || 'A member'}</span>
              <button type="button" className="board-btn" onClick={() => onInvite && onInvite(m)}>
                Invite
              </button>
            </Row>
          ))}
        </>
      )}
    </div>
  );
}
