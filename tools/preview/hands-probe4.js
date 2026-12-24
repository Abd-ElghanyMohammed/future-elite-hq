/* hands-probe4.js — where the wrist cut sits, in the frame the placement uses.
 *
 * For the two clips the seat view holds (grip_stock_R, grip_fore_L): the posed
 * skinned box, the wrist plane (the end nearest the rig's own origin), the size
 * of the wrist cross-section, and the wrist->knuckle axis, all in the rig's
 * local space - the space a placement constant is written in.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const out = [];
const say = (s) => { out.push(s); document.getElementById('out').textContent = out.join('\n'); };
const r3 = (v) => `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
const f = (n) => n.toFixed(4);

const SPREAD = { index: 0.13, middle: 0.03, ring: -0.06, pinky: -0.16 };

const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/duel/hands.glb`);

function posedPoints(scene, rigName, clipName) {
  const s = cloneSkinned(gltf.scene);
  s.updateMatrixWorld(true);
  const rig = s.getObjectByName(rigName);
  const clip = gltf.animations.find((a) => a.name === clipName);
  const mixer = new THREE.AnimationMixer(s);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.update(clip.duration);
  const findBone = (n) => { let hit = null; rig.traverse((o) => { if (hit || !o.isBone) return; if (o.name === n || o.name === `${n}_1` || o.name === `${n}_2`) hit = o; }); return hit; };
  for (const [finger, spread] of Object.entries(SPREAD)) {
    const bone = findBone(`${finger}_1`);
    if (!bone) continue;
    bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), spread));
  }
  s.updateMatrixWorld(true);
  const mesh = rig.getObjectByProperty('isSkinnedMesh', true);
  /* into the rig's own space: the rig sits under a parent with its own transform */
  const toRig = new THREE.Matrix4().copy(rig.matrixWorld).invert();
  const pos = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  const pts = [];
  for (let i = 0; i < pos.count; i += 1) {
    mesh.applyBoneTransform(i, v.fromBufferAttribute(pos, i));
    v.applyMatrix4(mesh.matrixWorld);
    v.applyMatrix4(toRig);
    pts.push(v.clone());
  }
  return { pts, rig };
}

