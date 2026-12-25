import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/tmp/pv';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
const s = http.createServer((q, r) => {
  const u = decodeURIComponent((q.url || '/').split('?')[0]);
  const f = path.join(ROOT, u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end('no'); return; }
  r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
});
await new Promise((r) => s.listen(5299, '127.0.0.1', r));
const b = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
});
const p = await b.newPage();
p.on('request', (r) => { if (/hands|shotgun/.test(r.url())) console.log('REQ', r.url().split('/').pop()); });
p.on('requestfailed', (r) => console.log('FAIL', r.url().split('/').pop(), r.failure() && r.failure().errorText));
p.on('response', (r) => { if (/hands/.test(r.url())) console.log('RES', r.status(), r.url().split('/').pop()); });
p.on('console', (m) => { const t = m.text(); if (/hand|glb|error/i.test(t)) console.log('LOG', t.slice(0, 200)); });
await p.goto('http://127.0.0.1:5299/tools/preview/duel-preview.html?state=hold&seat=0&life=3,2&dpr=1', { waitUntil: 'load', timeout: 60000 });
await new Promise((r) => setTimeout(r, 14000));
await b.close();
s.close();
