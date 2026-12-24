/* grip-probe.jsx — the grip, close up, from three angles.
 *
 * Placement is tuned here and then judged in the seat view: this page draws the
 * same gun and the same two hands at the same constants the seat view uses
 * (imported from DuelSeat.jsx, so there is one set of numbers, not two), from
 * cameras close enough to see whether a hand closes on the weapon or hangs
 * under it.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HELD_SHOTGUN, GRIP_R, GRIP_L } from '../../src/components/office/DuelSeat.jsx';
import { loadHands, handsInstance } from '../../src/office/duelHands.js';
import { loadModel } from '../../src/office/duelModels.js';
import '../../src/styles.css';

const VIEWS = [
  { name: 'right side', from: [0.75, 0.12, 0.72], at: [0.09, 0.0, 0.72] },
  { name: 'left side', from: [-0.6, 0.12, 0.85], at: [0.09, 0.0, 0.85] },
  { name: 'under', from: [0.2, -0.45, 0.9], at: [0.09, 0.0, 0.85] },
  { name: 'behind', from: [0.09, 0.35, 0.15], at: [0.09, 0.0, 0.85] },
];

function Gun() {
  const [obj, setObj] = React.useState(null);
  React.useEffect(() => {
    loadModel('shotgun').then((scene) => {
      if (!scene) return;
      const copy = scene.clone(true);
      copy.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      setObj(copy);
    });
  }, []);
  if (!obj) return null;
  return <primitive object={obj} position={HELD_SHOTGUN} />;
}

function Hands() {
  const [hands, setHands] = React.useState(() => handsInstance());
  React.useEffect(() => {
    if (hands) return;
    loadHands().then(() => setHands(handsInstance()));
  }, [hands]);
  if (!hands) return <mesh><boxGeometry args={[0.05, 0.05, 0.05]} /><meshBasicMaterial color="red" /></mesh>;
  return (
    <>
      <group position={GRIP_R.position} rotation={GRIP_R.rotation}><primitive object={hands.right} /></group>
      <group position={GRIP_L.position} rotation={GRIP_L.rotation}><primitive object={hands.left} /></group>
    </>
  );
}

function View({ view }) {
  return (
    <div style={{ width: 400, height: 320, border: '1px solid #333' }}>
      <div style={{ position: 'absolute', zIndex: 2, color: '#9f9', font: '12px monospace', padding: 4 }}>{view.name}</div>
      <Canvas shadows camera={{ position: view.from, fov: 45, near: 0.01, far: 20 }}>
        <Camera at={view.at} from={view.from} />
        <color attach="background" args={['#20242a']} />
        <ambientLight intensity={1.1} />
        <directionalLight position={[1, 2, 1]} intensity={2.2} />
        <directionalLight position={[-1, 0.5, -1]} intensity={0.8} />
        <gridHelper args={[2, 20, '#333', '#2a2e34']} />
        <Gun />
        <Hands />
      </Canvas>
    </div>
  );
}

function Camera({ from, at }) {
  const { camera } = useThree();
  React.useEffect(() => {
    camera.position.set(...from);
    camera.lookAt(new THREE.Vector3(...at));
    camera.updateProjectionMatrix();
  }, [camera, from, at]);
  return null;
}

function Page() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '400px 400px', background: '#111' }}>
      {VIEWS.map((v) => <View key={v.name} view={v} />)}
    </div>
  );
}

setTimeout(() => {
  createRoot(document.getElementById('root')).render(<Page />);
}, 800);