for (const [rigName, clipName] of [['rig_R', 'grip_stock_R'], ['rig_L', 'grip_fore_L']]) {
  const { pts, rig } = posedPoints(null, rigName, clipName);
  const gm = rig.matrix.clone();
  say(`${rigName} rig matrix (relative to its parent in the file):`);
  say(`  pos ${r3(new THREE.Vector3().setFromMatrixPosition(gm))}  quat ${rig.quaternion.x.toFixed(3)},${rig.quaternion.y.toFixed(3)},${rig.quaternion.z.toFixed(3)},${rig.quaternion.w.toFixed(3)}  scale ${r3(rig.scale)}`);
  const gpts = pts.map((q) => q.clone().applyMatrix4(gm));
  const gb = new THREE.Box3().setFromPoints(gpts);
  say(`  group-space box min ${r3(gb.min)} max ${r3(gb.max)} size ${f(gb.max.x-gb.min.x)} x ${f(gb.max.y-gb.min.y)} x ${f(gb.max.z-gb.min.z)}`);
  const box = new THREE.Box3().setFromPoints(pts);
  const c = box.getCenter(new THREE.Vector3());
  say(`${rigName} / ${clipName}`);
  say(`  box min ${r3(box.min)} max ${r3(box.max)} size ${f(box.max.x - box.min.x)} x ${f(box.max.y - box.min.y)} x ${f(box.max.z - box.min.z)}`);
  say(`  centre ${r3(c)}  (rig origin at 0,0,0)`);
  /* wrist = the palm end nearest the rig origin: mean of the 12% of points
     closest to the origin, and the knuckles = mean of the furthest 12%. */
  const sorted = pts.map((p) => ({ p, d: p.length() })).sort((a, b) => a.d - b.d);
  const n = Math.max(8, Math.round(pts.length * 0.12));
  const wrist = new THREE.Vector3();
  for (let i = 0; i < n; i += 1) wrist.add(sorted[i].p);
  wrist.divideScalar(n);
  const knuck = new THREE.Vector3();
  for (let i = sorted.length - n; i < sorted.length; i += 1) knuck.add(sorted[i].p);
  knuck.divideScalar(n);
  const axis = knuck.clone().sub(wrist).normalize();
  say(`  wrist(mean nearest) ${r3(wrist)}  knuckles(mean furthest) ${r3(knuck)}`);
  say(`  wrist->knuckle axis ${r3(axis)}  length ${f(wrist.distanceTo(knuck))}`);
  /* the wrist cross-section: points within 15% of the hand's length of the wrist plane */
  const len = wrist.distanceTo(knuck);
  const band = [];
  for (const p of pts) {
    const rel = p.clone().sub(wrist);
    const along = rel.dot(axis);
    if (Math.abs(along) < len * 0.15) band.push({ p, along });
  }
  const wb = new THREE.Box3();
  for (const b of band) wb.expandByPoint(b.p);
  say(`  wrist band: ${band.length} pts, box min ${r3(wb.min)} max ${r3(wb.max)} size ${f(wb.max.x - wb.min.x)} x ${f(wb.max.y - wb.min.y)} x ${f(wb.max.z - wb.min.z)}`);
  const deepest = Math.min(...pts.map((p) => p.clone().sub(wrist).dot(axis)));
  say(`  furthest back along the axis from the wrist mean: ${f(deepest)}`);
  /* the flat end: the extreme plane along -axis, its points and their spread */
  const endPts = pts.filter((p) => p.clone().sub(wrist).dot(axis) < deepest + 0.004);
  const eb = new THREE.Box3();
  for (const p of endPts) eb.expandByPoint(p);
  say(`  cut plane: ${endPts.length} pts, box min ${r3(eb.min)} max ${r3(eb.max)} size ${f(eb.max.x - eb.min.x)} x ${f(eb.max.y - eb.min.y)} x ${f(eb.max.z - eb.min.z)}`);
  /* slice profile: where the hand is thin (the wrist) and where it is wide */
  const bones = [];
  rig.traverse((o) => { if (o.isBone) bones.push(o); });
  say(`  bones (${bones.length}): ${bones.map((b) => b.name).join(' ')}`);
  const root = bones.find((b) => !b.parent || !b.parent.isBone);
  if (root) {
    const w = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld).applyMatrix4(new THREE.Matrix4().copy(rig.matrixWorld).invert());
    say(`  root bone ${root.name} at ${r3(w)} (rig space)`);
  }
  for (const axisName of ['x', 'y', 'z']) {
    const lo = gbMin(pts, axisName), hi = gbMax(pts, axisName);
    const N = 10;
    const line = [];
    for (let i = 0; i < N; i += 1) {
      const a = lo + (hi - lo) * (i / N), b = lo + (hi - lo) * ((i + 1) / N);
      const sl = pts.filter((q) => q[axisName] >= a && q[axisName] <= b);
      const others = ['x', 'y', 'z'].filter((k) => k !== axisName);
      const e1 = sl.length ? Math.max(...sl.map((q) => q[others[0]])) - Math.min(...sl.map((q) => q[others[0]])) : 0;
      const e2 = sl.length ? Math.max(...sl.map((q) => q[others[1]])) - Math.min(...sl.map((q) => q[others[1]])) : 0;
      line.push(`${a.toFixed(3)}..${b.toFixed(3)} n=${sl.length} ${others[0]}${e1.toFixed(3)} ${others[1]}${e2.toFixed(3)}`);
    }
    say(`  slices along ${axisName}:`);
    for (const l of line) say('    ' + l);
  }
  for (const [a, b] of [[0.06, 0.10], [0.10, 0.14], [0.14, 0.17]]) {
    const sl = pts.filter((q) => q.z >= a && q.z < b);
    if (!sl.length) { say(`  z ${a}..${b}: no points`); continue; }
    const xs = sl.map((q) => q.x), ys = sl.map((q) => q.y);
    say(`  z ${a}..${b}: n=${sl.length} x ${Math.min(...xs).toFixed(3)}..${Math.max(...xs).toFixed(3)} y ${Math.min(...ys).toFixed(3)}..${Math.max(...ys).toFixed(3)}`);
  }
  say('');
}
function gbMin(pts, k) { return Math.min(...pts.map((q) => q[k])); }
function gbMax(pts, k) { return Math.max(...pts.map((q) => q[k])); }
say('done');
