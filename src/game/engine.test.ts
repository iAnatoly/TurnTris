import { describe, expect, it } from 'vitest';
import { getExoticSpawnChance, PieceBag } from './bag';
import {
  BOARD_COLS,
  BUFFER_ROWS,
  LINES_PER_LEVEL,
  LOCK_DELAY_MS,
  MAX_LOCK_RESETS,
  SHIFT_PAUSE_MS,
  TOTAL_ROWS,
  TorxtrisEngine,
} from './engine';
import { applyGravityShift, GRAVITY_THEMES, mapScreenDirToBoardAction } from './gravity';
import {
  CLASSIC_PIECE_IDS,
  EXOTIC_PIECE_IDS,
  getExoticUnlockedAtLevel,
  getUnlockedExotics,
  PIECES,
} from './pieces';
import {
  DEFAULT_SETTINGS,
  formatKeyCode,
  sanitizeHighScores,
  sanitizeSettings,
} from './settings';
import type { BoardCell, GravityDir, PieceId, ScreenDirection } from './types';

function makeSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeCell(pieceId: PieceId = 'J'): BoardCell {
  const def = PIECES[pieceId];
  return {
    pieceId,
    color: def.color,
    highlight: def.highlight,
    shadow: def.shadow,
    isExotic: def.isExotic,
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

describe('PieceBag exotic spawn & 7-bag guarantees', () => {
  it('guarantees complete 7-bag permutations when exotics are disabled or on level 1', () => {
    const bag = new PieceBag(makeSeededRng(42));
    expect(getExoticSpawnChance(1, true)).toBe(0);
    expect(getExoticSpawnChance(8, false)).toBe(0);

    for (let round = 0; round < 10; round++) {
      const seen = new Set<PieceId>();
      for (let i = 0; i < 7; i++) {
        const id = bag.draw(1, true);
        expect(PIECES[id].isExotic).toBe(false);
        seen.add(id);
      }
      expect(seen.size).toBe(7);
    }
  });

  it('enforces exact 2-classic cooldown spacing and prevents back-to-back duplicate exotics', () => {
    const bag = new PieceBag(makeSeededRng(101));
    let classicsSinceExotic = 99;
    let lastExotic: PieceId | null = null;
    let exoticCount = 0;
    const sampleSize = 600;

    for (let i = 0; i < sampleSize; i++) {
      const id = bag.draw(6, true);
      if (PIECES[id].isExotic) {
        expect(classicsSinceExotic).toBeGreaterThanOrEqual(2);
        expect(id).not.toBe(lastExotic);
        expect(PIECES[id].unlockLevel).toBeLessThanOrEqual(6);
        lastExotic = id;
        classicsSinceExotic = 0;
        exoticCount += 1;
      } else {
        classicsSinceExotic += 1;
      }
    }

    const observedRate = exoticCount / sampleSize;
    expect(observedRate).toBeGreaterThan(0.05);
    expect(observedRate).toBeLessThan(0.22);
  });

  it('preserves debut boost across classic draws until exotic draws occur', () => {
    // Low-valued RNG triggers exotic on first eligible draw after cooldown
    const bag = new PieceBag(() => 0.01);
    bag.notifyUnlock('U');
    // Draw at level 1 (no exotic draws happen -> debut boost must not expire)
    for (let i = 0; i < 15; i++) {
      expect(PIECES[bag.draw(1, true)].isExotic).toBe(false);
    }
    // Now at level 3 with low RNG, exotic draw happens cleanly
    const drawn = bag.draw(3, true);
    expect(PIECES[drawn].isExotic).toBe(true);
  });
});

describe('Wall kicks, boundaries, and no-op rotations', () => {
  it('rejects negative y coordinates in canPlace()', () => {
    const engine = new TorxtrisEngine({ rng: makeSeededRng(1) });
    engine.start();
    expect(engine.canPlace('T', 4, -1, 0)).toBe(false);
    expect(engine.canPlace('I5', 3, -3, 0)).toBe(false);
    expect(engine.canPlace('I5', 3, -2, 0)).toBe(true); // cy=2 -> by=0 (valid top buffer row)
  });

  it('kicks P pentomino cleanly against both right and left walls without 2-cell teleportation', () => {
    const engine = new TorxtrisEngine({ rng: makeSeededRng(2) });
    engine.start();

    // Right wall: state 0 occupies cols 8,9 at x=8; CCW (0->3) should kick [-1, 0] -> x=7 (hugging col 9)
    engine.active = {
      id: 'P',
      x: 8,
      y: 12,
      rotation: 0,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    expect(engine.rotate(-1)).toBe(true);
    expect(engine.active.rotation).toBe(3);
    expect(engine.active.x).toBe(7);

    // Left wall: state 2 occupies cols 0,1 at x=-1; CCW (2->1) should kick [1, 0] -> x=0 (hugging col 0)
    engine.active = {
      id: 'P',
      x: -1,
      y: 12,
      rotation: 2,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    expect(engine.rotate(-1)).toBe(true);
    expect(engine.active.rotation).toBe(1);
    expect(engine.active.x).toBe(0);
  });

  it('kicks I5 Titan Bar diagonally into a wall-side Pentatris well', () => {
    const engine = new TorxtrisEngine({ rng: makeSeededRng(3) });
    engine.start();

    // 1-row stack across cols 1..9 leaving col 0 open, plus ceiling block above cols 1..4
    for (let c = 1; c < BOARD_COLS; c++) {
      engine.board[TOTAL_ROWS - 1][c] = makeCell('L');
    }
    for (let c = 1; c <= 4; c++) {
      engine.board[19][c] = makeCell('J');
    }

    // Horizontal I5 resting at x=0, y=20 (cells at row 22, cols 0..4); only [-2, -1] fits col 0
    engine.active = {
      id: 'I5',
      x: 0,
      y: 20,
      rotation: 0,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    expect(engine.rotate(1)).toBe(true);
    expect(engine.active.rotation).toBe(1);
    expect(engine.active.x).toBe(-2); // vertical cells occupy col 0
    expect(engine.active.y).toBe(19); // kicked up 1 to clear floor
  });

  it('rejects no-op rotations on O, X, and 180° flips on I5 and Z5', () => {
    const engine = new TorxtrisEngine({ rng: makeSeededRng(4) });
    engine.start();
    engine.drainEvents();

    for (const id of ['O', 'X'] as const) {
      engine.active = {
        id,
        x: 4,
        y: 10,
        rotation: 0,
        lastActionWasRotate: false,
        lastKickIndex: 0,
        lastKickWasSrsFinal: false,
      };
      expect(engine.rotate(1)).toBe(false);
      expect(engine.rotate(-1)).toBe(false);
      expect(engine.rotate(2)).toBe(false);
    }

    for (const id of ['I5', 'Z5'] as const) {
      engine.active = {
        id,
        x: 3,
        y: 10,
        rotation: 0,
        lastActionWasRotate: false,
        lastKickIndex: 0,
        lastKickWasSrsFinal: false,
      };
      expect(engine.rotate(2)).toBe(false);
      expect(engine.rotate(1)).toBe(true);
    }
  });
});

describe('Lock delay & anti-stall protection', () => {
  it('locks piece after LOCK_DELAY_MS and prevents flat-floor 180° stall after 15 resets', () => {
    const engine = new TorxtrisEngine({ rng: makeSeededRng(10) });
    engine.start();
    engine.drainEvents();

    // Place T in state 2 resting on the floor (y=21, cells on rows 22-23)
    engine.active = {
      id: 'T',
      x: 4,
      y: TOTAL_ROWS - 3,
      rotation: 2,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    engine.tick(10); // detect ground state
    expect(engine.getLockProgress()).toBeGreaterThan(0);

    // Exhaust all 15 lock resets by shifting left/right
    for (let i = 0; i < MAX_LOCK_RESETS; i++) {
      engine.tick(100);
      engine.moveLateral(i % 2 === 0 ? -1 : 1);
    }

    // Wait 400ms on the floor (4×100ms ticks), then attempt flat-floor 180° flip stall (2 -> 0 -> 2)
    for (let t = 0; t < 4; t++) engine.tick(100);
    const progressBeforeFlip = engine.getLockProgress();
    expect(progressBeforeFlip).toBeGreaterThanOrEqual(0.75);

    engine.rotate(2); // 2 -> 0 (lifted off floor temporarily)
    engine.rotate(2); // 0 -> 2 (back on floor)
    // Lock progress must NOT have been wiped back to 0!
    expect(engine.getLockProgress()).toBeGreaterThanOrEqual(progressBeforeFlip);

    // Next 120ms (2×60ms) must lock the piece
    engine.tick(60);
    engine.tick(60);
    const events = engine.drainEvents();
    expect(events.some((e) => e.type === 'lock')).toBe(true);
  });

  it('refreshes lock resets when piece drops to a strictly deeper row', () => {
    const engine = new TorxtrisEngine({ rng: makeSeededRng(11) });
    engine.start();

    // Build a ledge at row 16 across cols 0..5, leaving cols 6..9 open down to floor
    for (let c = 0; c <= 5; c++) {
      engine.board[16][c] = makeCell('J');
    }

    // Place O resting on the ledge at y=14 (cells on rows 14..15)
    engine.active = {
      id: 'O',
      x: 2,
      y: 14,
      rotation: 0,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    engine.tick(10);
    for (let i = 0; i < MAX_LOCK_RESETS; i++) {
      engine.moveLateral(i % 2 === 0 ? 1 : -1);
    }
    // Slide off the ledge to col 6 and soft-drop deeper into row 17+
    engine.moveLateral(1);
    engine.moveLateral(1);
    engine.moveLateral(1);
    engine.moveLateral(1);
    expect(engine.softDropStep()).toBe(true);
    expect(engine.softDropStep()).toBe(true);
    // Once at the floor, piece has fresh lock resets again
    while (engine.softDropStep()) {
      // drop to floor
    }
    engine.tick(LOCK_DELAY_MS - 100);
    expect(engine.moveLateral(1)).toBe(true);
    expect(engine.getLockProgress()).toBe(0);
  });
});

describe('T-Spin, B2B, Combo, Level-Up, Game Over, and Hold', () => {
  it('scores a Full T-Spin Double and does NOT falsely promote 180° flip kick-4 to Full T-Spin', () => {
    const engine = new TorxtrisEngine({ gravityShiftEnabled: false, rng: makeSeededRng(20) });
    engine.start();
    engine.drainEvents();

    // Classic T-Spin Double overhang in bottom 3 rows
    for (let r = TOTAL_ROWS - 2; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        if (r === TOTAL_ROWS - 1 && c === 4) continue;
        if (r === TOTAL_ROWS - 2 && (c === 3 || c === 4 || c === 5)) continue;
        engine.board[r][c] = makeCell('J');
      }
    }
    engine.board[TOTAL_ROWS - 3][5] = makeCell('J'); // overhang corner

    // Rotate T CW from state 1 (pointing right) into state 2 (pointing down) in the slot
    engine.active = {
      id: 'T',
      x: 3,
      y: TOTAL_ROWS - 3,
      rotation: 1,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    expect(engine.rotate(1)).toBe(true);
    engine.hardDrop();

    const events = engine.drainEvents();
    const clear = events.find((e) => e.type === 'line_clear');
    expect(clear).toBeDefined();
    if (clear && clear.type === 'line_clear') {
      expect(clear.label).toBe('T-SPIN DOUBLE!');
      expect(clear.count).toBe(2);
    }
    expect(engine.stats.tSpins).toBe(1);

    // Verify 180° flip kick-4 ([0,1]) is scored as MINI (not promoted to FULL)
    const eng2 = new TorxtrisEngine({ gravityShiftEnabled: false, rng: makeSeededRng(21) });
    eng2.start();
    eng2.drainEvents();
    // Target state 0 at (4, 22) occupies (5,22), (4,23), (5,23), (6,23) -> resting on floor (distance=0)
    // Block [0,0], [0,-1], [1,0], [-1,0] kicks so 180° flip (2 -> 0) from (4,21) uses index 4 ([0, 1])
    eng2.board[21][5] = makeCell('J'); // blocks [0,0] and [0,-1]
    eng2.board[21][6] = makeCell('J'); // blocks [1,0]
    eng2.board[21][4] = makeCell('J'); // blocks [-1,0]
    // Floor below row 23 provides both back corners (4,24) and (6,24); add 1 front corner (4,22) -> 3 corners, only 1 front!
    eng2.board[22][4] = makeCell('J');
    eng2.active = {
      id: 'T',
      x: 4,
      y: 21,
      rotation: 2,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    expect(eng2.rotate(2)).toBe(true);
    expect(eng2.active.y).toBe(22);
    expect(eng2.active.lastKickIndex).toBe(4);
    expect(eng2.active.lastKickWasSrsFinal).toBe(false);
    eng2.hardDrop();
    const ev2 = eng2.drainEvents().find((e) => e.type === 'line_clear');
    expect(ev2?.type === 'line_clear' && ev2.label).toBe('T-SPIN MINI');
  });

  it('tracks Back-to-Back 1.5x bonus, level-up at 8 lines, gravity shift, and exotic P unlock', () => {
    const engine = new TorxtrisEngine({
      startLevel: 1,
      gravityShiftEnabled: true,
      exoticPiecesEnabled: true,
      rng: makeSeededRng(12345),
    });
    engine.start();
    engine.drainEvents();

    const fillRows = (count: number) => {
      for (let r = TOTAL_ROWS - count; r < TOTAL_ROWS; r++) {
        for (let c = 0; c < BOARD_COLS - 1; c++) {
          engine.board[r][c] = makeCell('J');
        }
      }
    };

    fillRows(4);
    engine.active = {
      id: 'I',
      x: 7,
      y: BUFFER_ROWS,
      rotation: 1,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    engine.hardDrop();
    let events = engine.drainEvents();
    const firstClear = events.find((e) => e.type === 'line_clear');
    expect(firstClear?.type === 'line_clear' && firstClear.label).toBe('TETRIS!');
    expect(firstClear?.type === 'line_clear' && firstClear.b2b).toBe(false);

    fillRows(4);
    engine.active = {
      id: 'I',
      x: 7,
      y: BUFFER_ROWS,
      rotation: 1,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    engine.hardDrop();
    events = engine.drainEvents();

    const secondClear = events.find((e) => e.type === 'line_clear');
    expect(secondClear?.type === 'line_clear' && secondClear.b2b).toBe(true);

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

    for (let t = 0; t < SHIFT_PAUSE_MS + 100; t += 50) {
      engine.tick(50);
    }
    expect(engine.isShiftPaused()).toBe(false);
    expect(engine.active).not.toBeNull();
  });

  it('detects a 5-line PENTATRIS + Perfect Clear + Exotic bonus with I5', () => {
    const engine = new TorxtrisEngine({
      startLevel: 7,
      gravityShiftEnabled: false,
      exoticPiecesEnabled: true,
      rng: makeSeededRng(7),
    });
    engine.start();
    engine.drainEvents();

    for (let r = TOTAL_ROWS - 5; r < TOTAL_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS - 1; c++) {
        engine.board[r][c] = makeCell('L');
      }
    }

    engine.active = {
      id: 'I5',
      x: 7,
      y: BUFFER_ROWS,
      rotation: 1,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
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

  it('triggers game over on Block-Out and detects danger in BUFFER_ROWS', () => {
    const engine = new TorxtrisEngine({ rng: makeSeededRng(33) });
    engine.start();
    engine.drainEvents();

    // Put a settled block in BUFFER_ROWS (y = 2)
    engine.board[2][4] = makeCell('T');
    expect(engine.getDangerLevel()).toBe(1);

    // Block spawn zone completely
    for (let r = 0; r <= BUFFER_ROWS + 1; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        engine.board[r][c] = makeCell('O');
      }
    }
    engine.active = {
      id: 'O',
      x: 4,
      y: 0,
      rotation: 0,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    engine.hardDrop();
    expect(engine.status).toBe('gameover');
    expect(engine.drainEvents().some((e) => e.type === 'game_over')).toBe(true);
  });

  it('supports Hold once per drop and does not re-emit exotic_spawn when swapping out of Hold', () => {
    const engine = new TorxtrisEngine({ startLevel: 4, rng: makeSeededRng(99) });
    engine.start();
    engine.active = {
      id: 'X',
      x: 3,
      y: BUFFER_ROWS,
      rotation: 0,
      lastActionWasRotate: false,
      lastKickIndex: 0,
      lastKickWasSrsFinal: false,
    };
    engine.drainEvents();

    expect(engine.hold()).toBe(true);
    expect(engine.holdPiece).toBe('X');
    expect(engine.hold()).toBe(false);

    engine.hardDrop();
    engine.drainEvents();

    // Swap X back out of hold -> must NOT emit exotic_spawn again
    expect(engine.hold()).toBe(true);
    expect(engine.active?.id).toBe('X');
    const events = engine.drainEvents();
    expect(events.some((e) => e.type === 'exotic_spawn')).toBe(false);
  });

  it('ignores negative and NaN dtMs cleanly in tick()', () => {
    const engine = new TorxtrisEngine({ startLevel: Number.NaN, rng: makeSeededRng(5) });
    engine.start();
    expect(engine.stats.level).toBe(1);
    engine.tick(-50);
    engine.tick(Number.NaN);
    expect(engine.stats.elapsedMs).toBe(0);
  });
});

describe('Storage sanitization & resilience', () => {
  it('sanitizes corrupt settings JSON without crashing or producing NaN', () => {
    const clean = sanitizeSettings({
      preset: 'invalid_preset',
      oppositeKeyMode: 123,
      bindings: { hold: null, up: 42, left: 'KeyJ' },
      dasMs: Number.NaN,
      arrMs: -999,
      softDropFactor: 9999,
      volume: 'loud',
      startLevel: null,
      ghostPiece: 'yes',
    });

    expect(clean.preset).toBe(DEFAULT_SETTINGS.preset);
    expect(clean.oppositeKeyMode).toBe(DEFAULT_SETTINGS.oppositeKeyMode);
    expect(clean.bindings.hold).toBe(DEFAULT_SETTINGS.bindings.hold);
    expect(clean.bindings.up).toBe(DEFAULT_SETTINGS.bindings.up);
    expect(clean.bindings.left).toBe('KeyJ');
    expect(clean.dasMs).toBe(DEFAULT_SETTINGS.dasMs);
    expect(clean.arrMs).toBe(10);
    expect(clean.softDropFactor).toBe(30);
    expect(clean.volume).toBe(DEFAULT_SETTINGS.volume);
    expect(clean.startLevel).toBe(1);
    expect(clean.ghostPiece).toBe(true);

    // String bindings must not spread characters
    const fromStringBindings = sanitizeSettings({ bindings: 'corrupt' });
    expect(fromStringBindings.bindings).toEqual(DEFAULT_SETTINGS.bindings);
    expect(formatKeyCode(null)).toBe('?');
    expect(formatKeyCode(123)).toBe('?');
  });

  it('sanitizes corrupt high-score arrays and sorts descending', () => {
    const cleaned = sanitizeHighScores([
      null,
      {},
      { score: 'bad', level: 2, lines: 10 },
      { score: 0, level: 1, lines: 0 },
      { id: 'a', score: 400, level: 2, lines: 8, gravityShifts: 1, exoticsPlaced: 0, dateIso: '2026-12-24T00:00:00Z' },
      { id: 'b', score: 1200, level: 3, lines: 16, gravityShifts: 2, exoticsPlaced: 3, dateIso: '2026-12-24T00:01:00Z' },
    ]);

    expect(cleaned).toHaveLength(2);
    expect(cleaned[0].score).toBe(1200);
    expect(cleaned[1].score).toBe(400);
  });
});
