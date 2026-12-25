/* swing-frames.mjs — step the damage move and shoot each step.
 *
 * The headless renderer paints at about 2 fps, so a real-time stream of this
 * move is not possible here. What is possible, and what this does, is the real
 * camera on its real easing curve: the page is told how many milliseconds into
 * the move to stand, and the frame it draws there is shot. Played back at the
 * step interval, that is the move at the speed it runs.
 *
 * usage: node tools/preview/swing-frames.mjs <queryBase> <outDir> [t0] [t1] [step] [dpr]
 *   e.g. ... "?state=play&seat=0&life=3,2&hurt=0" out 0 2300 100 1
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const [, , base = '', outDir = '/tmp/swing', t0 = '0', t1 = '2300', step = '100', dpr = '1'] = process.argv;
const PAGE = process.env.PAGE || 'tools/preview/duel-preview.html';
const root = `http://127.0.0.1:5199/${PAGE}`;

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
    '--use-gl=angle', '--use-angle=swiftshader', '--window-size=1280,800'],
  defaultViewport: { width: 1280, height: 800 },
});

const frames = [];
let i = 0;
for (let t = Number(t0); t <= Number(t1); t += Number(step)) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('pageerror: ' + e.message));
  const url = `${root}${base}&frame=${t}&dpr=${dpr}`;
  await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  /* the preview mounts the scene 1.2 s after load and the props land just
     after that; wait past both before the shot */
  await new Promise((r) => setTimeout(r, 2200));
  const name = String(++i).padStart(4, '0') + '.png';
  await page.screenshot({ path: `${outDir}/${name}`, captureBeyondViewport: false });
  await page.close();
  frames.push({ i, t, file: name });
  process.stdout.write(`${t} `);
}

fs.writeFileSync(`${outDir}/frames.json`, JSON.stringify({ base, step: Number(step), dpr: Number(dpr), count: frames.length, frames }, null, 1));
console.log(`\nframes: ${frames.length} at ${step} ms steps`);
await browser.close();
