import { describe, expect, it } from 'vitest';
import { getExoticSpawnChance, PieceBag } from './bag';
import {
  BOARD_COLS,
  BUFFER_ROWS,
  LINES_PER_LEVEL,
  SHIFT_PAUSE_MS,
  TOTAL_ROWS,
  TurnTrisEngine,
} from './engine';
import {
  applyGravityShift,
  GRAVITY_THEMES,
  mapScreenDirToBoardAction,
} from './gravity';
import {
  CLASSIC_PIECE_IDS,
  EXOTIC_PIECE_IDS,
  getExoticUnlockedAtLevel,
  getUnlockedExotics,
  PIECES,
} from './pieces';
import type { GravityDir, ScreenDirection } from './types';

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Piece catalog', () => {
  it('defines 7 classic 4-cell tetrominoes and 9 exotic 5-6 cell polyominoes', () => {
    expect(CLASSIC_PIECE_IDS).toHaveLength(7);
    expect(EXOTIC_PIECE_IDS).toHaveLength(9);

    for (const id of CLASSIC_PIECE_IDS) {
      const def = PIECES[id];
      expect(def.isExotic).toBe(false);
      expect(def.unlockLevel).toBe(1);
      expect(def.cells).toHaveLength(4);
      for (const rot of def.rotationStates) {
        expect(rot).toHaveLength(4);
        for (const [x, y] of rot) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThan(def.size);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(y).toBeLessThan(def.size);
        }
      }
    }

    for (const id of EXOTIC_PIECE_IDS) {
      const def = PIECES[id];
      expect(def.isExotic).toBe(true);
      expect(def.unlockLevel).toBeGreaterThanOrEqual(2);
      const expectedCells = id === 'H6' ? 6 : 5;
      expect(def.cells).toHaveLength(expectedCells);
      for (const rot of def.rotationStates) {
        expect(rot).toHaveLength(expectedCells);
      }
    }
  });

  it('unlocks one new exotic piece at each level from 2 to 10', () => {
    expect(getUnlockedExotics(1)).toHaveLength(0);
    for (let lv = 2; lv <= 10; lv++) {
      expect(getExoticUnlockedAtLevel(lv)).not.toBeNull();
      expect(getUnlockedExotics(lv)).toHaveLength(lv - 1);
    }
  });
});

