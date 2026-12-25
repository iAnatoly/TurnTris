import type {
  ControlBindings,
  ControlPreset,
  GameSettings,
  HighScoreEntry,
  OppositeKeyMode,
} from './types';

export const PRESET_BINDINGS: Record<ControlPreset, ControlBindings> = {
  wasd_spatial: {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    rotateCW: 'KeyE',
    rotateCCW: 'KeyQ',
    rotate180: 'KeyF',
    hardDrop: 'Space',
    hold: 'ShiftLeft',
    pause: 'KeyP',
    restart: 'KeyR',
  },
  wasd_board: {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    rotateCW: 'KeyE',
    rotateCCW: 'KeyQ',
    rotate180: 'KeyF',
    hardDrop: 'Space',
    hold: 'ShiftLeft',
    pause: 'KeyP',
    restart: 'KeyR',
  },
  arrows_spatial: {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    rotateCW: 'KeyX',
    rotateCCW: 'KeyZ',
    rotate180: 'KeyA',
    hardDrop: 'Space',
    hold: 'KeyC',
    pause: 'KeyP',
    restart: 'KeyR',
  },
};

export const DEFAULT_SETTINGS: GameSettings = {
  preset: 'wasd_spatial',
  oppositeKeyMode: 'rotate_cw',
  bindings: { ...PRESET_BINDINGS.wasd_spatial },
  dasMs: 135,
  arrMs: 28,
  softDropFactor: 16,
  ghostPiece: true,
  screenShake: true,
  soundEnabled: true,
  volume: 0.45,
  startLevel: 1,
  gravityShiftEnabled: true,
  exoticPiecesEnabled: true,
};

export const SETTINGS_STORAGE_KEY = 'torxtris.settings.v1';
export const SCORES_STORAGE_KEY = 'torxtris.scores.v1';
const LEGACY_SETTINGS_KEY = 'turntris.settings.v1';
const LEGACY_SCORES_KEY = 'turntris.scores.v1';

const VALID_PRESETS: readonly ControlPreset[] = ['wasd_spatial', 'wasd_board', 'arrows_spatial'];
const VALID_OPPOSITE_MODES: readonly OppositeKeyMode[] = ['rotate_cw', 'hard_drop', 'none'];
const BINDING_KEYS = Object.keys(DEFAULT_SETTINGS.bindings) as Array<keyof ControlBindings>;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteClamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function finiteIntClamp(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(finiteClamp(value, min, max, fallback));
}

function boolOrDefault(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function cloneDefaultSettings(): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    bindings: { ...DEFAULT_SETTINGS.bindings },
  };
}

export function sanitizeSettings(raw: unknown): GameSettings {
  const base = cloneDefaultSettings();
  if (!isPlainObject(raw)) return base;

  const preset = VALID_PRESETS.includes(raw.preset as ControlPreset)
    ? (raw.preset as ControlPreset)
    : base.preset;

  const oppositeKeyMode = VALID_OPPOSITE_MODES.includes(raw.oppositeKeyMode as OppositeKeyMode)
    ? (raw.oppositeKeyMode as OppositeKeyMode)
    : base.oppositeKeyMode;

  const bindings: ControlBindings = { ...PRESET_BINDINGS[preset] };
  if (isPlainObject(raw.bindings)) {
    for (const key of BINDING_KEYS) {
      const candidate = raw.bindings[key];
      if (typeof candidate === 'string' && candidate.trim().length > 0 && candidate.length <= 32) {
        bindings[key] = candidate;
      }
    }
  }

  return {
    preset,
    oppositeKeyMode,
    bindings,
    dasMs: finiteIntClamp(raw.dasMs, 60, 240, base.dasMs),
    arrMs: finiteIntClamp(raw.arrMs, 10, 75, base.arrMs),
    softDropFactor: finiteIntClamp(raw.softDropFactor, 6, 30, base.softDropFactor),
    ghostPiece: boolOrDefault(raw.ghostPiece, base.ghostPiece),
    screenShake: boolOrDefault(raw.screenShake, base.screenShake),
    soundEnabled: boolOrDefault(raw.soundEnabled, base.soundEnabled),
    volume: finiteClamp(raw.volume, 0, 1, base.volume),
    startLevel: finiteIntClamp(raw.startLevel, 1, 10, base.startLevel),
    gravityShiftEnabled: boolOrDefault(raw.gravityShiftEnabled, base.gravityShiftEnabled),
    exoticPiecesEnabled: boolOrDefault(raw.exoticPiecesEnabled, base.exoticPiecesEnabled),
  };
}

