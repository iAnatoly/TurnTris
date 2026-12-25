import type { ControlBindings, ControlPreset, GameSettings, HighScoreEntry } from './types';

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

const SETTINGS_KEY = 'turntris.settings.v1';
const SCORES_KEY = 'turntris.scores.v1';

export function loadSettings(): GameSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, bindings: { ...DEFAULT_SETTINGS.bindings } };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      bindings: {
        ...DEFAULT_SETTINGS.bindings,
        ...(parsed.bindings ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, bindings: { ...DEFAULT_SETTINGS.bindings } };
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHighScores(): HighScoreEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SCORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HighScoreEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 8);
  } catch {
    return [];
  }
}

export function recordHighScore(entry: Omit<HighScoreEntry, 'id' | 'dateIso'>): HighScoreEntry[] {
  const existing = loadHighScores();
  if (entry.score <= 0) return existing;
  const full: HighScoreEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    dateIso: new Date().toISOString(),
  };
  const updated = [...existing, full]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SCORES_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
  }
  return updated;
}

export function formatKeyCode(code: string): string {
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
    default:
      return code.slice(0, 4).toUpperCase();
  }
}
