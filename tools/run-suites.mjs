/*
 * run-suites.mjs — run every suite, report every suite, fail at the end.
 *
 * The package test chain used to join the suites with &&, so the first red test
 * hid every test after it: one broken duel expectation meant the table tennis,
 * pose, net, link, due and build-output suites never ran at all, and nobody
 * could tell a green repo from a red one. A suite that is not run is not
 * evidence of anything.
 *
 * So this runs all of them, keeps every result, prints one line per suite with
 * its check count and its time, repeats the failing lines for anything red, and
 * exits non-zero at the end if any of them failed.
 *
 *   node tools/run-suites.mjs            # everything
 *   node tools/run-suites.mjs --only duel
 *
 * The list comes from package.json, so a suite added there is picked up here
 * without editing this file. `test` and `test:duel` are the entry points and
 * are skipped so nothing recurses.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const scripts = pkg.scripts || {};

const DUEL = ['test:duel:model', 'test:duel:rules', 'test:duel:match', 'test:duel:redaction'];
const ENTRIES = new Set(['test', 'test:duel']);

const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > -1 ? process.argv[onlyArg + 1] : null;

/* Duel first: it is the newest code and the one most likely to be red. */
const rest = Object.keys(scripts).filter(
  (key) => key.startsWith('test:') && !ENTRIES.has(key) && !DUEL.includes(key),
);
const suites = (only === 'duel' ? DUEL : DUEL.concat(rest))
  .filter((key) => typeof scripts[key] === 'string')
  .map((key) => ({ key, command: scripts[key] }));

if (!suites.length) {
  process.stdout.write('run-suites: no suites to run\n');
  process.exit(1);
}

/* The suites each report in their own words - "34 checks passed", "15 passed, 0
 * failed", "63 files, every name bound" - so the count is read from whichever
 * one this suite speaks, and a suite that says nothing is reported as such
 * rather than as zero. */
function countOf(out) {
  const patterns = [
    /(\d+)\s+checks? passed/i,
    /(\d+)\s+passed,\s*\d+\s+failed/i,
    /(\d+)\s+files, every name bound/i,
    /(\d+)\s+passing/i,
  ];
  for (const re of patterns) {
    const hit = out.match(re);
    if (hit) return Number(hit[1]);
  }
  return (out.match(/^ok\b/gm) || []).length;
}

const results = [];
for (const suite of suites) {
  const started = Date.now();
  const run = spawnSync(suite.command, {
    cwd: root,
    shell: true,
    encoding: 'utf8',
    timeout: 300000,
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  const ms = Date.now() - started;
  const out = `${run.stdout || ''}${run.stderr || ''}`;
  const passed = countOf(out);
  const failedChecks = (out.match(/^FAIL .*$/gm) || []).length;
  const ok = run.status === 0;
  results.push({ ...suite, ok, ms, passed, failedChecks, out, status: run.status });
  process.stdout.write(
    `${ok ? 'ok  ' : 'FAIL'} ${suite.key.padEnd(18)} ${String(passed).padStart(3)} checks  ${String(ms).padStart(6)} ms\n`,
  );
  if (!ok) {
    const lines = out
      .split('\n')
      .filter((line) => /^(FAIL|not ok)|Error|error:|assert|Cannot find/.test(line))
      .slice(0, 8);
    for (const line of lines) process.stdout.write(`       ${line.trim()}\n`);
    if (!lines.length) {
      process.stdout.write(`       ${(run.signal ? `killed by ${run.signal}` : `exit ${run.status}`)}\n`);
    }
  }
}

const bad = results.filter((r) => !r.ok);
const total = results.reduce((sum, r) => sum + r.passed, 0);
process.stdout.write(
  `\n${results.length} suites, ${results.length - bad.length} green, ${bad.length} red, ${total} checks passed\n`,
);
if (bad.length) {
  process.stdout.write(`red: ${bad.map((r) => r.key).join(', ')}\n`);
  process.exit(1);
}
