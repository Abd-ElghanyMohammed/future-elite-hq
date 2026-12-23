/*
 * tasks-due.test.mjs — when a task reads as late, and when it reads as soon.
 *
 * The panel and the desk screen both colour a task from this, so it decides
 * what the team sees as late. The rules come from the API rather than from a
 * second opinion: the server's own is_overdue, or the server's own missed
 * status. is_overdue alone is not enough - it is false for a task the server
 * has already swept to missed, which is exactly the case a screen would get
 * wrong by guessing.
 */
import { dueState } from '../src/lib/tasks.js';

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); }
};

const NOW = Date.parse('2026-12-24T00:00:00Z');
const at = (ms) => new Date(NOW + ms).toISOString();
const H = 3600 * 1000;

check('no task, no state', dueState(null, NOW) === 'none');
check('a task with no due date is not late', dueState({ status: 'assigned', due_at: null }, NOW) === 'none');
check('a nonsense date is not late', dueState({ status: 'assigned', due_at: 'soon' }, NOW) === 'none');

check('the server saying overdue is enough', dueState({ status: 'assigned', is_overdue: true, due_at: at(48 * H) }, NOW) === 'overdue');
check('a missed task is overdue even though is_overdue is false',
  dueState({ status: 'missed', is_overdue: false, due_at: at(-48 * H) }, NOW) === 'overdue');

check('an hour past is overdue', dueState({ status: 'assigned', due_at: at(-H) }, NOW) === 'overdue');
check('exactly now is overdue', dueState({ status: 'assigned', due_at: at(0) }, NOW) === 'overdue');
check('six hours away is soon', dueState({ status: 'assigned', due_at: at(6 * H) }, NOW) === 'soon');
check('just inside a day is soon', dueState({ status: 'assigned', due_at: at(23 * H) }, NOW) === 'soon');
check('just outside a day is not soon', dueState({ status: 'assigned', due_at: at(25 * H) }, NOW) === 'due');
check('a week away is just due', dueState({ status: 'assigned', due_at: at(7 * 24 * H) }, NOW) === 'due');

// a submitted task is not late even if its date has passed: the work is in
check('submitted work past its date is not flagged',
  dueState({ status: 'submitted', is_overdue: false, due_at: at(-2 * H) }, NOW) === 'none');
check('closed work is not flagged either',
  dueState({ status: 'done', is_overdue: false, due_at: at(-40 * H) }, NOW) === 'none');

// the window is measured from the caller's clock, so a test can pin it
check('the window follows the clock it is given',
  dueState({ status: 'assigned', due_at: at(6 * H) }, NOW + 5 * H) === 'soon'
  && dueState({ status: 'assigned', due_at: at(6 * H) }, NOW + 7 * H) === 'overdue');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
