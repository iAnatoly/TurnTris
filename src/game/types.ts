export type GravityDir = 'DOWN' | 'LEFT' | 'UP' | 'RIGHT';

export type GravityShiftType = 'CW90' | 'CCW90' | 'FLIP180';

export type ScreenDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type ClassicPieceId = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';

export type ExoticPieceId = 'P' | 'U' | 'X' | 'W' | 'T5' | 'I5' | 'F' | 'Z5' | 'H6';

export type PieceId = ClassicPieceId | ExoticPieceId;

export type RotationState = 0 | 1 | 2 | 3;

export type CellOffset = readonly [number, number];

export interface PieceDef {
  id: PieceId;
  name: string;
  codename: string;
  description: string;
  isExotic: boolean;
  unlockLevel: number;
  color: string;
  highlight: string;
  shadow: string;
  glow: string;
  size: number;
  cells: readonly CellOffset[];
  rotationStates: readonly (readonly CellOffset[])[];
}

export interface BoardCell {
  pieceId: PieceId;
  color: string;
  highlight: string;
  shadow: string;
  isExotic: boolean;
}

export interface ActivePiece {
  id: PieceId;
  x: number;
  y: number;
  rotation: RotationState;
  lastActionWasRotate: boolean;
  lastKickIndex: number;
  lastKickWasSrsFinal: boolean;
}

export type GameAction =
  | 'MOVE_BOARD_LEFT'
  | 'MOVE_BOARD_RIGHT'
  | 'SOFT_DROP'
  | 'HARD_DROP'
  | 'ROTATE_CW'
  | 'ROTATE_CCW'
  | 'ROTATE_180'
  | 'HOLD';

export type ControlPreset = 'wasd_spatial' | 'wasd_board' | 'arrows_spatial';

export type OppositeKeyMode = 'rotate_cw' | 'hard_drop' | 'none';

export interface ControlBindings {
  up: string;
  down: string;
  left: string;
  right: string;
  rotateCW: string;
  rotateCCW: string;
  rotate180: string;
  hardDrop: string;
  hold: string;
  pause: string;
  restart: string;
}

export interface GameSettings {
  preset: ControlPreset;
  oppositeKeyMode: OppositeKeyMode;
  bindings: ControlBindings;
  dasMs: number;
  arrMs: number;
  softDropFactor: number;
  ghostPiece: boolean;
  screenShake: boolean;
  soundEnabled: boolean;
  volume: number;
  startLevel: number;
  gravityShiftEnabled: boolean;
  exoticPiecesEnabled: boolean;
}

export type GameStatus = 'idle' | 'playing' | 'paused' | 'gameover';

export interface ClearedCellInfo {
  x: number;
  y: number;
  color: string;
  isExotic: boolean;
}

export interface HardDropTrail {
  cells: Array<{ x: number; y: number }>;
  distance: number;
  color: string;
  isExotic: boolean;
}

export type GameEvent =
  | { type: 'move' }
  | { type: 'rotate'; isTSpinSetup: boolean }
  | { type: 'soft_drop' }
  | { type: 'hard_drop'; trail: HardDropTrail }
  | { type: 'lock'; pieceId: PieceId; isExotic: boolean }
  | { type: 'hold'; pieceId: PieceId }
  | {
      type: 'line_clear';
      rows: number[];
      count: number;
      label: string;
      sublabel: string | null;
      points: number;
      combo: number;
      b2b: boolean;
      allClear: boolean;
      exoticCells: number;
      clearedCells: ClearedCellInfo[];
    }
  | {
      type: 'level_up';
      newLevel: number;
      oldGravity: GravityDir;
      newGravity: GravityDir;
      shiftType: GravityShiftType | null;
      deltaDeg: number;
      unlockedExotic: ExoticPieceId | null;
    }
  | { type: 'exotic_spawn'; pieceId: ExoticPieceId }
  | { type: 'game_over'; score: number; level: number; lines: number };

export interface RunStats {
  score: number;
  level: number;
  lines: number;
  combo: number;
  maxCombo: number;
  b2bStreak: number;
  gravityShifts: number;
  exoticsPlaced: number;
  tetrises: number;
  pentatrises: number;
  tSpins: number;
  elapsedMs: number;
}

export interface HighScoreEntry {
  id: string;
  score: number;
  level: number;
  lines: number;
  gravityShifts: number;
  exoticsPlaced: number;
  dateIso: string;
}

export interface GravityShiftBanner {
  newLevel: number;
  oldGravity: GravityDir;
  newGravity: GravityDir;
  shiftType: GravityShiftType | null;
  deltaDeg: number;
  unlockedExotic: ExoticPieceId | null;
  remainingMs: number;
  totalMs: number;
}
