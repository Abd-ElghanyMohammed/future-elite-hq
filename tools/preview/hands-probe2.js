/* hands-probe2.js — why the clips look inert.
 *
 * The first probe reported the same pose for all four clips, which is either a
 * file with four copies of one animation or a binding that never lands. This
 * says which: track names, the palm's local transform before and after the
 * mixer runs, and whether the action is actually running.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const out = [];
const say = (s) => { out.push(s); document.getElementById('out').textContent = out.join('\n'); };
const r4 = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;

const loader = new GLTFLoader();
const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/duel/hands.glb`);
const scene = gltf.scene;

for (const clip of gltf.animations) {
  say(`== ${clip.name}`);
  say(`  tracks: ${clip.tracks.length}`);
  for (const t of clip.tracks.slice(0, 4)) say(`   ${t.name} times ${t.times.length} values ${t.values.length}`);
  say(`   ...`);
  for (const t of clip.tracks.slice(-2)) say(`   ${t.name}`);

  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip);
  action.play();
  mixer.update(0.25);

  const palms = [];
  scene.traverse((o) => { if (o.isBone && o.name === 'palm') palms.push(o); });
  say(`  palms found ${palms.length}`);
  palms.forEach((p, i) => say(`   palm[${i}] local pos ${r4(p.position)} quat ${p.quaternion.x.toFixed(3)},${p.quaternion.y.toFixed(3)},${p.quaternion.z.toFixed(3)},${p.quaternion.w.toFixed(3)}`));
  say(`  action running ${action.isRunning()} weight ${action.getEffectiveWeight()} time ${mixer.time.toFixed(3)}`);
  const bindings = mixer._bindings ? mixer._bindings.length : 'n/a';
  say(`  bindings ${bindings}`);
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
}

/* and the same thing straight from the file: are the four clips byte-identical
 * in their values? */
for (const clip of gltf.animations) {
  let sum = 0;
  for (const t of clip.tracks) for (const v of t.values) sum += v;
  say(`checksum ${clip.name} ${sum.toFixed(6)}`);
}
say('done');
