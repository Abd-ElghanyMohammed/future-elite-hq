/*
 * LookPanel.jsx — the controls of the character builder.
 *
 * Mood presets, then character, face, hair, clothes and extras, with "Surprise
 * me" for a whole look in one click. It holds no canvas of its own: the office
 * behind it is the preview, whether that is the live map or the first-login
 * stage.
 */
import {
  HAIR_STYLES,
  HAIR_COLORS,
  SKIN,
  SHIRTS,
  BOTTOMS,
  SHOES,
  BUILDS,
  HEIGHTS,
  VOLUMES,
  TOP_STYLES,
  BOTTOM_STYLES,
  SHOE_STYLES,
  GLASSES,
  FACIAL,
  EXTRAS,
  MOODS,
  randomLook,
  applyMood,
} from '../office/look.js';

function Chips({ label, options, value, onPick }) {
  return (
    <div className="dr-row">
      <span className="dr-label">{label}</span>
      <div className="dr-chips">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`chip${value === o.id ? ' on' : ''}`}
            aria-pressed={value === o.id}
            onClick={() => onPick(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Swatches({ label, colors, value, onPick }) {
  return (
    <div className="dr-row">
      <span className="dr-label">{label}</span>
      <div className="dr-swatches">
        {colors.map((c, i) => (
          <button
            key={c + i}
            type="button"
            className={`dr-swatch${value === i ? ' on' : ''}`}
            style={{ background: c }}
            aria-label={`${label} ${i + 1}`}
            aria-pressed={value === i}
            onClick={() => onPick(i)}
          />
        ))}
      </div>
    </div>
  );
}

export default function LookPanel({ look, onChange, onSave, onCancel, busy = false, error = '', saveLabel = 'Save my look', note = '', actions = true }) {
  const styles = HAIR_STYLES[look.gender];
  const set = (patch) => onChange({ ...look, ...patch });
  const setPart = (part, patch) => onChange({ ...look, [part]: { ...look[part], ...patch } });
  const setGender = (g) => {
    if (g === look.gender) return;
    onChange({
      ...look,
      gender: g,
      hair: HAIR_STYLES[g].some((s) => s.id === look.hair) ? look.hair : HAIR_STYLES[g][0].id,
      facial: g === 'girl' ? 'none' : look.facial,
    });
  };

  return (
    <div className="look-panel-body">
      <div className="dr-row">
        <span className="dr-label">Mood</span>
        <div className="dr-chips">
          {MOODS.map((m) => (
            <button key={m.id} type="button" className="chip" onClick={() => onChange(applyMood(look, m.id))}>
              {m.label}
            </button>
          ))}
          <button type="button" className="chip" onClick={() => onChange(randomLook(look.gender))}>
            Surprise me
          </button>
        </div>
      </div>

      <div className="dr-group">
        <span className="dr-head">Character</span>
        <div className="dr-row">
          <span className="dr-label">Girl or boy</span>
          <div className="dr-chips">
            <button type="button" className={`chip${look.gender === 'girl' ? ' on' : ''}`} aria-pressed={look.gender === 'girl'} onClick={() => setGender('girl')}>
              Girl
            </button>
            <button type="button" className={`chip${look.gender === 'boy' ? ' on' : ''}`} aria-pressed={look.gender === 'boy'} onClick={() => setGender('boy')}>
              Boy
            </button>
          </div>
        </div>
        <Chips label="Build" options={BUILDS} value={look.build} onPick={(v) => set({ build: v })} />
        <Chips label="Height" options={HEIGHTS} value={look.height} onPick={(v) => set({ height: v })} />
      </div>

      <div className="dr-group">
        <span className="dr-head">Face</span>
        <Swatches label="Skin" colors={SKIN} value={look.skin} onPick={(i) => set({ skin: i })} />
        {look.gender === 'boy' && <Chips label="Facial hair" options={FACIAL} value={look.facial} onPick={(v) => set({ facial: v })} />}
        <Chips label="Glasses" options={GLASSES} value={look.glasses} onPick={(v) => set({ glasses: v })} />
      </div>

      <div className="dr-group">
        <span className="dr-head">Hair</span>
        <Chips label="Style" options={styles} value={look.hair} onPick={(v) => set({ hair: v })} />
        <Chips label="Thick or thin" options={VOLUMES} value={look.volume} onPick={(v) => set({ volume: v })} />
        <Swatches label="Colour" colors={HAIR_COLORS} value={look.hairColor} onPick={(i) => set({ hairColor: i })} />
      </div>

      <div className="dr-group">
        <span className="dr-head">Wardrobe</span>
        <Chips label="Top" options={TOP_STYLES} value={look.top.style} onPick={(v) => setPart('top', { style: v })} />
        <Swatches label="Top colour" colors={SHIRTS} value={look.top.color} onPick={(i) => setPart('top', { color: i })} />
        <Chips label="Bottom" options={BOTTOM_STYLES} value={look.bottom.style} onPick={(v) => setPart('bottom', { style: v })} />
        <Swatches label="Bottom colour" colors={BOTTOMS} value={look.bottom.color} onPick={(i) => setPart('bottom', { color: i })} />
      </div>

      <div className="dr-group">
        <span className="dr-head">Shoes and extras</span>
        <Chips label="Shoes" options={SHOE_STYLES} value={look.shoes.style} onPick={(v) => setPart('shoes', { style: v })} />
        <Swatches label="Shoe colour" colors={SHOES} value={look.shoes.color} onPick={(i) => setPart('shoes', { color: i })} />
        <Chips label="On your head" options={EXTRAS} value={look.extra} onPick={(v) => set({ extra: v })} />
      </div>

      {error && <div className="error-bar">{error}</div>}
      {note && <div className="muted small">{note}</div>}
      {actions && (
        <div className="dr-actions">
          {onCancel && (
            <button type="button" className="ghost" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
          )}
          <button type="button" className="primary" disabled={busy} onClick={() => onSave(look)}>
            {busy ? 'Saving...' : saveLabel}
          </button>
        </div>
      )}
    </div>
  );
}
