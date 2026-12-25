import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import {
  cloneDefaultSettings,
  formatKeyCode,
  PRESET_BINDINGS,
} from '../game/settings';
import type {
  ControlBindings,
  ControlPreset,
  GameSettings,
  OppositeKeyMode,
} from '../game/types';
import { PanelBolts } from './TorxScrew';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

const BINDING_LABELS: Array<{ key: keyof ControlBindings; label: string }> = [
  { key: 'up', label: 'Move Up / Screen ↑' },
  { key: 'down', label: 'Move Down / Screen ↓' },
  { key: 'left', label: 'Move Left / Screen ←' },
  { key: 'right', label: 'Move Right / Screen →' },
  { key: 'rotateCW', label: 'Rotate Clockwise (CW)' },
  { key: 'rotateCCW', label: 'Rotate Counter-CW (CCW)' },
  { key: 'rotate180', label: 'Rotate 180° Flip' },
  { key: 'hardDrop', label: 'Hard Drop' },
  { key: 'hold', label: 'Hold Piece' },
  { key: 'pause', label: 'Pause / Resume' },
  { key: 'restart', label: 'Restart (Shift+Key in game)' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const [capturingKey, setCapturingKey] = useState<keyof ControlBindings | null>(null);
  const [swapNote, setSwapNote] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  // Move focus into dialog on open & restore trigger focus on close
  useEffect(() => {
    prevFocusRef.current = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const firstFocusable = dialog?.querySelector<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    firstFocusable?.focus();
    return () => {
      prevFocusRef.current?.focus();
    };
  }, []);

  // Keyboard handling: capture keybind, Escape to close, Tab focus trap
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (capturingKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          setCapturingKey(null);
          return;
        }
        if (e.code === 'MetaLeft' || e.code === 'MetaRight' || e.metaKey) {
          setSwapNote('Command / Meta keys are reserved for OS shortcuts — pick another key.');
          return;
        }
        const nextBindings: ControlBindings = { ...settings.bindings };
        const oldCode = nextBindings[capturingKey];
        const existingConflict = (Object.keys(nextBindings) as Array<keyof ControlBindings>).find(
          (k) => k !== capturingKey && nextBindings[k] === e.code,
        );

        nextBindings[capturingKey] = e.code;
        if (existingConflict) {
          nextBindings[existingConflict] = oldCode;
          const conflictLabel =
            BINDING_LABELS.find((b) => b.key === existingConflict)?.label ?? existingConflict;
          setSwapNote(
            `Swapped ${formatKeyCode(e.code)} with "${conflictLabel}" (now ${formatKeyCode(oldCode)}).`,
          );
        } else {
          setSwapNote(null);
        }

        onChange({ ...settings, bindings: nextBindings });
        setCapturingKey(null);
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.code === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKey, { capture: true });
    return () => window.removeEventListener('keydown', handleKey, { capture: true });
  }, [capturingKey, onChange, onClose, settings]);

  const applyPreset = (preset: ControlPreset) => {
    setSwapNote(null);
    onChange({
      ...settings,
      preset,
      bindings: { ...PRESET_BINDINGS[preset] },
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <PanelBolts />
        <div className="modal-header">
          <div>
            <h2 id="settings-modal-title">Controls &amp; Tuning</h2>
            <p className="modal-sub">
              WASD+ spatial controls adapt automatically when gravity shifts.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <section className="settings-section">
            <h3>Control Preset</h3>
            <div className="preset-row">
              {(
                [
                  ['wasd_spatial', 'WASD+ Spatial', 'Keys follow screen direction'],
                  ['wasd_board', 'WASD+ Board', 'Keys follow board frame'],
                  ['arrows_spatial', 'Arrows+ Spatial', 'Arrow keys + Z/X/C'],
                ] as Array<[ControlPreset, string, string]>
              ).map(([id, title, desc]) => (
                <button
                  key={id}
                  className={`preset-btn ${settings.preset === id ? 'active' : ''}`}
                  aria-pressed={settings.preset === id}
                  onClick={() => applyPreset(id)}
                >
                  <span className="preset-title">{title}</span>
                  <span className="preset-desc">{desc}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="settings-section">
            <h3>Opposite-of-Gravity Key</h3>
            <p className="field-hint">
              What pressing the key opposite to the fall direction does (e.g., W when falling down,
              A when falling right):
            </p>
            <div className="segmented-row">
              {(
                [
                  ['rotate_cw', 'Rotate CW (Classic)'],
                  ['hard_drop', 'Hard Drop'],
                  ['none', 'Disabled'],
                ] as Array<[OppositeKeyMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  className={`seg-btn ${settings.oppositeKeyMode === mode ? 'active' : ''}`}
                  aria-pressed={settings.oppositeKeyMode === mode}
                  onClick={() => onChange({ ...settings, oppositeKeyMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="settings-section">
            <h3>Key Bindings</h3>
            {swapNote && (
              <p className="swap-note" role="status">
                {swapNote}
              </p>
            )}
            <div className="bindings-grid">
              {BINDING_LABELS.map(({ key, label }) => {
                const isCapturing = capturingKey === key;
                return (
                  <div key={key} className="binding-row">
                    <span>{label}</span>
                    <button
                      className={`bind-btn ${isCapturing ? 'is-capturing' : ''}`}
                      aria-label={`Bind ${label}: currently ${formatKeyCode(settings.bindings[key])}`}
                      onClick={() => setCapturingKey(isCapturing ? null : key)}
                    >
                      {isCapturing ? 'Press key…' : formatKeyCode(settings.bindings[key])}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="settings-section">
            <h3>Handling &amp; Feel</h3>
            <div className="sliders-grid">
              <label className="slider-row">
                <span>DAS (Auto-Shift Delay)</span>
                <input
                  type="range"
                  min={60}
                  max={240}
                  step={5}
                  value={settings.dasMs}
                  onChange={(e) => onChange({ ...settings, dasMs: Number(e.target.value) })}
                />
                <span className="slider-val">{settings.dasMs}ms</span>
              </label>

              <label className="slider-row">
                <span>ARR (Repeat Rate)</span>
                <input
                  type="range"
                  min={10}
                  max={75}
                  step={2}
                  value={settings.arrMs}
                  onChange={(e) => onChange({ ...settings, arrMs: Number(e.target.value) })}
                />
                <span className="slider-val">{settings.arrMs}ms</span>
              </label>

              <label className="slider-row">
                <span>Soft Drop Speed</span>
                <input
                  type="range"
                  min={6}
                  max={30}
                  step={2}
                  value={settings.softDropFactor}
                  onChange={(e) =>
                    onChange({ ...settings, softDropFactor: Number(e.target.value) })
                  }
                />
                <span className="slider-val">{settings.softDropFactor}×</span>
              </label>

              <label className="slider-row">
                <span>Sound Volume</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(settings.volume * 100)}
                  onChange={(e) =>
                    onChange({ ...settings, volume: Number(e.target.value) / 100 })
                  }
                />
                <span className="slider-val">{Math.round(settings.volume * 100)}%</span>
              </label>
            </div>

            <div className="toggles-row">
              <label className="toggle-pill">
                <input
                  type="checkbox"
                  checked={settings.ghostPiece}
                  onChange={(e) => onChange({ ...settings, ghostPiece: e.target.checked })}
                />
                <span>Ghost Piece</span>
              </label>
              <label className="toggle-pill">
                <input
                  type="checkbox"
                  checked={settings.screenShake}
                  onChange={(e) => onChange({ ...settings, screenShake: e.target.checked })}
                />
                <span>Impact Shake</span>
              </label>
              <label className="toggle-pill">
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => onChange({ ...settings, soundEnabled: e.target.checked })}
                />
                <span>Synth Audio</span>
              </label>
            </div>
          </section>
        </div>

        <div className="modal-footer">
          <button
            className="ghost-btn"
            onClick={() => {
              setSwapNote(null);
              onChange(cloneDefaultSettings());
            }}
          >
            <RotateCcw size={14} /> Reset Defaults
          </button>
          <button className="primary-btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
