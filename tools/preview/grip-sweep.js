/* grip-sweep.js — candidate rotations, measured, so the choice is arithmetic.
 *
 * For each hand it places the rig at the grip position with a range of
 * rotations and prints where the palm and the fingertips land relative to the
 * section the hand is meant to close on. A hand that reads wrong in a frame is
 * a hand whose fingertips are in the wrong place; this says which rotations put
 * them where they belong.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HELD_SHOTGUN } from '../../src/components/office/DuelSeat.jsx';
import { loadHands, handsInstance } from '../../src/office/duelHands.js';

const out = [];
const say = (s) => { out.push(s); document.getElementById('out').textContent = out.join('\n'); };
const r3 = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;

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

await loadHands();
const hands = handsInstance();
const g = new THREE.Group();
g.position.set(...HELD_SHOTGUN);
g.updateMatrixWorld(true);

/* the sections, in the seat view's own space */
const wrist = { c: new THREE.Vector3(0.090, 0.029, 0.701), box: new THREE.Box3(new THREE.Vector3(0.072, 0.008, 0.682), new THREE.Vector3(0.108, 0.051, 0.721)) };
const fore = { c: new THREE.Vector3(0.090, 0.031, 0.972), box: new THREE.Box3(new THREE.Vector3(0.066, -0.001, 0.914), new THREE.Vector3(0.114, 0.062, 1.030)) };

function measure(rig, position, rotation) {
  const holder = new THREE.Group();
  holder.position.set(...position);
  holder.rotation.set(...rotation);
  holder.add(rig);
  holder.updateMatrixWorld(true);
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true);
  const box = skinnedBox(mesh);
  /* three renames duplicates by appending _1, _2 - and a bone that is already
   * called middle_3 must not be confused with a stripped suffix */
  const find = (n) => { let hit = null; rig.traverse((o) => { if (hit || !o.isBone) return; if (o.name === n || o.name === `${n}_1` || o.name === `${n}_2`) hit = o; }); return hit; };
  const pos = (b) => { const p = new THREE.Vector3(); b.getWorldPosition(p); return p; };
  const res = { box, palm: pos(find('palm')), tip: pos(find('middle_3')), thumb: pos(find('thumb_2')) };
  holder.remove(rig);
  return res;
}

say('== right hand on the stock wrist (section centre 0.090,0.029,0.701; right face x 0.108)');
for (const rot of [
  [-Math.PI / 2, 0, Math.PI / 2],
  [Math.PI / 2, 0, Math.PI / 2],
  [Math.PI / 2, 0, Math.PI / 2 - 0.6],
  [Math.PI / 2, 0, Math.PI / 2 + 0.6],
  [Math.PI / 2, 0.4, Math.PI / 2],
  [-Math.PI / 2, 0, Math.PI / 2 - 0.6],
]) {
  const m = measure(hands.right, [0.165, -0.091, 0.701], rot);
  say(`rot ${rot.map((v) => v.toFixed(2)).join(',')}: palm ${r3(m.palm)} tip ${r3(m.tip)} box ${r3(m.box.min)}..${r3(m.box.max)}`);
}

say('== left hand on the fore-end (section centre 0.090,0.031,0.972; left face x 0.066)');
for (const rot of [
  [0, -Math.PI / 2, 0],
  [0, -Math.PI / 2, 0.6],
  [0, -Math.PI / 2, -0.6],
  [0, -Math.PI / 2, 1.0],
  [0.5, -Math.PI / 2, 0.6],
]) {
  const m = measure(hands.left, [0.198, -0.07, 0.972], rot);
  say(`rot ${rot.map((v) => v.toFixed(2)).join(',')}: palm ${r3(m.palm)} tip ${r3(m.tip)} box ${r3(m.box.min)}..${r3(m.box.max)}`);
}
say('done');
