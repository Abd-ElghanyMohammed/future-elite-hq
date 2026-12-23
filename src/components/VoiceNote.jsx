/*
 * VoiceNote.jsx — a voice note in the submission panel.
 *
 * He asked for a member to be able to submit from the desk computer as a voice
 * note, a file or an image. This is the voice half: record with the browser's
 * own recorder, stop, hear it back before it is sent, then hand the blob to the
 * caller to attach. Nothing is uploaded here - the panel sends it with the note
 * as one multipart submission.
 *
 * A browser without a recorder, or a member who refuses the microphone, gets a
 * plain sentence instead of a dead button.
 */
import { useEffect, useRef, useState } from 'react';

const PREFERRED = ['audio/webm', 'audio/ogg', 'audio/mp4'];

function pickMime() {
  if (typeof window === 'undefined' || !window.MediaRecorder || !window.MediaRecorder.isTypeSupported) return '';
  for (const type of PREFERRED) {
    if (window.MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function extensionFor(type) {
  if (!type) return 'webm';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('mp4')) return 'm4a';
  return 'webm';
}

export default function VoiceNote({ onRecorded, onCleared }) {
  const [phase, setPhase] = useState('idle'); // idle | recording | ready | refused
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const recorder = useRef(null);
  const chunks = useRef([]);
  const stream = useRef(null);
  const urlRef = useRef('');

  useEffect(() => () => {
    // leaving the panel must not leave the microphone open or the blob around
    try {
      if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
    } catch { /* already gone */ }
    if (stream.current) stream.current.getTracks().forEach((t) => t.stop());
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  const start = async () => {
    setError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !window.MediaRecorder) {
      setError('This browser cannot record audio');
      setPhase('refused');
      return;
    }
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = mic;
      const mime = pickMime();
      const rec = mime ? new MediaRecorder(mic, { mimeType: mime }) : new MediaRecorder(mic);
      chunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = () => {
        if (stream.current) stream.current.getTracks().forEach((t) => t.stop());
        const type = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunks.current, { type });
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const next = URL.createObjectURL(blob);
        urlRef.current = next;
        setUrl(next);
        setPhase('ready');
        if (onRecorded) {
          onRecorded(new File([blob], `voice-note.${extensionFor(type)}`, { type }));
        }
      };
      recorder.current = rec;
      rec.start();
      setPhase('recording');
    } catch {
      setError('The microphone was refused. You can attach a file instead.');
      setPhase('refused');
    }
  };

  const stop = () => {
    try {
      if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
    } catch {
      setPhase('idle');
    }
  };

  const again = () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = '';
    setUrl('');
    setPhase('idle');
    if (onCleared) onCleared();
  };

  return (
    <div className="voice-note">
      {phase === 'recording' ? (
        <button type="button" className="ghost task-act" onClick={stop}>Stop recording</button>
      ) : (
        <button type="button" className="ghost task-act" onClick={start}>
          {phase === 'ready' ? 'Record again' : 'Record a voice note'}
        </button>
      )}
      {phase === 'ready' && url ? (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio className="voice-note-play" controls src={url} />
      ) : null}
      {phase === 'recording' ? <span className="muted small">Recording…</span> : null}
      {error ? <span className="muted small voice-note-error">{error}</span> : null}
    </div>
  );
}
