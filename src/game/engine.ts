import { PieceBag } from './bag';
import { applyGravityShift, chooseGravityShift } from './gravity';
import { getExoticUnlockedAtLevel, getPieceCells, getWallKicks, PIECES } from './pieces';
import type {
  ActivePiece,
  BoardCell,
  ClearedCellInfo,
  ExoticPieceId,
  GameEvent,
  GameStatus,
  GravityDir,
  GravityShiftBanner,
  PieceId,
  RotationState,
  RunStats,
} from './types';

export const BOARD_COLS = 10;
export const VISIBLE_ROWS = 20;
export const BUFFER_ROWS = 4;
export const TOTAL_ROWS = VISIBLE_ROWS + BUFFER_ROWS;
export const LINES_PER_LEVEL = 8;
export const NEXT_QUEUE_SIZE = 5;
export const LOCK_DELAY_MS = 500;
export const MAX_LOCK_RESETS = 15;
export const SHIFT_PAUSE_MS = 900;
export const MAX_START_LEVEL = 10;

export interface EngineOptions {
  startLevel?: number;
  gravityShiftEnabled?: boolean;
  exoticPiecesEnabled?: boolean;
  rng?: () => number;
}

function clampStartLevel(level: number | undefined, fallback = 1): number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return fallback;
  return Math.max(1, Math.min(MAX_START_LEVEL, Math.floor(level)));
}

export function getGravityIntervalMs(level: number): number {
  const safe = typeof level === 'number' && Number.isFinite(level) ? Math.max(1, level) : 1;
  return Math.max(55, Math.round(850 * Math.pow(0.84, safe - 1)));
}

function getDeepestCellRow(id: PieceId, y: number, rotation: RotationState): number {
  const cells = getPieceCells(id, rotation);
  let maxY = -Infinity;
  for (const [, cy] of cells) {
    if (y + cy > maxY) maxY = y + cy;
  }
  return maxY;
}

function sameOccupiedCellSet(
  id: PieceId,
  ax: number,
  ay: number,
  arot: RotationState,
  bx: number,
  by: number,
  brot: RotationState,
): boolean {
  const aCells = getPieceCells(id, arot);
  const bCells = getPieceCells(id, brot);
  if (aCells.length !== bCells.length) return false;
  const setA = new Set(aCells.map(([cx, cy]) => `${ax + cx},${ay + cy}`));
  for (const [cx, cy] of bCells) {
    if (!setA.has(`${bx + cx},${by + cy}`)) return false;
  }
  return true;
}

export class TorxtrisEngine {
  board: (BoardCell | null)[][] = [];
  active: ActivePiece | null = null;
  holdPiece: PieceId | null = null;
  holdUsed = false;
  nextQueue: PieceId[] = [];
  status: GameStatus = 'idle';

  gravityDir: GravityDir = 'DOWN';
  /** Continuous cumulative rotation angle in degrees (so animations rotate smoothly across 0/360) */
  targetAngleDeg = 0;

  stats: RunStats = {
    score: 0,
    level: 1,
    lines: 0,
    combo: -1,
    maxCombo: 0,
    b2bStreak: 0,
    gravityShifts: 0,
    exoticsPlaced: 0,
    tetrises: 0,
    pentatrises: 0,
    tSpins: 0,
    elapsedMs: 0,
  };

  shiftBanner: GravityShiftBanner | null = null;

  private bag: PieceBag;
  private rng: () => number;
  private startLevel: number;
  private gravityShiftEnabled: boolean;
  private exoticPiecesEnabled: boolean;
  private linesIntoStartLevel = 0;

  private gravityAccMs = 0;
  private lockAccMs = 0;
  private lockResets = 0;
  private lowestRow = -1;
  private isOnGround = false;
  private shiftPauseRemainingMs = 0;
  private pendingEvents: GameEvent[] = [];

