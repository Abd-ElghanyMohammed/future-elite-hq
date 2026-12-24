/* shot.mjs — drive the duel preview in a real Chrome and take a frame.
 *
 * The preview is looked at by a person in a browser, so it is checked the same
 * way: a real page, a real canvas, a screenshot of what is on it. Chrome runs
 * headless with SwiftShader, so there is no GPU in the loop and the pixels are
 * still the engine's own.
 *
 * usage: node tools/preview/shot.mjs <query> <out.png> [waitMs] [evalExpr]
 */
import puppeteer from 'puppeteer-core';

const [, , query = '', out = '/tmp/frame.png', waitMs = '4000', evalExpr = ''] = process.argv;
const PAGE = process.env.PAGE || 'tools/preview/duel-preview.html';
const URL = `http://127.0.0.1:5199/${PAGE}${query}`;

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
    '--use-gl=angle', '--use-angle=swiftshader', '--window-size=1280,800',
  ],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
page.on('requestfailed', (r) => logs.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));

await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
await new Promise((r) => setTimeout(r, Number(waitMs)));

if (evalExpr) {
  try {
    const value = await page.evaluate(evalExpr);
    console.log('EVAL ' + JSON.stringify(value));
  } catch (e) {
    console.log('EVAL ERROR ' + e.message);
  }
}
const clip = process.env.CLIP;
if (clip) {
  const [x, y, width, height] = clip.split(',').map(Number);
  await page.screenshot({ path: out, clip: { x, y, width, height } });
} else {
  await page.screenshot({ path: out });
}
await browser.close();
console.log(logs.slice(0, 25).join('\n'));
console.log('shot: ' + out);
