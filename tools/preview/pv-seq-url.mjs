/* pv-seq-url.mjs — the same stepped capture, off the served preview.
 * usage: node tools/preview/pv-seq-url.mjs <query> <outDir> <t0> <t1> <step>
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const [, , base = '', outDir = '/tmp/seq', t0 = '0', t1 = '2300', step = '100'] = process.argv;
const URL = `https://futureelitehq.alwaysdata.net/app/preview/tools/preview/duel-preview.html${base}&dpr=1`;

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
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.goto(URL, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction('window.__swingReady === true', { timeout: 90000 });
await new Promise((r) => setTimeout(r, 5000));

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
