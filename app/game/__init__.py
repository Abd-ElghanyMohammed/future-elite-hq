"""The duel's rules, as the server plays them.

This package is the authority. It is a port of the JavaScript model the browser
and the tests were built against (`src/office/duel.js`, `duelMatch.js` and
`duelRules.js`), and `tests/test_duel_rules.py` carries the same vectors through
both so the two cannot drift apart quietly.

Nothing here reads a clock, a random source or the network: `now` and `rng` are
arguments, so a test can play a whole match in a millisecond and the websocket
can drive it from real time.
"""
