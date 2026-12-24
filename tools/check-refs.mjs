/*
 * check-refs.mjs — every name a file uses must be a name that file binds.
 *
 * Four times tonight a cut shipped a name that the file used and never
 * imported: WORLD, play, BOARD_STAND, and then meetingSeats with
 * meetingRoomCentre when an import list was narrowed. The build passed every
 * time, because a bundler resolves a free variable to a global and only fails
 * when the code runs. The app then died on the first click, or on Join.
 *
 * So this parses every source file and asks the scope analysis one question:
 * for each identifier used in an expression, is it bound here - by an import,
 * a declaration, a parameter, a catch, a class? If it is not, and it is not a
 * language or browser global, the file is broken and this says so before
 * anything is built or committed.
 *
 *   node tools/check-refs.mjs            # every file under src/
 *   node tools/check-refs.mjs FILE...    # just these files
 *
 * Exit code 1 when anything is unresolved, so it can gate a commit.
 */
import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import traverseModule from '@babel/traverse';

const traverse = traverseModule.default || traverseModule;

const GLOBALS = new Set(`
window document console navigator location history screen frames self top parent
localStorage sessionStorage indexedDB caches cookieStore
Math JSON Object Array String Number Boolean Date RegExp Error TypeError RangeError SyntaxError
Promise Map Set WeakMap WeakSet Symbol Proxy Reflect BigInt Intl
undefined null true false NaN Infinity globalThis arguments
isNaN isFinite parseInt parseFloat encodeURIComponent decodeURIComponent encodeURI decodeURI
setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame
requestIdleCallback cancelIdleCallback queueMicrotask structuredClone
fetch FormData Blob File FileReader Headers Request Response URL URLSearchParams
Image Audio MediaRecorder AudioContext webkitAudioContext RTCPeerConnection RTCSessionDescription
WebSocket EventSource Notification AbortController AbortSignal TextEncoder TextDecoder
Uint8Array Int8Array Uint16Array Int16Array Uint32Array Int32Array Float32Array Float64Array
ArrayBuffer SharedArrayBuffer DataView crypto atob btoa
performance matchMedia getComputedStyle alert confirm prompt
ResizeObserver IntersectionObserver MutationObserver PerformanceObserver
Event CustomEvent KeyboardEvent MouseEvent PointerEvent WheelEvent DragEvent TouchEvent
HTMLElement Element Node NodeList DOMRect DOMParser XMLSerializer
process Buffer require module exports __dirname __filename
`.trim().split(/\s+/));

function filesIn(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) filesIn(p, out);
    else if (/\.(js|jsx)$/.test(entry.name)) out.push(p);
  }
  return out;
}

function check(file) {
  const src = fs.readFileSync(file, 'utf8');
  const ast = parse(src, {
    sourceType: 'module',
    errorRecovery: true,
    plugins: ['jsx', 'classProperties', 'classPrivateProperties', 'optionalChaining', 'nullishCoalescingOperator', 'dynamicImport', 'importMeta', 'topLevelAwait', 'exportDefaultFrom'],
  });
  const unresolved = [];
  const report = (node) => {
    if (node.loc) unresolved.push({ name: node.name, line: node.loc.start.line });
  };
  traverse(ast, {
    Identifier(p) {
      if (!p.isReferencedIdentifier()) return;
      const name = p.node.name;
      if (GLOBALS.has(name)) return;
      if (p.scope.hasBinding(name, true)) return;
      report(p.node);
    },
    JSXIdentifier(p) {
      const name = p.node.name;
      // <World.Provider> - the property is not a name of its own
      if (p.parentPath.isJSXMemberExpression() && p.parentPath.node.property === p.node) return;
      if (!/^[A-Z]/.test(name)) return; // <div> is an intrinsic, not a name
      if (GLOBALS.has(name)) return;
      if (p.scope.hasBinding(name, true)) return;
      report(p.node);
    },
  });
  return unresolved;
}

const args = process.argv.slice(2);
const files = args.length ? args : filesIn('src');
let bad = 0;
for (const file of files) {
  let problems;
  try {
    problems = check(file);
  } catch (err) {
    console.log(`${file}: could not parse - ${err.message}`);
    bad += 1;
    continue;
  }
  if (problems.length) {
    bad += 1;
    for (const p of problems) console.log(`${file}:${p.line}: ${p.name} is used but never bound here`);
  }
}
console.log(bad === 0 ? `check-refs: ${files.length} files, every name bound` : `check-refs: ${bad} file(s) with unbound names`);
process.exit(bad === 0 ? 0 : 1);