  constructor(options: EngineOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.bag = new PieceBag(this.rng);
    this.startLevel = clampStartLevel(options.startLevel, 1);
    this.gravityShiftEnabled = options.gravityShiftEnabled ?? true;
    this.exoticPiecesEnabled = options.exoticPiecesEnabled ?? true;
    this.board = this.createEmptyBoard();
  }

  private createEmptyBoard(): (BoardCell | null)[][] {
    return Array.from({ length: TOTAL_ROWS }, () =>
      Array.from({ length: BOARD_COLS }, () => null),
    );
  }

  configure(options: Pick<EngineOptions, 'startLevel' | 'gravityShiftEnabled' | 'exoticPiecesEnabled'>): void {
    if (options.startLevel !== undefined) {
      this.startLevel = clampStartLevel(options.startLevel, this.startLevel);
    }
    if (options.gravityShiftEnabled !== undefined) {
      this.gravityShiftEnabled = options.gravityShiftEnabled;
    }
    if (options.exoticPiecesEnabled !== undefined) {
      this.exoticPiecesEnabled = options.exoticPiecesEnabled;
    }
  }

  start(rng?: () => number): void {
    if (rng) {
      this.rng = rng;
    }
    this.board = this.createEmptyBoard();
    this.bag.reset(this.rng);
    this.holdPiece = null;
    this.holdUsed = false;
    this.nextQueue = [];
    this.gravityDir = 'DOWN';
    this.targetAngleDeg = 0;
    this.shiftBanner = null;
    this.shiftPauseRemainingMs = 0;
    this.gravityAccMs = 0;
    this.lockAccMs = 0;
    this.lockResets = 0;
    this.lowestRow = -1;
    this.isOnGround = false;
    this.pendingEvents = [];

    this.linesIntoStartLevel = (this.startLevel - 1) * LINES_PER_LEVEL;
    this.stats = {
      score: 0,
      level: this.startLevel,
      lines: 0,
      combo: -1,
      maxCombo: 0,
      b2bStreak: 0,
      gravityShifts: 0,
      exoticsPlaced: 0,
      tetrises: 0,
      pentatrises: 0,
      tSpins: 0,
      elapsedMs: 0,
    };

    for (let i = 0; i < NEXT_QUEUE_SIZE; i++) {
      this.nextQueue.push(this.bag.draw(this.stats.level, this.exoticPiecesEnabled));
    }

    this.status = 'playing';
    this.spawnNextPiece();
  }

  pause(): void {
    if (this.status === 'playing') {
      this.status = 'paused';
    }
  }

  resume(): void {
    if (this.status === 'paused') {
      this.status = 'playing';
    }
  }

  togglePause(): void {
    if (this.status === 'playing') this.pause();
    else if (this.status === 'paused') this.resume();
  }

  drainEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  isShiftPaused(): boolean {
    return this.shiftPauseRemainingMs > 0;
  }

  getLockProgress(): number {
    if (!this.isOnGround || !this.active) return 0;
    return Math.min(1, this.lockAccMs / LOCK_DELAY_MS);
  }

  /**
   * Returns 0..1 danger level based on highest occupied cell (including buffer overhangs).
   */
  getDangerLevel(): number {
    for (let y = 0; y < TOTAL_ROWS; y++) {
      for (let x = 0; x < BOARD_COLS; x++) {
        if (this.board[y][x] !== null) {
          const rowsFromTop = Math.max(0, y - BUFFER_ROWS);
          if (rowsFromTop >= 6) return 0;
          return Math.min(1, (6 - rowsFromTop) / 6);
        }
      }
    }
    return 0;
  }

  getLinesUntilNextLevel(): number {
    const totalEffective = this.linesIntoStartLevel + this.stats.lines;
    const nextThreshold = this.stats.level * LINES_PER_LEVEL;
    return Math.max(1, nextThreshold - totalEffective);
  }