describe('Gravity coordinate transforms', () => {
  const screenVectors: Record<ScreenDirection, [number, number]> = {
    UP: [0, -1],
    DOWN: [0, 1],
    LEFT: [-1, 0],
    RIGHT: [1, 0],
  };

  function rotateVectorCW(vx: number, vy: number, angleDeg: number): [number, number] {
    const rad = (angleDeg * Math.PI) / 180;
    const c = Math.round(Math.cos(rad));
    const s = Math.round(Math.sin(rad));
    return [vx * c - vy * s + 0, vx * s + vy * c + 0];
  }

  it('maps screen-space WASD directions accurately to board vectors for all 4 gravity orientations', () => {
    const dirs: GravityDir[] = ['DOWN', 'LEFT', 'UP', 'RIGHT'];
    const screenDirs: ScreenDirection[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

    for (const gDir of dirs) {
      const angle = GRAVITY_THEMES[gDir].angleDeg;
      for (const sDir of screenDirs) {
        const action = mapScreenDirToBoardAction(sDir, gDir, 'none');
        if (!action) continue;

        let boardVec: [number, number];
        if (action === 'MOVE_BOARD_LEFT') boardVec = [-1, 0];
        else if (action === 'MOVE_BOARD_RIGHT') boardVec = [1, 0];
        else if (action === 'SOFT_DROP') boardVec = [0, 1];
        else continue;

        const actualScreenVec = rotateVectorCW(boardVec[0], boardVec[1], angle);
        expect(actualScreenVec).toEqual(screenVectors[sDir]);
      }
    }
  });

  it('always shifts gravity by 90° or 180° (never stays unchanged)', () => {
    const dirs: GravityDir[] = ['DOWN', 'LEFT', 'UP', 'RIGHT'];
    for (const dir of dirs) {
      const cw = applyGravityShift(dir, 'CW90');
      const ccw = applyGravityShift(dir, 'CCW90');
      const flip = applyGravityShift(dir, 'FLIP180');

      expect(cw.nextDir).not.toBe(dir);
      expect(ccw.nextDir).not.toBe(dir);
      expect(flip.nextDir).not.toBe(dir);
      expect(cw.deltaDeg).toBe(90);
      expect(ccw.deltaDeg).toBe(-90);
      expect(flip.deltaDeg).toBe(180);
      expect(new Set([dir, cw.nextDir, ccw.nextDir, flip.nextDir]).size).toBe(4);
    }
  });
});

describe('PieceBag exotic spawn system', () => {
  it('spawns zero exotic pieces on level 1 and low-probability exotics without streaks on higher levels', () => {
    const bag = new PieceBag(makeSeededRng(42));
    expect(getExoticSpawnChance(1, true)).toBe(0);

    for (let i = 0; i < 100; i++) {
      const id = bag.draw(1, true);
      expect(PIECES[id].isExotic).toBe(false);
    }

    let exoticCount = 0;
    let consecutiveExotics = 0;
    const sampleSize = 500;
    for (let i = 0; i < sampleSize; i++) {
      const id = bag.draw(6, true);
      if (PIECES[id].isExotic) {
        exoticCount += 1;
        consecutiveExotics += 1;
        expect(consecutiveExotics).toBe(1);
        expect(PIECES[id].unlockLevel).toBeLessThanOrEqual(6);
      } else {
        consecutiveExotics = 0;
      }
    }

    const observedRate = exoticCount / sampleSize;
    expect(observedRate).toBeGreaterThan(0.05);
    expect(observedRate).toBeLessThan(0.25);
  });
});

describe('TurnTrisEngine core gameplay', () => {
  it('clears lines, awards score, levels up after 8 lines, shifts gravity, and unlocks exotic P', () => {
    const engine = new TurnTrisEngine({
      startLevel: 1,
      gravityShiftEnabled: true,
      exoticPiecesEnabled: true,
      rng: makeSeededRng(12345),
    });
    engine.start();
    engine.drainEvents();

    // Fill bottom 4 rows leaving column 9 empty, drop an I-piece vertically twice (8 lines total)
    const fillRows = (count: number) => {
      for (let r = TOTAL_ROWS - count; r < TOTAL_ROWS; r++) {
        for (let c = 0; c < BOARD_COLS - 1; c++) {
          engine.board[r][c] = {
            pieceId: 'J',
            color: '#60a5fa',
            highlight: '#bfdbfe',
            shadow: '#1d4ed8',
            isExotic: false,
          };
        }
      }
    };

    fillRows(4);
    engine.active = {
      id: 'I',
      x: 7,
      y: BUFFER_ROWS,
      rotation: 1, // vertical in column x+2 = 9
      lastActionWasRotate: false,
      lastKickIndex: 0,
    };
    engine.hardDrop();
    let events = engine.drainEvents();
    const firstClear = events.find((e) => e.type === 'line_clear');
    expect(firstClear).toBeDefined();
    if (firstClear && firstClear.type === 'line_clear') {
      expect(firstClear.count).toBe(4);
      expect(firstClear.label).toBe('TETRIS!');
    }
    expect(engine.stats.lines).toBe(4);
    expect(engine.stats.level).toBe(1);

    // Clear 4 more lines to reach 8 lines -> Level 2 + Gravity Shift + Unlock 'P'
    fillRows(4);
    engine.active = {
      id: 'I',
      x: 7,
      y: BUFFER_ROWS,
      rotation: 1,
      lastActionWasRotate: false,
      lastKickIndex: 0,
    };
    engine.hardDrop();
    events = engine.drainEvents();

    const levelUp = events.find((e) => e.type === 'level_up');
    expect(levelUp).toBeDefined();
    if (levelUp && levelUp.type === 'level_up') {
      expect(levelUp.newLevel).toBe(2);
      expect(levelUp.oldGravity).toBe('DOWN');
      expect(levelUp.newGravity).not.toBe('DOWN');
      expect([90, -90, 180]).toContain(levelUp.deltaDeg);
      expect(levelUp.unlockedExotic).toBe('P');
    }

    expect(engine.stats.lines).toBe(LINES_PER_LEVEL);
    expect(engine.stats.level).toBe(2);
    expect(engine.stats.gravityShifts).toBe(1);
    expect(engine.isShiftPaused()).toBe(true);
    expect(engine.active).toBeNull();

    // Advance past shift pause -> next piece spawns cleanly
    for (let t = 0; t < SHIFT_PAUSE_MS + 100; t += 50) {
      engine.tick(50);
    }
    expect(engine.isShiftPaused()).toBe(false);
    expect(engine.active).not.toBeNull();
  });

  it('detects a 5-line PENTATRIS using the exotic I5 Titan Bar', () => {
    const engine = new TurnTrisEngine({
      startLevel: 7,
      gravityShiftEnabled: false,
      exoticPiecesEnabled: true,
      rng: makeSeededRng(7),
    });
    engine.start();
    engine.drainEvents();

    for (let r = TOTAL_ROWS - 5; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS - 1; c++) {
        engine.board[r][c] = {
          pieceId: 'L',
          color: '#fb923c',
          highlight: '#fed7aa',
          shadow: '#c2410c',
          isExotic: false,
        };
      }
    }

    // I5 rotation 1 occupies column x+2 = 9 across 5 rows
    engine.active = {
      id: 'I5',
      x: 7,
      y: BUFFER_ROWS,
      rotation: 1,
      lastActionWasRotate: false,
      lastKickIndex: 0,
    };
    engine.hardDrop();
    const events = engine.drainEvents();
    const clear = events.find((e) => e.type === 'line_clear');
    expect(clear).toBeDefined();
    if (clear && clear.type === 'line_clear') {
      expect(clear.count).toBe(5);
      expect(clear.label).toBe('PENTATRIS!!');
      expect(clear.exoticCells).toBe(5);
      expect(clear.allClear).toBe(true);
    }
    expect(engine.stats.pentatrises).toBe(1);
  });

  it('supports Hold once per drop and resets after locking', () => {
    const engine = new TurnTrisEngine({ rng: makeSeededRng(99) });
    engine.start();
    const firstId = engine.active!.id;
    const secondId = engine.nextQueue[0];

    expect(engine.hold()).toBe(true);
    expect(engine.holdPiece).toBe(firstId);
    expect(engine.active!.id).toBe(secondId);

    // Second hold before lock is rejected
    expect(engine.hold()).toBe(false);

    engine.hardDrop();
    // After lock, hold is available again
    expect(engine.hold()).toBe(true);
  });
});
