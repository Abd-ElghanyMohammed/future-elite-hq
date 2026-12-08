/*
 * DressingRoom.jsx — the first-login "choose your look" step.
 *
 * The backdrop is the real office: the same World the map is built from, with
 * the new member standing in the lounge and the controls beside them. The
 * in-map editor (click your character) uses the same controls over the live
 * office instead.
 */
import { useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import Figure from './Figure.jsx';
import LookPanel from './LookPanel.jsx';
import World, { WorldLabels } from '../office/World.jsx';
import { lookOf, toAvatar } from '../office/look.js';

const STAGE = { x: 24, z: 3.6 };

function Aim({ at }) {
  const { camera } = useThree();
  useEffect(() => {
    camera.lookAt(at[0], at[1], at[2]);
    camera.updateProjectionMatrix();
  }, [camera, at]);
  return null;
}

function Standing({ look }) {
  const ref = useRef();
  useEffect(() => {
    let raf;
    const start = performance.now();
    const tick = (now) => {
      if (ref.current) ref.current.rotation.y = Math.sin((now - start) / 1600) * 0.5;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <group ref={ref}>
      <Figure look={look} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <circleGeometry args={[0.8, 26]} />
        <meshLambertMaterial color="#3d3a33" transparent opacity={0.16} />
      </mesh>
    </group>
  );
}

export default function DressingRoom({ member, onSave, busy = false, error = '', saveLabel = 'Save my look', onSkip }) {
  const [look, setLook] = useState(() => lookOf(member));
  const at = [STAGE.x, 1.05, STAGE.z];

  return (
    <div className="dressing-room">
      <div className="dr-preview">
        <Canvas camera={{ position: [STAGE.x + 3.1, 2.5, STAGE.z + 4.5], fov: 32 }} dpr={[1, 2]}>
          <color attach="background" args={['#9fc07e']} />
          <Aim at={at} />
          <ambientLight intensity={0.9} />
          <directionalLight position={[STAGE.x - 6, 16, STAGE.z + 10]} intensity={1.15} />
          <directionalLight position={[STAGE.x + 8, 10, STAGE.z - 6]} intensity={0.35} />
          <WorldLabels.Provider value={false}>
            <World />
          </WorldLabels.Provider>
          <group position={[STAGE.x, 0, STAGE.z]}>
            <Standing look={look} />
          </group>
        </Canvas>
      </div>
      <LookPanel
        look={look}
        onChange={setLook}
        onSave={(l) => onSave(toAvatar(l))}
        onCancel={onSkip}
        busy={busy}
        error={error}
        saveLabel={saveLabel}
      />
    </div>
  );
}
