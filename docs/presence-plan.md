# Presence: what is wrong, and the fix in order

## The defect

Presence in this app is the open websocket, and the server has no ping of its own, no read
timeout and no presence sweep. When a renderer crashes, Chrome keeps the websocket alive in
its network process, so the server never sees a close and waits on TCP keepalive, which is
two hours by default. The dead member therefore stays in presence, and presence is what draws
a figure at their desk.

The client cannot work around this. It sends `{type:"pos"}` only when the position actually
changes (throttled to 100 ms, suppressed within 0.01 units and half a degree), plus
`{type:"ping"}` every two seconds, which carries no position. So a member standing perfectly
still produces no position traffic at all, and silence means either "standing still" or
"gone". Any client-side staleness rule would dim a live member who is simply not moving.

The fifteen seconds in the client (`App.jsx`, `max(3000, stale_after_seconds * 1000)`) is the
server's position TTL applied to the HTTP poll. It never applies to the socket path.

## The fix, in deployment order

1. Server first: when a ping arrives for a member, rebroadcast that member's last known
   position to the other clients in the room as a normal delta. The client already pings every
   two seconds, so a live member generates a steady trickle that means "still here, still at
   this point", and a dead one generates nothing. No new client frames, no sweeper, no
   threshold guess.
2. Client second: feed socket snapshots and deltas into the same last-seen map the HTTP poll
   already keeps, instead of bypassing it while the socket carries the room (about four lines
   in `App.jsx`; the map and the pruning logic already exist).
3. Threshold: five to six seconds. A live member is expected to produce traffic every two
   seconds, so this is three missed ticks, not a guess.
4. On expiry, stop drawing the member as present: draw them dimmed at their desk, not walking
   home (already done in `ThreeOffice.jsx`, the `st.hadNet` snap), and stop calling them live
   now in the roster.

## Deployment order matters

A client carrying the new rule against an old server would dim every member who is standing
still. Server first, always, and only then the client.

## Not fixed by this

The roster's `is_online` badge comes from server-tracked presence, so it has the same hole
until the sweep or the ping rebroadcast exists. A crashed member shows as live for as long as
their socket survives.
