/* grip-measure.js — the numbers behind the grip, so placement is arithmetic.
 *
 * Loads the gun and the hands, puts them where DuelSeat.jsx puts them, and
 * prints the boxes and the joint positions in the same space. A frame says a
 * hand looks wrong; this says how far it is from the section it should close
 * on, which is what a correction has to be written from.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HELD_SHOTGUN, GRIP_R, GRIP_L } from '../../src/components/office/DuelSeat.jsx';
import { loadHands, handsInstance } from '../../src/office/duelHands.js';

const out = [];
const say = (s) => { out.push(s); document.getElementById('out').textContent = out.join('\n'); };
const r3 = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
const size3 = (b) => `${(b.max.x - b.min.x).toFixed(3)} x ${(b.max.y - b.min.y).toFixed(3)} x ${(b.max.z - b.min.z).toFixed(3)}`;
const boxOf = (b) => `min ${r3(b.min)} max ${r3(b.max)} size ${size3(b)}`;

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

const loader = new GLTFLoader();
const gun = await loader.loadAsync(`${import.meta.env.BASE_URL}models/duel/shotgun.glb`);
gun.scene.position.set(...HELD_SHOTGUN);
gun.scene.updateMatrixWorld(true);
const gbox = new THREE.Box3().setFromObject(gun.scene);
say(`gun ${boxOf(gbox)}`);

/* the two sections the hands have to close on, in the same space */
const wrist = new THREE.Box3(new THREE.Vector3(0.09 - 0.018, 0.0299 - 0.022, HELD_SHOTGUN[2] - 0.116),
  new THREE.Vector3(0.09 + 0.018, 0.0729 - 0.022, HELD_SHOTGUN[2] - 0.077));
const fore = new THREE.Box3(new THREE.Vector3(0.09 - 0.0243, 0.0215 - 0.022, HELD_SHOTGUN[2] + 0.116),
  new THREE.Vector3(0.09 + 0.0243, 0.0836 - 0.022, HELD_SHOTGUN[2] + 0.232));
say(`stock wrist section ${boxOf(wrist)} centre ${r3(wrist.getCenter(new THREE.Vector3()))}`);
say(`fore-end section ${boxOf(fore)} centre ${r3(fore.getCenter(new THREE.Vector3()))}`);

await loadHands();
const hands = handsInstance();
say(`hands ${hands ? 'loaded' : 'MISSING'}`);

for (const [name, rig, grip, section] of [['right', hands.right, GRIP_R, wrist], ['left', hands.left, GRIP_L, fore]]) {
  const group = new THREE.Group();
  group.position.set(...grip.position);
  group.rotation.set(...grip.rotation);
  group.add(rig);
  group.updateMatrixWorld(true);

  const mesh = rig.getObjectByProperty('isSkinnedMesh', true);
  const box = skinnedBox(mesh);
  say(`== ${name} hand placed at ${r3(new THREE.Vector3(...grip.position))} rot ${grip.rotation.map((v) => v.toFixed(3)).join(',')}`);
  say(`   box ${boxOf(box)}`);
  const centre = box.getCenter(new THREE.Vector3());
  say(`   centre ${r3(centre)}  distance to section centre ${centre.distanceTo(section.getCenter(new THREE.Vector3())).toFixed(3)}`);
  /* three renames duplicates by appending _1, _2 - and a bone that is already
   * called middle_3 must not be confused with a stripped suffix */
  const find = (n) => { let hit = null; rig.traverse((o) => { if (hit || !o.isBone) return; if (o.name === n || o.name === `${n}_1` || o.name === `${n}_2`) hit = o; }); return hit; };
  for (const boneName of ['palm', 'middle_3', 'index_3', 'thumb_2']) {
    const b = find(boneName);
    if (!b) { say(`   ${boneName} missing`); continue; }
    const p = new THREE.Vector3();
    b.getWorldPosition(p);
    say(`   ${boneName} ${r3(p)}  dx to section centre ${(p.x - section.getCenter(new THREE.Vector3()).x).toFixed(3)} dy ${(p.y - section.getCenter(new THREE.Vector3()).y).toFixed(3)} dz ${(p.z - section.getCenter(new THREE.Vector3()).z).toFixed(3)}`);
  }
  /* how much of the hand is inside the section it is meant to hold */
  const overlap = box.clone().intersect(section);
  say(`   overlap with its section ${overlap.isEmpty() ? 'none' : size3(overlap)}`);
}
say('done');
