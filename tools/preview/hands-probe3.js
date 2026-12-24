/* hands-probe3.js — where each clip actually puts its hand.
 *
 * For each clip: the rig it drives, the skinned hand's box in that rig's own
 * space, and the three directions a placement needs - wrist to knuckles, thumb
 * side, palm normal. Read from the posed skeleton, not from the bind pose.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const out = [];
const say = (s) => { out.push(s); document.getElementById('out').textContent = out.join('\n'); };
const r3 = (v) => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
const size3 = (b) => `${(b.max.x - b.min.x).toFixed(3)} x ${(b.max.y - b.min.y).toFixed(3)} x ${(b.max.z - b.min.z).toFixed(3)}`;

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
const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/duel/hands.glb`);
const scene = gltf.scene;
const byName = (n) => { let hit = null; scene.traverse((o) => { if (o.name === n) hit = o; }); return hit; };

/* the two rigs, and the hand mesh under each */
for (const rigName of ['rig_R', 'rig_L']) {
  const rig = byName(rigName);
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true);
  say(`${rigName}: rig local pos ${r3(rig.position)} rot ${rig.quaternion.x.toFixed(3)},${rig.quaternion.y.toFixed(3)},${rig.quaternion.z.toFixed(3)},${rig.quaternion.w.toFixed(3)}; mesh ${mesh && mesh.name}`);
}

for (const clip of gltf.animations) {
  const rigName = clip.name.endsWith('_R') ? 'rig_R' : 'rig_L';
  const rig = byName(rigName);
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip);
  /* one pass, held at the end: at exactly the duration a looping action wraps
   * to frame zero and reports the bind pose, which is how a working clip looks
   * inert */
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.update(clip.duration);
  scene.updateMatrixWorld(true);

  const mesh = rig.getObjectByProperty('isSkinnedMesh', true);
  const box = skinnedBox(mesh);
  /* the rig's own inverse: everything below is in the rig's space, which is
   * the space the placement will be written in */
  const inv = new THREE.Matrix4().copy(rig.matrixWorld).invert();
  const at = (o) => { const p = new THREE.Vector3(); o.getWorldPosition(p); return p.applyMatrix4(inv); };

  /* three renames the second rig's bones (palm_1, index_1_1, ...), so look
   * them up by the name the clip uses, within this rig only */
  const find = (n) => { let hit = null; rig.traverse((o) => { if (!hit && o.name.replace(/_\d+$/, '') === n.replace(/_\d+$/, '') && o.isBone) hit = o; }); return hit; };
  const palm = find('palm');
  const middle3 = find('middle_3');
  const index1 = find('index_1');
  const pinky1 = find('pinky_1');
  const thumb2 = find('thumb_2');
  const P = at(palm);
  const K = at(middle3);
  const I1 = at(index1);
  const P1 = at(pinky1);
  const T2 = at(thumb2);

  const wristToKnuckles = K.clone().sub(P).normalize();
  const across = I1.clone().sub(P1).normalize();
  const palmNormal = new THREE.Vector3().crossVectors(across, wristToKnuckles).normalize();
  const thumbSide = T2.clone().sub(P).normalize();

  say(`== ${clip.name} on ${rigName}`);
  say(`  hand box min ${r3(box.min)} max ${r3(box.max)} size ${size3(box)}`);
  say(`  palm ${r3(P)}  middle_3 ${r3(K)}`);
  say(`  wrist->knuckles ${r3(wristToKnuckles)}  across ${r3(across)}  palm normal ${r3(palmNormal)}  thumb ${r3(thumbSide)}`);
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
}
say('done');
