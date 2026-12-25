/*
 * build-output.test.mjs — what the built bundle is allowed to contain.
 *
 * The app is one self-contained file, and it is deployed as that file. Its
 * config.json is read from its own origin: no build may reach outside the
 * deployment for configuration, because a repository we no longer develop in
 * would then be able to change where this app talks to.
 *
 * Run it after `npm run build`. It reads app/static/frontend/index.html, the
 * file the API serves at /app/, and fails on any reference to a remote config.
 */
import { execFileSync } from 'node:child_process';
import fs from 'fs';
import path from 'path';

const BUNDLE = path.resolve('app/static/frontend/index.html');
const CONFIG = path.resolve('app/static/frontend/config.json');

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name, extra); }
};

check('the bundle exists', fs.existsSync(BUNDLE), BUNDLE);
const html = fs.existsSync(BUNDLE) ? fs.readFileSync(BUNDLE, 'utf8') : '';

// the retired front-end repository, by name or by host: nothing in a shipped
// build may point at it
check('no reference to the retired repository', !/agent-office/i.test(html),
  (html.match(/.{0,60}agent-office.{0,60}/i) || [''])[0]);
check('no reference to raw.githubusercontent.com', !/raw\.githubusercontent\.com/i.test(html),
  (html.match(/.{0,60}raw\.githubusercontent\.com.{0,60}/i) || [''])[0]);
check('no reference to githubusercontent at all', !/githubusercontent/i.test(html));

// a config fetched from another host: any absolute URL that ends in config.json
const remoteConfig = html.match(/https?:\/\/[^\s"'`<>)]{0,200}config\.json/gi) || [];
check('no config.json is fetched from another host', remoteConfig.length === 0,
  remoteConfig.slice(0, 3).join(' | '));

// and the only config the bundle may name is its own, relative one
const configRefs = html.match(/[^\s"'`<>()]{0,40}config\.json/gi) || [];
const absolute = configRefs.filter((r) => /^(https?:)?\/\//i.test(r));
check('every config.json reference is relative', absolute.length === 0, absolute.slice(0, 3).join(' | '));

// the shell the API serves: a mount point and an inlined module, no siblings
check('the bundle carries the app mount', /id="root"/.test(html));
check('the bundle carries its own script', /<script[^>]*type="module"/.test(html));
/* The build splits now: the shell is a few hundred bytes and names its own
 * hashed siblings in ./assets/. What may never appear is a script or stylesheet
 * from somewhere else - a CDN, another origin, the retired repository. */
const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/gi)].map((m) => m[1]);
const links = [...html.matchAll(/<link[^>]+href="([^"]+)"/gi)].map((m) => m[1]);
const external = [...srcs, ...links].filter((u) => /^(https?:)?\/\//i.test(u) || u.startsWith('/'));
check('the bundle loads no external script', external.length === 0, external.slice(0, 3).join(' | '));
check('every script it names is one of its own', srcs.every((u) => u.startsWith('./')), srcs.slice(0, 3).join(' | '));
check('the bundle loads no external stylesheet', !links.some((u) => /^https?:/i.test(u)));

/* config.json next to it decides where the app's API lives. The dashboard is
 * published to a static host that serves no API, so the build names the one API
 * host it is allowed to name - and no other. An empty apiBase is the
 * same-origin case and stays legal. */
const API_HOSTS = new Set(['https://futureelitehq.alwaysdata.net']);
if (fs.existsSync(CONFIG)) {
  let cfg = null;
  try { cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { cfg = null; }
  check('config.json parses', !!cfg);
  const base = (cfg && typeof cfg.apiBase === 'string') ? cfg.apiBase.trim() : null;
  check('config.json has a string apiBase', base !== null, cfg && cfg.apiBase);
  check('config.json names our API host or none at all', base === '' || API_HOSTS.has(base), base);
  check('config.json keeps its flags', !!cfg && typeof cfg.flags === 'object' && cfg.flags !== null);
} else {
  check('config.json is built next to the bundle', false, CONFIG);
}

/* version.json says which build is being served. The deployed one still named
 * the standup-map branch months after this work started, so the check is that
 * it names this commit and nothing older. */
const VERSION = path.resolve('app/static/frontend/version.json');
if (fs.existsSync(VERSION)) {
  let ver = null;
  try { ver = JSON.parse(fs.readFileSync(VERSION, 'utf8')); } catch { ver = null; }
  check('version.json parses', !!ver);
  /* The build output is committed with the code, so a version.json built from
   * HEAD lands in the commit after it. Either is the truth; older is not. */
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const parent = execFileSync('git', ['rev-parse', 'HEAD^'], { encoding: 'utf8' }).trim();
  check('version.json names this commit or the one it was built into',
    !!ver && (ver.commit === head || ver.commit === parent), ver && ver.commit);
  check('version.json has a build id', !!ver && typeof ver.build === 'string' && ver.build.length >= 7);
  check('version.json has a build time', !!ver && !Number.isNaN(Date.parse(ver.builtAt)));
} else {
  check('version.json is built next to the bundle', false, VERSION);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
