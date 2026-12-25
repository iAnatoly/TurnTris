import type {
  GameAction,
  GravityDir,
  GravityShiftType,
  OppositeKeyMode,
  ScreenDirection,
} from './types';

export const GRAVITY_ORDER: readonly GravityDir[] = ['DOWN', 'LEFT', 'UP', 'RIGHT'];

export interface GravityTheme {
  dir: GravityDir;
  angleDeg: number;
  label: string;
  arrow: string;
  accent: string;
  accentSoft: string;
  accentGlow: string;
  bgTint: string;
}

export const GRAVITY_THEMES: Record<GravityDir, GravityTheme> = {
  DOWN: {
    dir: 'DOWN',
    angleDeg: 0,
    label: 'SOUTH',
    arrow: '↓',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    accentGlow: 'rgba(56, 189, 248, 0.45)',
    bgTint: 'rgba(14, 165, 233, 0.08)',
  },
  LEFT: {
    dir: 'LEFT',
    angleDeg: 90,
    label: 'WEST',
    arrow: '←',
    accent: '#f59e0b',
    accentSoft: 'rgba(245, 158, 11, 0.16)',
    accentGlow: 'rgba(245, 158, 11, 0.45)',
    bgTint: 'rgba(245, 158, 11, 0.08)',
  },
  UP: {
    dir: 'UP',
    angleDeg: 180,
    label: 'NORTH',
    arrow: '↑',
    accent: '#e879f9',
    accentSoft: 'rgba(232, 121, 249, 0.16)',
    accentGlow: 'rgba(232, 121, 249, 0.45)',
    bgTint: 'rgba(217, 70, 239, 0.08)',
  },
  RIGHT: {
    dir: 'RIGHT',
    angleDeg: 270,
    label: 'EAST',
    arrow: '→',
    accent: '#34d399',
    accentSoft: 'rgba(52, 211, 153, 0.16)',
    accentGlow: 'rgba(52, 211, 153, 0.45)',
    bgTint: 'rgba(16, 185, 129, 0.08)',
  },
};

export function gravityToIndex(dir: GravityDir): number {
  return GRAVITY_ORDER.indexOf(dir);
}

export function applyGravityShift(
  current: GravityDir,
  shift: GravityShiftType,
): { nextDir: GravityDir; deltaDeg: number } {
  const idx = gravityToIndex(current);
  switch (shift) {
    case 'CW90':
      return { nextDir: GRAVITY_ORDER[(idx + 1) % 4], deltaDeg: 90 };
    case 'CCW90':
      return { nextDir: GRAVITY_ORDER[(idx + 3) % 4], deltaDeg: -90 };
    case 'FLIP180':
      return { nextDir: GRAVITY_ORDER[(idx + 2) % 4], deltaDeg: 180 };
  }
}

export function chooseGravityShift(rng: () => number = Math.random): GravityShiftType {
  const r = rng();
  if (r < 0.38) return 'CW90';
  if (r < 0.76) return 'CCW90';
  return 'FLIP180';
}

export function formatShiftLabel(shift: GravityShiftType): string {
  switch (shift) {
    case 'CW90':
      return '90° CLOCKWISE';
    case 'CCW90':
      return '90° COUNTER-CW';
    case 'FLIP180':
      return '180° GRAVITY FLIP';
  }
}

function oppositeAction(mode: OppositeKeyMode): GameAction | null {
  switch (mode) {
    case 'rotate_cw':
      return 'ROTATE_CW';
    case 'hard_drop':
      return 'HARD_DROP';
    case 'none':
      return null;
  }
}

/**
 * Maps a screen-space directional key (W=UP, A=LEFT, S=DOWN, D=RIGHT) into a board-space action
 * for the active gravity orientation.
 *
 * Canvas is rotated CW by gravityAngleDeg (0=DOWN, 90=LEFT, 180=UP, 270=RIGHT):
 *   board +y (fall)  points along gravityDir
 *   board +x (right) points 90° CCW from gravityDir
 *   board -x (left)  points 90° CW  from gravityDir
 */
export function mapScreenDirToBoardAction(
  screenDir: ScreenDirection,
  gravityDir: GravityDir,
  oppositeKeyMode: OppositeKeyMode,
): GameAction | null {
  switch (gravityDir) {
    case 'DOWN':
      if (screenDir === 'DOWN') return 'SOFT_DROP';
      if (screenDir === 'LEFT') return 'MOVE_BOARD_LEFT';
      if (screenDir === 'RIGHT') return 'MOVE_BOARD_RIGHT';
      return oppositeAction(oppositeKeyMode);
    case 'LEFT':
      if (screenDir === 'LEFT') return 'SOFT_DROP';
      if (screenDir === 'UP') return 'MOVE_BOARD_LEFT';
      if (screenDir === 'DOWN') return 'MOVE_BOARD_RIGHT';
      return oppositeAction(oppositeKeyMode);
    case 'UP':
      if (screenDir === 'UP') return 'SOFT_DROP';
      if (screenDir === 'RIGHT') return 'MOVE_BOARD_LEFT';
      if (screenDir === 'LEFT') return 'MOVE_BOARD_RIGHT';
      return oppositeAction(oppositeKeyMode);
    case 'RIGHT':
      if (screenDir === 'RIGHT') return 'SOFT_DROP';
      if (screenDir === 'DOWN') return 'MOVE_BOARD_LEFT';
      if (screenDir === 'UP') return 'MOVE_BOARD_RIGHT';
      return oppositeAction(oppositeKeyMode);
  }
}

/**
 * Maps a board-relative directional key (classic WASD behavior regardless of rotation).
 */
export function mapBoardRelativeDirToAction(
  screenDir: ScreenDirection,
  oppositeKeyMode: OppositeKeyMode,
): GameAction | null {
  return mapScreenDirToBoardAction(screenDir, 'DOWN', oppositeKeyMode);
}

/**
 * Human-readable short glyph for what each WASD/Arrow key currently does on screen.
 */
export function getKeyRoleBadge(
  screenDir: ScreenDirection,
  gravityDir: GravityDir,
  oppositeKeyMode: OppositeKeyMode,
  isBoardRelative = false,
): { role: 'move' | 'drop' | 'rotate' | 'hard' | 'idle'; glyph: string; title: string } {
  const action = isBoardRelative
    ? mapBoardRelativeDirToAction(screenDir, oppositeKeyMode)
    : mapScreenDirToBoardAction(screenDir, gravityDir, oppositeKeyMode);

  const arrowMap: Record<ScreenDirection, string> = {
    UP: '↑',
    DOWN: '↓',
    LEFT: '←',
    RIGHT: '→',
  };

  switch (action) {
    case 'SOFT_DROP':
      return { role: 'drop', glyph: '⇊', title: 'Soft Drop' };
    case 'MOVE_BOARD_LEFT':
    case 'MOVE_BOARD_RIGHT':
      return { role: 'move', glyph: arrowMap[screenDir], title: `Move ${screenDir.toLowerCase()}` };
    case 'ROTATE_CW':
      return { role: 'rotate', glyph: '↻', title: 'Rotate CW' };
    case 'HARD_DROP':
      return { role: 'hard', glyph: '⤓', title: 'Hard Drop' };
    default:
      return { role: 'idle', glyph: '·', title: 'Unused' };
  }
}
