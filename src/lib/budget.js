/*
 * budget.js - a promise with a deadline, not a cancellation.
 *
 * A caller waits this long for an answer, then carries on with what it has. The
 * request itself keeps going, so nothing is lost and nothing is sent twice: a
 * slow answer still lands, it just lands after the caller stopped waiting.
 */
export function withinBudget(p, ms) {
  let timer;
  return Promise.race([
    p,
    new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); }),
  ]).finally(() => clearTimeout(timer));
}

export default withinBudget;
