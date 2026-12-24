/*
 * DuelGreeter.jsx — the briefing: the man at the door, and the words in Arabic.
 *
 * His own view of the room, for the same reason the seat has one: the office
 * camera cannot show this room at all, so anything that happens in here is
 * framed by its own camera. This one stands in front of him at a standing eye
 * height, close enough that the hood and the lantern fill the frame.
 *
 * The card is a flow, not a monologue. He greets the player by name and warns
 * them off; the card then asks whether they want the rest, and only if they say
 * yes does he take them through the rules. Every line is spoken as it appears
 * and printed beside him, and the two that speak to the player take the wording
 * their record asks for.
 */
import { useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import DuelRoom from './DuelRoom.jsx';
import { GREETER } from '../../office/greeterPlan.js';
import {
  BRIEFING, BRIEFING_COUNT, SPOKEN_COUNT, greetingFor, isChoice, lineAt, textOf,
} from '../../office/duelBriefing.js';
import { speakLine, stopVoice } from '../../lib/greeterVoice.js';

/* Point the canvas's own camera at his hood. */
function GreeterAim() {
  const { camera } = useThree();
  useEffect(() => {
    camera.position.set(GREETER.camera.x, GREETER.camera.y, GREETER.camera.z);
    camera.lookAt(new THREE.Vector3(GREETER.lookAt.x, GREETER.lookAt.y, GREETER.lookAt.z));
    camera.updateProjectionMatrix();
  }, [camera]);
  return null;
}

export function DuelGreeterView({ onClose = null, onChoice = null, gender = null, name = '' }) {
  const [index, setIndex] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const line = lineAt(index);
  const fork = isChoice(line);
  /* where this step sits among the spoken ones, so the counter never counts the
   * question as a line he said */
  const step = BRIEFING.slice(0, index + 1).filter((l) => l.kind !== 'choice').length;

  /* one line, one voice: the clip for this player's wording if there is one,
   * the device reading the same words if there is not */
  useEffect(() => {
    if (fork || stopped || !line) {
      setSpeaking(false);
      return undefined;
    }
    setSpeaking(true);
    speakLine(line, gender, name, { onEnd: () => setSpeaking(false) });
    return () => {
      stopVoice();
      setSpeaking(false);
    };
  }, [index, stopped, line, gender, name, fork]);

  useEffect(() => () => stopVoice(), []);

  const next = () => {
    if (index >= BRIEFING_COUNT - 1) {
      if (onClose) onClose();
      return;
    }
    setStopped(false);
    setIndex(index + 1);
  };
  const stop = () => {
    stopVoice();
    setSpeaking(false);
    setStopped(true);
  };
  const replay = () => {
    stopVoice();
    setStopped(false);
    setIndex(0);
  };
  /* the fork: continue takes them into the rules, leaving closes the briefing
   * and puts them back where they were standing */
  const carryOn = () => {
    setStopped(false);
    setIndex(Math.min(index + 1, BRIEFING_COUNT - 1));
  };
  /* امشي at the fork is not a private decision: the pair is broken, so the
   * table is told before the card closes */
  const leave = () => {
    stopVoice();
    if (onChoice) onChoice('leave');
    if (onClose) onClose();
  };

  return (
    <div className="duel-seat-view greeter-brief" role="dialog" aria-label="شرح اللعبة">
      <Canvas
        dpr={[1, 2]}
        shadows
        camera={{ position: [GREETER.camera.x, GREETER.camera.y, GREETER.camera.z], fov: 45, near: 0.05, far: 200 }}
        gl={{ antialias: true }}
      >
        <GreeterAim />
        <color attach="background" args={['#0b0d10']} />
        <ambientLight intensity={0.34} />
        {/* a cold key from the door side, so the hood and the coat are a shape
            rather than a hole in a dark wall */}
        <pointLight position={[GREETER.x + 1.1, 2.5, GREETER.z + 1.7]} intensity={2.4} distance={6} decay={2} color="#b9c6dc" />
        <DuelRoom />
      </Canvas>

      <div className="greeter-card" dir="rtl" lang="ar">
        <div className="greeter-card-head">
          <span className="greeter-count">
            البوّاب · <span dir="ltr">{step} / {SPOKEN_COUNT}</span>
          </span>
          <span className={`greeter-voice${speaking ? ' on' : ''}`} aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {onClose && (
            <button type="button" className="greeter-x" onClick={onClose} aria-label="اقفل الشرح">
              ✕
            </button>
          )}
        </div>

        {fork ? (
          <>
            <p className="greeter-line greeter-ask">هتكمل ولا تمشي؟</p>
            <div className="greeter-row">
              <button type="button" className="board-btn" onClick={carryOn}>
                كمّل
              </button>
              <button type="button" className="board-btn ghost" onClick={leave}>
                امشي
              </button>
            </div>
          </>
        ) : (
          <>
            {/* the name is said on its own, because no recording can know it */}
            {line && line.greet && greetingFor(name) && (
              <p className="greeter-hello" dir="rtl">{greetingFor(name)}</p>
            )}
            <p className="greeter-line">{line ? textOf(line, gender, name) : ''}</p>
            <div className="greeter-row">
              <button type="button" className="board-btn" onClick={next}>
                {index >= BRIEFING_COUNT - 1 ? 'خلصنا' : 'التالي'}
              </button>
              <button type="button" className="board-btn ghost" onClick={stop} disabled={stopped}>
                قف
              </button>
              <button type="button" className="board-btn ghost" onClick={replay}>
                من الأول
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default DuelGreeterView;
