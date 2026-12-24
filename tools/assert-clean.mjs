/*
 * assert-clean.mjs - refuse to build from a tree that is not a commit.
 *
 * A build from a modified tree writes a version.json that says "dirty": true,
 * and an artifact nobody can rebuild from any commit is an artifact nobody can
 * debug. app/static/frontend is excluded because it is the build output and
 * this build is about to rewrite it.
 *
 * The usual culprit is the tracked node_modules symlink: npm ci replaces it
 * with a real directory. Install elsewhere and restore the symlink
 * (git checkout -- node_modules) before building.
 */
import { execFileSync } from 'node:child_process';

const EXCLUDE = ':(exclude)app/static/frontend';

let status;
try {
  status = execFileSync('git', ['status', '--porcelain', '--', '.', EXCLUDE], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (error) {
  console.error('assert-clean: could not read git status; refusing to build.');
  console.error(String(error && error.message ? error.message : error));
  process.exit(1);
}

const entries = status.split('\n').filter(Boolean);
if (entries.length > 0) {
  console.error('assert-clean: the source tree is not clean, so this build could not be reproduced from any commit.');
  for (const entry of entries) console.error(`  ${entry}`);
  console.error('Commit or revert the above (and restore the tracked node_modules symlink), then build again.');
  process.exit(1);
}

console.log('assert-clean: source tree clean.');
