/*
 * duel-music.test.mjs — the duel room's theme, checked at the source.
 *
 * There is no browser here, so this does not prove the track is audible. It
 * proves the things that go wrong silently and are invisible until someone is
 * sitting in the room: the file is a real mp3 and it is served as a file rather
 * than baked into the bundle, it loops, every entry rewinds it, it sits on its
 * own bus under the master so the Sound button mutes it, that bus is quieter
 * than the effects, and a refused autoplay is swallowed instead of thrown.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let pass = 0;
let fail = 0;
const check = (name, cond, extra = '') => {
  if (cond) pass += 1;
  else {
    fail += 1;
    console.log(`FAIL ${name}${extra ? ` - ${extra}` : ''}`);
  }
};
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

/* ---- the file itself ---- */
const ASSET = 'public/audio/duel-theme.mp3';
const assetPath = path.join(root, ASSET);
check('the theme is in the static assets', fs.existsSync(assetPath), ASSET);
const bytes = fs.existsSync(assetPath) ? fs.readFileSync(assetPath) : Buffer.alloc(0);
check('it is a real mp3 and not a stub', bytes.length > 200_000, `${bytes.length} bytes`);
const head = bytes.subarray(0, 3).toString('latin1');
const frame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
check('it starts with an mp3 header', head === 'ID3' || frame, head);

/* ---- how it is loaded ---- */
const sound = read('src/lib/sound.js');
check('it is loaded from the audio folder by name', sound.includes("'audio/duel-theme.mp3'"));
check('the path resolves against the bundle, not a hard-coded host',
  /import\.meta\.env\.BASE_URL/.test(sound));
check('it is not inlined as a data URL', !/data:audio/i.test(sound));
check('no base64 audio in the bundle source', !/base64,[A-Za-z0-9+/]{200,}/.test(sound));

/* ---- looping, and starting from the top on every entry ---- */
check('the element loops', /el\.loop\s*=\s*true/.test(sound));
check('entering rewinds it', /export function musicEnter[\s\S]{0,400}currentTime\s*=\s*0/.test(sound));
check('leaving stops and rewinds it',
  /export function musicLeave[\s\S]{0,200}stopMusic\(\)/.test(sound)
  && /function stopMusic[\s\S]{0,200}currentTime\s*=\s*0/.test(sound));

/* ---- the level, and what it is under ---- */
const musicGain = Number((sound.match(/const MUSIC_GAIN\s*=\s*([\d.]+)/) || [])[1]);
check('the music gain is set and low', musicGain > 0 && musicGain <= 0.15, String(musicGain));
const sfxGain = Number((sound.match(/state\.sfx\.gain\.value\s*=\s*([\d.]+)/) || [])[1]);
check('the effects bus is well above the music', sfxGain / musicGain >= 6,
  `sfx ${sfxGain} vs music ${musicGain}`);
check('the music bus feeds the master, so the Sound button mutes it',
  /state\.music\.connect\(state\.master\)/.test(sound));
check('the element is routed through the music bus',
  /createMediaElementSource\(el\)[\s\S]{0,120}connect\(state\.music\)/.test(sound));
check('the element is not played before it is routed',
  /function startMusic[\s\S]{0,200}wireElement\(\)[\s\S]{0,200}el\.play\(\)/.test(sound));

/* ---- the switch ---- */
check('muting pauses the theme without rewinding it', /if \(!state\.enabled\) pauseMusic\(\)/.test(sound));
check('unmuting inside the room brings it back',
  /else if \(state\.musicWanted\) startMusic\(\)/.test(sound));

/* ---- autoplay ---- */
check('a refused play is caught, not thrown', /p\.catch\(\(\) =>/.test(sound));
check('the first gesture starts it if the member was already in the room',
  /export function unlock[\s\S]{0,400}state\.musicWanted[\s\S]{0,120}startMusic\(\)/.test(sound));

/* ---- where it plays ---- */
const room = read('src/components/office/DuelRoom.jsx');
check('the room owns the trigger', /export function DuelMusic\(/.test(room));
check('the trigger is the room footprint, not a radius',
  /DUEL_ROOM\.w \/ 2/.test(room) && /DUEL_ROOM\.d \/ 2/.test(room));
check('it starts on the way in and stops on the way out',
  /musicEnter\(\)/.test(room) && /musicLeave\(\)/.test(room));
check('unmounting stops it', /useEffect\(\(\) => \(\) => musicLeave\(\), \[\]\)/.test(room));
const scene = read('src/components/office/OfficeScene.jsx');
check('the scene mounts it', /<DuelMusic me=\{me\} posRef=\{posRef\} \/>/.test(scene));
check('the clip is filmed without it', /\{!film && <DuelMusic/.test(scene));

/* ---- the built bundle, when there is one from after this change ---- */
const built = path.join(root, 'app/static/frontend');
const builtHtml = path.join(built, 'index.html');
const builtAudio = path.join(built, 'audio/duel-theme.mp3');
const fresh = fs.existsSync(builtHtml) && fs.existsSync(assetPath)
  && fs.statSync(builtHtml).mtimeMs > fs.statSync(assetPath).mtimeMs;
if (fresh) {
  const html = fs.readFileSync(builtHtml, 'utf8');
  /* Our theme specifically, not audio in general: the login screen legitimately
   * inlines its own voice clips, and a check that refused any inline audio would
   * fail on their work rather than on ours. This looks for the first bytes of
   * our own file, base64-encoded, which is how it would appear if the bundler
   * ever swallowed it. */
  const theme = fs.readFileSync(path.resolve('public/audio/duel-theme.mp3'));
  const themeHead = theme.subarray(0, 96).toString('base64');
  check('the built bundle does not carry our theme inline', !html.includes(themeHead));
  check('and the theme is still shipped as its own file', fs.existsSync(builtAudio));
  check('the build ships the theme beside the bundle', fs.existsSync(builtAudio));
} else {
  /* vite is not installed in this sandbox, so the build cannot be run here.
   * public/ is copied verbatim by vite and is never passed through the bundler,
   * which is what keeps the track out of the inlined document. */
  console.log('note: no build newer than the theme, so the copied asset is unverified here');
}

if (fail) {
  console.log(`duel-music: ${pass} passed, ${fail} failed`);
  process.exit(1);
}
console.log(`duel-music: ${pass} checks passed`);