export function loadSettings(): GameSettings {
  if (typeof window === 'undefined') return cloneDefaultSettings();
  try {
    const raw =
      window.localStorage.getItem(SETTINGS_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) return cloneDefaultSettings();
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return cloneDefaultSettings();
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeSettings(settings)));
  } catch {
    // Ignore storage quota errors
  }
}

export function sanitizeHighScores(raw: unknown): HighScoreEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: HighScoreEntry[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const score = typeof item.score === 'number' && Number.isFinite(item.score) ? item.score : -1;
    const level = typeof item.level === 'number' && Number.isFinite(item.level) ? item.level : -1;
    const lines = typeof item.lines === 'number' && Number.isFinite(item.lines) ? item.lines : -1;
    const gravityShifts =
      typeof item.gravityShifts === 'number' && Number.isFinite(item.gravityShifts)
        ? Math.max(0, Math.floor(item.gravityShifts))
        : 0;
    const exoticsPlaced =
      typeof item.exoticsPlaced === 'number' && Number.isFinite(item.exoticsPlaced)
        ? Math.max(0, Math.floor(item.exoticsPlaced))
        : 0;

    if (score <= 0 || level < 1 || lines < 0) continue;

    const id =
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id
        : `legacy-${valid.length}-${score}`;
    const dateIso =
      typeof item.dateIso === 'string' && item.dateIso.trim().length > 0
        ? item.dateIso
        : new Date(0).toISOString();

    valid.push({
      id,
      score: Math.floor(score),
      level: Math.floor(level),
      lines: Math.floor(lines),
      gravityShifts,
      exoticsPlaced,
      dateIso,
    });
  }

  return valid.sort((a, b) => b.score - a.score).slice(0, 8);
}

export function loadHighScores(): HighScoreEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      window.localStorage.getItem(SCORES_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_SCORES_KEY);
    if (!raw) return [];
    return sanitizeHighScores(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function recordHighScore(entry: Omit<HighScoreEntry, 'id' | 'dateIso'>): HighScoreEntry[] {
  const existing = loadHighScores();
  if (!Number.isFinite(entry.score) || entry.score <= 0) return existing;
  const full: HighScoreEntry = {
    score: Math.floor(entry.score),
    level: Math.max(1, Math.floor(entry.level)),
    lines: Math.max(0, Math.floor(entry.lines)),
    gravityShifts: Math.max(0, Math.floor(entry.gravityShifts)),
    exoticsPlaced: Math.max(0, Math.floor(entry.exoticsPlaced)),
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dateIso: new Date().toISOString(),
  };
  const updated = sanitizeHighScores([...existing, full]);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SCORES_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
  }
  return updated;
}

export function clearSavedData(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
    window.localStorage.removeItem(SCORES_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_SETTINGS_KEY);
    window.localStorage.removeItem(LEGACY_SCORES_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function formatKeyCode(code: unknown): string {
  if (typeof code !== 'string' || code.length === 0) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'Space':
      return 'SPC';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'SHF';
    case 'ControlLeft':
    case 'ControlRight':
      return 'CTL';
    case 'AltLeft':
    case 'AltRight':
      return 'ALT';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'Escape':
      return 'ESC';
    case 'Enter':
      return 'ENT';
    case 'Tab':
      return 'TAB';
    default:
      return code.slice(0, 4).toUpperCase();
  }
}
