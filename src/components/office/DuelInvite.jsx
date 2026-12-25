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

/* What is in the gun, as the server sends it: counts, never an order. The
 * round, the score and the healths moved to the plate at the side of the table,
 * where the clip keeps them. */
function Load({ match }) {
  const game = match.game;
  return (
    <>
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
  tables = [],
  invite = null,
  match = null,
  waitingFor = '',
  socketSelf = null,
  error = null,
  self = null,
  onInvite = null,
  onCancel = null,
  onAccept = null,
  onJoin = null,
  onDecline = null,
  onReady = null,
  onLeave = null,
  onShoot = null,
  onItem = null,
  /* The rematch button reads this prop and it was never handed over, so the
   * whole row was skipped and a finished match had no way back to a second
   * game. Bound here, and sent by the panel with the other handlers. */
  onRematch = null,
}) {
  const others = inviteable({ online, match }, self);
  const actions = match ? myActions({ match }) : [];
  const turn = match ? myTurn({ match }) : false;
  /* the seat that is not at the table, if one has walked out mid-round */
  const awaySeat = match && Array.isArray(match.away) ? match.away.findIndex(Boolean) : -1;
  const awayRow = awaySeat >= 0 && match.seats ? match.seats[awaySeat] : null;

  /* Who is actually at the table. Two seats, and nobody plays alone: a seat
   * with no member in it is a seat somebody still has to walk up to. */
  const seats = (match && match.seats) || [];
  const seated = seats.filter((s) => s && s.memberId).length;
  const bothHere = seated >= 2;
  const you = match && match.you !== null && match.you !== undefined ? match.you : null;
  const meReady = !!(match && you !== null && (match.ready || []).includes(you));
  const otherSeat = you !== null ? seats[1 - you] || null : null;
  /* who has already asked for another game, so the button says so instead of
     inviting a second press that changes nothing */
  const askedForRematch = !!(match && you !== null && (match.rematch || []).includes(you));
  const otherName = (otherSeat && otherSeat.name) || 'the other player';
  const leftBy = match && match.cancelledBy !== null && match.cancelledBy !== undefined
    ? (seats[match.cancelledBy] || {}).name || 'The other player'
    : null;

  return (
    <div className="duel-invite" role="region" aria-label="Duel table">
      {/* once the match is over there is nothing the member can do about a
          late action's error, so the end screen stays an end screen */}
      {error && !(match && match.phase === 'over') && (
        <Row><span className="duel-invite-error">{error.detail || error.code}</span></Row>
      )}

      {/* the socket says who it is signed in as: if that is not the account this
          screen belongs to, say so instead of letting every action fail quietly */}
      {socketSelf && self && socketSelf !== self && (
        <Row>
          <span className="duel-invite-error">
            This table is connected as a different account. Reload this tab to sign in again.
          </span>
        </Row>
      )}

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
          <Load match={match} />
          {(match.phase === 'lobby' || match.phase === 'between') && (
            <>
              {/* Between rounds the server waits for the same press it waits for
                  in the lobby: without this the match sat at the end of round one
                  with no control at all and no way out but a reload. */}
              {match.phase === 'between' && (
                <Row>
                  <span className="duel-invite-note">
                    {`Round ${match.round} is over. Press to deal the next one.`}
                  </span>
                </Row>
              )}
              {!bothHere && (
                <Row>
                  <span className="duel-invite-note">
                    Waiting for {waitingFor || 'somebody to take the other seat'}. Nobody plays alone.
                  </span>
                </Row>
              )}
              {bothHere && meReady && (
                <Row>
                  <span className="duel-invite-note">
                    Waiting for {otherName} to {match.phase === 'between' ? 'press' : 'sit down'}.
                  </span>
                </Row>
              )}
              <Row>
                {bothHere && !meReady && (
                  <button type="button" className="board-btn" onClick={() => onReady && onReady(match)}>
                    {match.phase === 'between' ? 'Deal the next round' : 'Sit down'}
                  </button>
                )}
                <button type="button" className="board-btn ghost" onClick={() => onLeave && onLeave(match)}>
                  Leave
                </button>
              </Row>
            </>
          )}
          {match.phase === 'playing' && (
            <>
              <Row>
                <span className="duel-invite-note">{turn ? 'Your turn.' : 'Their turn.'}</span>
              </Row>
              {/* A seat that walks out is held for a minute and then forfeits.
                  Without a line here the player still at the table reads "Their
                  turn" and nothing else for that whole minute, which looks like
                  the game hanging rather than a seat being kept open. */}
              {awayRow && (
                <Row>
                  <span className="duel-invite-note">
                    {awaySeat === match.you
                      ? `Your seat is being held for ${match.holdSeconds || 60} seconds.`
                      : `${awayRow.name || 'The other player'} left the table. Their seat is held for ` +
                        `${match.holdSeconds || 60} seconds.`}
                  </span>
                </Row>
              )}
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
            <Row>
              <span className="duel-invite-note">
                {leftBy ? `${leftBy} left the table.` : 'The match is over.'}
              </span>
              {/* the rematch: both seats press, and the same two are dealt a
                  fresh match at the same table. A match that ends with no way
                  back means the second game never happens */}
              {otherSeat && otherSeat.memberId && onRematch && (
                <button
                  type="button"
                  className="board-btn"
                  onClick={() => onRematch(match)}
                  disabled={askedForRematch}
                >
                  {askedForRematch ? `Waiting for ${otherName}` : 'Play again'}
                </button>
              )}
            </Row>
          )}
        </>
      )}

      {mode === 'idle' && (
        <>
          {waitingFor && (
            <Row>
              <span className="duel-invite-note">Waiting for {waitingFor} to join the table.</span>
              <button type="button" className="board-btn ghost" onClick={() => onCancel && onCancel()}>
                Cancel
              </button>
            </Row>
          )}
          {!waitingFor && tables.length > 0 && (
            <>
              {tables.map((t) => (
                <Row key={t.id}>
                  <span className="duel-invite-note">
                    {(t.host || 'A member')}'s table has a seat free
                  </span>
                  <button type="button" className="board-btn" onClick={() => onJoin && onJoin(t)}>
                    Join
                  </button>
                </Row>
              ))}
            </>
          )}
          {!waitingFor && others.length === 0 && tables.length === 0 && (
            <Row><span className="duel-invite-note">Nobody else is online.</span></Row>
          )}
          {!waitingFor && others.map((m) => (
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