  getLevelProgress(): number {
    const remaining = this.getLinesUntilNextLevel();
    return Math.min(1, Math.max(0, (LINES_PER_LEVEL - remaining) / LINES_PER_LEVEL));
  }

  canPlace(id: PieceId, x: number, y: number, rotation: RotationState): boolean {
    const cells = getPieceCells(id, rotation);
    for (const [cx, cy] of cells) {
      const bx = x + cx;
      const by = y + cy;
      if (bx < 0 || bx >= BOARD_COLS || by < 0 || by >= TOTAL_ROWS) {
        return false;
      }
      if (this.board[by][bx] !== null) {
        return false;
      }
    }
    return true;
  }

  getGhostY(): number {
    if (!this.active) return 0;
    let gy = this.active.y;
    while (this.canPlace(this.active.id, this.active.x, gy + 1, this.active.rotation)) {
      gy += 1;
    }
    return gy;
  }

  private spawnPiece(id: PieceId, fromHold = false): void {
    const def = PIECES[id];
    const spawnX = Math.floor((BOARD_COLS - def.size) / 2);
    // Position the bottom-most cell of the piece just entering visible row 0 (board y = BUFFER_ROWS)
    const maxCellY = Math.max(...def.cells.map(([, cy]) => cy));
    let spawnY = BUFFER_ROWS - maxCellY;
    if (!this.canPlace(id, spawnX, spawnY, 0)) {
      spawnY -= 1;
    }

    if (!this.canPlace(id, spawnX, spawnY, 0)) {
      this.active = null;
      this.status = 'gameover';
      this.pendingEvents.push({
        type: 'game_over',
        score: this.stats.score,
        level: this.stats.level,
        lines: this.stats.lines,
      });
      return;
    }

    this.active = {
      id,
      x: spawnX,
      y: spawnY,
      rotation: 0,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    this.gravityAccMs = 0;
    this.lockAccMs = 0;
    this.lockResets = 0;
    this.lowestRow = getDeepestCellRow(id, spawnY, 0);
    this.isOnGround = !this.canPlace(id, spawnX, spawnY + 1, 0);

    if (def.isExotic && !fromHold) {
      this.pendingEvents.push({
        type: 'exotic_spawn',
        pieceId: id as ExoticPieceId,
      });
    }
  }

  private spawnNextPiece(): void {
    const nextId =
      this.nextQueue.shift() ?? this.bag.draw(this.stats.level, this.exoticPiecesEnabled);
    while (this.nextQueue.length < NEXT_QUEUE_SIZE) {
      this.nextQueue.push(this.bag.draw(this.stats.level, this.exoticPiecesEnabled));
    }
    this.holdUsed = false;
    this.spawnPiece(nextId, false);
  }

  moveLateral(dx: -1 | 1): boolean {
    if (this.status !== 'playing' || !this.active || this.isShiftPaused()) return false;
    const nx = this.active.x + dx;
    if (!this.canPlace(this.active.id, nx, this.active.y, this.active.rotation)) {
      return false;
    }
    const wasOnGround = this.isOnGround;
    this.active.x = nx;
    this.active.lastActionWasRotate = false;
    this.active.lastKickWasSrsFinal = false;
    this.onPieceAdjusted(wasOnGround);
    this.pendingEvents.push({ type: 'move' });
    return true;
  }

  rotate(delta: 1 | -1 | 2): boolean {
    if (this.status !== 'playing' || !this.active || this.isShiftPaused()) return false;
    const from = this.active.rotation;
    const to = ((((from + delta) % 4) + 4) % 4) as RotationState;
    const kicks = getWallKicks(this.active.id, from, to);

    for (let i = 0; i < kicks.length; i++) {
      const [kx, ky] = kicks[i];
      const nx = this.active.x + kx;
      const ny = this.active.y + ky;
      if (this.canPlace(this.active.id, nx, ny, to)) {
        // Reject no-op rotations (e.g. O, X, or 180° flip on symmetric I5/Z5)
        if (sameOccupiedCellSet(this.active.id, this.active.x, this.active.y, from, nx, ny, to)) {
          return false;
        }
        const wasOnGround = this.isOnGround;
        this.active.x = nx;
        this.active.y = ny;
        this.active.rotation = to;
        this.active.lastActionWasRotate = true;
        this.active.lastKickIndex = i;
        this.active.lastKickWasSrsFinal = Math.abs(delta) === 1 && i === 4;
        this.onPieceAdjusted(wasOnGround);
        const isTSpinSetup = this.detectTSpin() !== 'none';
        this.pendingEvents.push({ type: 'rotate', isTSpinSetup });
        return true;
      }
    }
    return false;
  }

  softDropStep(): boolean {
    if (this.status !== 'playing' || !this.active || this.isShiftPaused()) return false;
    if (this.canPlace(this.active.id, this.active.x, this.active.y + 1, this.active.rotation)) {
      this.active.y += 1;
      this.active.lastActionWasRotate = false;
      this.active.lastKickWasSrsFinal = false;
      this.stats.score += 1;
      this.gravityAccMs = 0;
      this.trackLowestRow();
      this.updateGroundState();
      this.pendingEvents.push({ type: 'soft_drop' });
      return true;
    }
    return false;
  }

  hardDrop(): boolean {
    if (this.status !== 'playing' || !this.active || this.isShiftPaused()) return false;
    const piece = this.active;
    const startY = piece.y;
    const ghostY = this.getGhostY();
    const distance = ghostY - startY;

    const def = PIECES[piece.id];
    const cells = getPieceCells(piece.id, piece.rotation).map(([cx, cy]) => ({
      x: piece.x + cx,
      y: ghostY + cy,
    }));

    if (distance > 0) {
      piece.y = ghostY;
      piece.lastActionWasRotate = false;
      piece.lastKickWasSrsFinal = false;
      this.stats.score += distance * 2;
    }

    this.pendingEvents.push({
      type: 'hard_drop',
      trail: {
        cells,
        distance,
        color: def.color,
        isExotic: def.isExotic,
      },
    });

    this.lockActivePiece();
    return true;
  }

  hold(): boolean {
    if (this.status !== 'playing' || !this.active || this.holdUsed || this.isShiftPaused()) {
      return false;
    }
    const currentId = this.active.id;
    const swappedIn = this.holdPiece;
    this.holdPiece = currentId;
    this.holdUsed = true;
    this.pendingEvents.push({ type: 'hold', pieceId: currentId });

    if (swappedIn) {
      this.spawnPiece(swappedIn, true);
    } else {
      this.spawnNextPiece();
      this.holdUsed = true;
    }
    return true;
  }

  /**
   * Resets move-reset budget and lock timer only when the active piece reaches
   * a strictly deeper occupied board row than ever before for this piece.
   */
  private trackLowestRow(): boolean {
    if (!this.active) return false;
    const deepest = getDeepestCellRow(this.active.id, this.active.y, this.active.rotation);
    if (deepest > this.lowestRow) {
      this.lowestRow = deepest;
      this.lockResets = 0;
      this.lockAccMs = 0;
      return true;
    }
    return false;
  }

  private onPieceAdjusted(wasOnGround: boolean): void {
    const reachedNewDepth = this.trackLowestRow();
    this.updateGroundState();
    if (reachedNewDepth) return;

    // Only consume a lock reset when adjusting a piece that was already grounded.
    // Once MAX_LOCK_RESETS is exhausted at the current lowestRow, lockAccMs keeps accumulating
    // (even across ledge step-offs or flat-floor 180° flips) so infinite stalling is impossible.
    if (wasOnGround && this.lockResets < MAX_LOCK_RESETS) {
      this.lockAccMs = 0;
      this.lockResets += 1;
    }
  }

  private updateGroundState(): void {
    if (!this.active) {
      this.isOnGround = false;
      return;
    }
    this.isOnGround = !this.canPlace(
      this.active.id,
      this.active.x,
      this.active.y + 1,
      this.active.rotation,
    );
  }

  private detectTSpin(): 'none' | 'mini' | 'full' {
    if (!this.active || this.active.id !== 'T' || !this.active.lastActionWasRotate) {
      return 'none';
    }
    const cx = this.active.x + 1;
    const cy = this.active.y + 1;
    const corners: [number, number][] = [
      [cx - 1, cy - 1],
      [cx + 1, cy - 1],
      [cx + 1, cy + 1],
      [cx - 1, cy + 1],
    ];
    let occupied = 0;
    const occ = corners.map(([x, y]) => {
      const blocked =
        x < 0 || x >= BOARD_COLS || y >= TOTAL_ROWS || (y >= 0 && this.board[y][x] !== null);
      if (blocked) occupied += 1;
      return blocked;
    });
    if (occupied < 3) return 'none';

    const frontPairs: Record<RotationState, [number, number]> = {
      0: [0, 1],
      1: [1, 2],
      2: [2, 3],
      3: [3, 0],
    };
    const [f1, f2] = frontPairs[this.active.rotation];
    if ((occ[f1] && occ[f2]) || this.active.lastKickWasSrsFinal) {
      return 'full';
    }
    return 'mini';
  }

  private lockActivePiece(): void {
    if (!this.active) return;
    const piece = this.active;
    const def = PIECES[piece.id];
    const tSpin = this.detectTSpin();
    const cells = getPieceCells(piece.id, piece.rotation);

    let allAboveVisible = true;
    for (const [cx, cy] of cells) {
      const bx = piece.x + cx;
      const by = piece.y + cy;
      if (by >= BUFFER_ROWS) {
        allAboveVisible = false;
      }
      if (by >= 0 && by < TOTAL_ROWS && bx >= 0 && bx < BOARD_COLS) {
        this.board[by][bx] = {
          pieceId: def.id,
          color: def.color,
          highlight: def.highlight,
          shadow: def.shadow,
          isExotic: def.isExotic,
        };
      }
    }

    if (def.isExotic) {
      this.stats.exoticsPlaced += 1;
    }

    this.pendingEvents.push({
      type: 'lock',
      pieceId: def.id,
      isExotic: def.isExotic,
    });

    this.active = null;
    this.isOnGround = false;
    this.lockAccMs = 0;
    this.lockResets = 0;
    this.lowestRow = -1;

    if (allAboveVisible) {
      this.status = 'gameover';
      this.pendingEvents.push({
        type: 'game_over',
        score: this.stats.score,
        level: this.stats.level,
        lines: this.stats.lines,
      });
      return;
    }

    const leveledUpWithShift = this.resolveLineClears(tSpin);
    if (!leveledUpWithShift) {
      this.spawnNextPiece();
    }
  }

  private resolveLineClears(tSpin: 'none' | 'mini' | 'full'): boolean {
    const fullRows: number[] = [];
    for (let y = 0; y < TOTAL_ROWS; y++) {
      if (this.board[y].every((cell) => cell !== null)) {
        fullRows.push(y);
      }
    }

    if (fullRows.length === 0) {
      this.stats.combo = -1;
      if (tSpin !== 'none') {
        const pts = (tSpin === 'full' ? 400 : 100) * this.stats.level;
        this.stats.score += pts;
        this.stats.tSpins += 1;
        this.pendingEvents.push({
          type: 'line_clear',
          rows: [],
          count: 0,
          label: tSpin === 'full' ? 'T-SPIN!' : 'T-SPIN MINI',
          sublabel: null,
          points: pts,
          combo: 0,
          b2b: false,
          allClear: false,
          exoticCells: 0,
          clearedCells: [],
        });
      }
      return false;
    }

    const clearedCells: ClearedCellInfo[] = [];
    let exoticCells = 0;
    for (const row of fullRows) {
      for (let x = 0; x < BOARD_COLS; x++) {
        const cell = this.board[row][x];
        if (cell) {
          if (cell.isExotic) exoticCells += 1;
          clearedCells.push({
            x,
            y: row,
            color: cell.color,
            isExotic: cell.isExotic,
          });
        }
      }
    }

    // Remove full rows and prepend fresh empty rows at top
    const rowSet = new Set(fullRows);
    const remaining = this.board.filter((_, idx) => !rowSet.has(idx));
    const freshRows = Array.from({ length: fullRows.length }, () =>
      Array.from({ length: BOARD_COLS }, () => null as BoardCell | null),
    );
    this.board = [...freshRows, ...remaining];

    const count = fullRows.length;
    const allClear = this.board.every((row) => row.every((c) => c === null));

    this.stats.combo += 1;
    if (this.stats.combo > this.stats.maxCombo) {
      this.stats.maxCombo = this.stats.combo;
    }

    let basePts = 0;
    let label = '';
    let isDifficult = false;

    if (tSpin !== 'none') {
      isDifficult = true;
      this.stats.tSpins += 1;
      if (tSpin === 'mini') {
        basePts = count === 1 ? 200 : 400;
        label = count === 1 ? 'T-SPIN MINI SINGLE' : 'T-SPIN MINI DOUBLE';
      } else {
        basePts = count === 1 ? 800 : count === 2 ? 1200 : 1600;
        label = count === 1 ? 'T-SPIN SINGLE' : count === 2 ? 'T-SPIN DOUBLE!' : 'T-SPIN TRIPLE!!';
      }
    } else if (count >= 5) {
      isDifficult = true;
      basePts = 1500;
      label = 'PENTATRIS!!';
      this.stats.pentatrises += 1;
    } else if (count === 4) {
      isDifficult = true;
      basePts = 800;
      label = 'TETRIS!';
      this.stats.tetrises += 1;
    } else if (count === 3) {
      basePts = 500;
      label = 'TRIPLE';
    } else if (count === 2) {
      basePts = 300;
      label = 'DOUBLE';
    } else {
      basePts = 100;
      label = 'SINGLE';
    }

    let b2b = false;
    if (isDifficult) {
      if (this.stats.b2bStreak > 0) {
        b2b = true;
        basePts = Math.round(basePts * 1.5);
      }
      this.stats.b2bStreak += 1;
    } else {
      this.stats.b2bStreak = 0;
    }

    const comboBonus = this.stats.combo > 0 ? 50 * this.stats.combo : 0;
    const exoticBonus = exoticCells > 0 ? 50 * exoticCells : 0;
    const allClearBonus = allClear ? 2000 : 0;
    const totalPoints = (basePts + comboBonus + exoticBonus + allClearBonus) * this.stats.level;

    this.stats.score += totalPoints;
    this.stats.lines += count;

    const sublabels: string[] = [];
    if (b2b) sublabels.push(`B2B ×${this.stats.b2bStreak}`);
    if (this.stats.combo > 0) sublabels.push(`COMBO ×${this.stats.combo + 1}`);
    if (exoticCells > 0) sublabels.push(`EXOTIC +${exoticBonus * this.stats.level}`);
    if (allClear) sublabels.push('PERFECT CLEAR!');

    this.pendingEvents.push({
      type: 'line_clear',
      rows: fullRows,
      count,
      label,
      sublabel: sublabels.length > 0 ? sublabels.join(' · ') : null,
      points: totalPoints,
      combo: this.stats.combo,
      b2b,
      allClear,
      exoticCells,
      clearedCells,
    });

    const newLevel = Math.floor((this.linesIntoStartLevel + this.stats.lines) / LINES_PER_LEVEL) + 1;
    if (newLevel > this.stats.level) {
      const oldLevel = this.stats.level;
      this.stats.level = newLevel;

      let unlockedExotic: ExoticPieceId | null = null;
      if (this.exoticPiecesEnabled) {
        for (let lv = oldLevel + 1; lv <= newLevel; lv++) {
          const found = getExoticUnlockedAtLevel(lv);
          if (found) {
            unlockedExotic = found;
            this.bag.notifyUnlock(found);
          }
        }
      }

      const oldGravity = this.gravityDir;
      let newGravity = oldGravity;
      let shiftType = null;
      let deltaDeg = 0;

      if (this.gravityShiftEnabled) {
        shiftType = chooseGravityShift(this.rng);
        const shifted = applyGravityShift(oldGravity, shiftType);
        newGravity = shifted.nextDir;
        deltaDeg = shifted.deltaDeg;
        this.gravityDir = newGravity;
        this.targetAngleDeg += deltaDeg;
        this.stats.gravityShifts += 1;
      }

      this.pendingEvents.push({
        type: 'level_up',
        newLevel,
        oldGravity,
        newGravity,
        shiftType,
        deltaDeg,
        unlockedExotic,
      });

      this.shiftBanner = {
        newLevel,
        oldGravity,
        newGravity,
        shiftType,
        deltaDeg,
        unlockedExotic,
        remainingMs: this.gravityShiftEnabled ? SHIFT_PAUSE_MS : 1400,
        totalMs: this.gravityShiftEnabled ? SHIFT_PAUSE_MS : 1400,
      };

      if (this.gravityShiftEnabled) {
        this.shiftPauseRemainingMs = SHIFT_PAUSE_MS;
        return true;
      }
    }

    return false;
  }

  tick(dtMs: number, softDropHeld = false, softDropFactor = 16): void {
    if (this.status !== 'playing') return;
    const clampedDt = Number.isFinite(dtMs) ? Math.max(0, Math.min(dtMs, 100)) : 0;
    if (clampedDt === 0) return;
    this.stats.elapsedMs += clampedDt;

    if (this.shiftBanner) {
      this.shiftBanner.remainingMs -= clampedDt;
      if (this.shiftBanner.remainingMs <= 0) {
        this.shiftBanner = null;
      }
    }

    if (this.shiftPauseRemainingMs > 0) {
      this.shiftPauseRemainingMs -= clampedDt;
      if (this.shiftPauseRemainingMs <= 0) {
        this.shiftPauseRemainingMs = 0;
        if (!this.active) {
          this.spawnNextPiece();
        }
      }
      return;
    }

    if (!this.active) return;

    const baseInterval = getGravityIntervalMs(this.stats.level);
    const safeFactor =
      typeof softDropFactor === 'number' && Number.isFinite(softDropFactor)
        ? Math.max(2, softDropFactor)
        : 16;
    const interval = softDropHeld
      ? Math.max(20, Math.round(baseInterval / safeFactor))
      : baseInterval;

    this.gravityAccMs += clampedDt;
    while (this.gravityAccMs >= interval && this.active) {
      this.gravityAccMs -= interval;
      if (this.canPlace(this.active.id, this.active.x, this.active.y + 1, this.active.rotation)) {
        this.active.y += 1;
        this.active.lastActionWasRotate = false;
        this.active.lastKickWasSrsFinal = false;
        if (softDropHeld) {
          this.stats.score += 1;
          this.pendingEvents.push({ type: 'soft_drop' });
        }
        this.trackLowestRow();
        this.updateGroundState();
      } else {
        this.isOnGround = true;
        this.gravityAccMs = 0;
        break;
      }
    }

    this.trackLowestRow();
    this.updateGroundState();
    if (this.isOnGround && this.active) {
      this.lockAccMs += clampedDt;
      if (this.lockAccMs >= LOCK_DELAY_MS) {
        this.lockActivePiece();
      }
    }
  }
}
