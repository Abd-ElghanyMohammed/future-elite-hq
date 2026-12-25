/* pv-seq3.mjs — step the damage move on a built preview, one page, no reloads.
 * usage: node tools/preview/pv-seq3.mjs <query> <outDir> <t0> <t1> <step>
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [, , base = '', outDir = '/tmp/seq', t0 = '0', t1 = '2300', step = '100'] = process.argv;
const ROOT = '/tmp/pv';
const PAGE = '/tools/preview/duel-preview.html';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.webp': 'image/webp', '.woff2': 'font/woff2' };

/* The preview page sits in a subdirectory, so a model fetched relative to it
 * lands under tools/preview/models/... while the build puts models at the
 * root. Without this fallback the hands 404 and the code hands draw instead -
 * exactly the "flat pale plates" the seat view was being judged on. */
const server = http.createServer((req, res) => {
  const u = decodeURIComponent((req.url || '/').split('?')[0]);
  let f = path.join(ROOT, u);
  if (!fs.existsSync(f)) {
    const tail = u.match(/(models|audio|assets)\/(.*)$/);
    if (tail) f = path.join(ROOT, tail[1], tail[2]);
  }
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('no'); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(5299, '127.0.0.1', r));

fs.mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
    '--use-gl=angle', '--use-angle=swiftshader', '--window-size=1280,800'],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror: ' + e.message));
page.on('requestfailed', (r) => console.log('reqfail: ' + r.url() + ' ' + (r.failure() && r.failure().errorText)));
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:5299${PAGE}${base}&dpr=1`, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction('window.__swingReady === true', { timeout: 60000 });
await new Promise((r) => setTimeout(r, Number(process.env.WAIT || 4000)));

let n = Number(process.env.START_AT || 0);
for (let t = Number(t0); t <= Number(t1); t += Number(step)) {
  await page.evaluate((tt) => window.__setSwing(tt), t);
  await new Promise((r) => setTimeout(r, 700));
  const name = String(++n).padStart(4, '0') + '.png';
  await page.screenshot({ path: `${outDir}/${name}`, captureBeyondViewport: false });
  process.stdout.write(`${t} `);
}
console.log(`\n${n} frames -> ${outDir}`);
await browser.close();
server.close();
