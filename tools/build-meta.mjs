/*
 * build-meta.mjs — the two files the build writes beside index.html.
 *
 * config.json says where the app's API lives. The dashboard is published to
 * GitHub Pages, which serves no API at all, so a build that ships an empty
 * apiBase posts its own login to the static host and gets a 405 back. The
 * published build therefore names the API host; a same-origin deployment (the
 * API serving its own /app/) is the one case that wants it blank, and that is
 * `FE_API_BASE= npm run build`.
 *
 * version.json says which build this is, in the shape the deployed app already
 * uses: build, commit, branch, dirty, builtAt, parent. The served one said
 * "standup-map" long after this branch existed, which made the dashboard lie
 * about what it was running.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const API_BASE = 'https://futureelitehq.alwaysdata.net';

const OUT = path.resolve('app/static/frontend');

function git(args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/* The same six fields the deployed version.json has, read from git so nobody
 * has to remember to bump anything. */
export function buildMeta(now = new Date()) {
  const commit = git(['rev-parse', 'HEAD']);
  const parent = git(['rev-parse', 'HEAD^']) || null;
  return {
    build: commit.slice(0, 12),
    commit,
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD']) || 'unknown',
    /* The build output itself is committed, so it would always look dirty the
     * moment a build wrote it. Dirty means the source was modified, not that
     * the output changed. */
    dirty: git(['status', '--porcelain', '--', '.', ':(exclude)app/static/frontend']) !== '',
    builtAt: now.toISOString(),
    parent,
  };
}

/* config.json keeps whatever flags the source file carries; only apiBase is the
 * build's to decide. */
export function writeConfig(outDir = OUT, apiBase = process.env.FE_API_BASE ?? API_BASE) {
  const file = path.join(outDir, 'config.json');
  let flags = {};
  try {
    const source = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (source && typeof source.flags === 'object' && source.flags) flags = source.flags;
  } catch {
    flags = {};
  }
  const value = { apiBase: String(apiBase).trim(), flags };
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  return value;
}

export function buildMetaPlugin() {
  return {
    name: 'duel-build-meta',
    closeBundle() {
      writeConfig(OUT);
      fs.writeFileSync(path.join(OUT, 'version.json'), `${JSON.stringify(buildMeta(), null, 2)}\n`);
    },
  };
}
