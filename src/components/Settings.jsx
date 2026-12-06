/*
 * Settings.jsx — the Settings screen the live app has.
 *
 * Two parts, same as live: how the agent thinks (stored in this browser only,
 * never shipped with the build) and the team file, which is read locally and
 * never uploaded.
 */
import { useEffect, useRef, useState } from 'react';

const KEY = 'fe.settings.v1';

const MODELS = [
  { id: 'offline', label: 'Offline brain', note: 'built-in role-play responder, no keys, no network' },
  { id: 'openai', label: 'OpenAI-compatible endpoint', note: 'any /chat/completions API' },
  { id: 'ollama', label: 'Local Ollama', note: 'a real model on your machine, no key needed' },
];

export default function Settings({ onClose }) {
  const [model, setModel] = useState('offline');
  const [teamFile, setTeamFile] = useState('');
  const [note, setNote] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s.model) setModel(s.model);
        if (s.teamFile) setTeamFile(s.teamFile);
      }
    } catch {
      /* defaults are fine */
    }
  }, []);

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ model, teamFile }));
      setNote('Saved in this browser.');
    } catch {
      setNote('This browser will not let me save settings.');
    }
  };

  const loadFile = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const count = Array.isArray(parsed) ? parsed.length : Array.isArray(parsed.members) ? parsed.members.length : 0;
        setTeamFile(file.name);
        setNote(`Loaded ${file.name}${count ? ` (${count} people)` : ''}. It stays in this browser.`);
      } catch {
        setNote('That file is not valid JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal settings-modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>SETTINGS</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings">
            ×
          </button>
        </header>
        <div className="settings-body">
          <h3>MODEL SETTINGS</h3>
          <p className="muted small">
            Pick how the agents think. Settings are stored only in your browser's localStorage and never shipped with
            the code.
          </p>
          <div className="radio-list">
            {MODELS.map((m) => (
              <label key={m.id} className={`radio${model === m.id ? ' on' : ''}`}>
                <input type="radio" name="model" checked={model === m.id} onChange={() => setModel(m.id)} />
                <span>
                  <strong>{m.label}</strong> - {m.note}
                </span>
              </label>
            ))}
          </div>

          <h3>TEAM FILE</h3>
          <p className="muted small">
            Load your own roster from this device. The file is read in your browser and kept in localStorage only - it
            is never uploaded. Current roster: {teamFile || 'the team the server sends'}.
          </p>
          <div className="settings-row">
            <button className="ghost" onClick={() => fileRef.current && fileRef.current.click()}>
              Load team file (.json)
            </button>
            <button
              className="ghost"
              onClick={() => {
                setTeamFile('');
                if (fileRef.current) fileRef.current.value = '';
                setNote('Loaded team file removed.');
              }}
            >
              Remove loaded team file
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" onChange={loadFile} hidden />
          </div>
          {note && <p className="muted small">{note}</p>}

          <div className="settings-foot">
            <button className="primary" onClick={save}>
              Save
            </button>
            <button className="ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
