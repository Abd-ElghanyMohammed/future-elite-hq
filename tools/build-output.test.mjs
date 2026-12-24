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
check('the bundle loads no external script', !/<script[^>]+src=/i.test(html));
check('the bundle loads no external stylesheet', !/<link[^>]+rel="stylesheet"[^>]+href="https?:/i.test(html));

// config.json next to it must be the same-origin one the API serves
if (fs.existsSync(CONFIG)) {
  let cfg = null;
  try { cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { cfg = null; }
  check('config.json parses', !!cfg);
  check('config.json names no remote apiBase', !cfg || !cfg.apiBase || cfg.apiBase === '',
    cfg && cfg.apiBase);
} else {
  check('config.json is built next to the bundle', false, CONFIG);
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
