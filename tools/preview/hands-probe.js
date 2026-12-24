/* hands-probe.js — measure the hand rig in the engine, not in Blender.
 *
 * Loads hands.glb, plays each clip to its end, and reports for each: the
 * skinned hand's bounding box in the rig's own space, and where the palm and
 * the finger joints end up. That is what a placement has to be built from -
 * the bind pose in the file says nothing about where the clip puts the hand.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const out = [];
const say = (s) => { out.push(s); document.getElementById('out').textContent = out.join('\n'); };

function skinnedBox(mesh) {
  mesh.updateWorldMatrix(true, true);
  const pos = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  for (let i = 0; i < pos.count; i += 1) {
    mesh.applyBoneTransform(i, v.fromBufferAttribute(pos, i));
    v.applyMatrix4(mesh.matrixWorld);
    box.expandByPoint(v);
  }
  return box;
}

const r3 = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
const size3 = (b) => `${(b.max.x - b.min.x).toFixed(3)} x ${(b.max.y - b.min.y).toFixed(3)} x ${(b.max.z - b.min.z).toFixed(3)}`;

const loader = new GLTFLoader();
const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/duel/hands.glb`);
say(`clips: ${gltf.animations.map((a) => `${a.name} ${a.duration}s`).join(', ')}`);
say(`three r${THREE.REVISION}`);

for (const clip of gltf.animations) {
  const scene = gltf.scene;
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip);
  action.play();
  mixer.update(clip.duration);
  scene.updateMatrixWorld(true);

  const hands = [];
  scene.traverse((o) => { if (o.isSkinnedMesh) hands.push(o); });
  for (const mesh of hands) {
    const box = skinnedBox(mesh);
    say(`${clip.name} / ${mesh.name}: box min ${r3(box.min)} max ${r3(box.max)} size ${size3(box)}`);
  }
  const joints = [];
  scene.traverse((o) => { if (o.isBone) joints.push(o); });
  const want = ['palm', 'index_1', 'index_3', 'middle_1', 'middle_3', 'thumb_1', 'thumb_2', 'pinky_3'];
  const seen = new Set();
  for (const b of joints) {
    if (!want.includes(b.name) || seen.has(b.name)) continue;
    seen.add(b.name);
    const p = new THREE.Vector3();
    b.getWorldPosition(p);
    say(`  ${clip.name} joint ${b.name} at ${r3(p)}`);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
}

/* the gun, for the same frame of reference */
const gun = await loader.loadAsync(`${import.meta.env.BASE_URL}models/duel/shotgun.glb`);
const gbox = new THREE.Box3().setFromObject(gun.scene);
say(`shotgun box min ${r3(gbox.min)} max ${r3(gbox.max)} size ${size3(gbox)}`);
say('done');
