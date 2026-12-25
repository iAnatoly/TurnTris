import { TurnTrisEngine } from './engine';
import type { GameAction, RunStats } from './types';

/** Exact integer simulation step (62.5 Hz) for zero floating-point drift across JS engines. */
export const FIXED_STEP_MS = 16;

export const MAX_REPLAY_INPUTS = 30_000;
export const MAX_REPLAY_TICKS = 225_000; // 60 minutes at 16ms/tick
export const MAX_ACTIONS_PER_TICK = 12;

export const REPLAY_ACTION = {
  MOVE_LEFT: 0,
  MOVE_RIGHT: 1,
  ROTATE_CW: 2,
  ROTATE_CCW: 3,
  ROTATE_180: 4,
  SOFT_DROP: 5,
  HARD_DROP: 6,
  HOLD: 7,
} as const;

export type ReplayActionCode = (typeof REPLAY_ACTION)[keyof typeof REPLAY_ACTION];

export type ReplayInputTuple = readonly [tick: number, action: ReplayActionCode];

export interface ReplayVerificationResult {
  valid: boolean;
  reason?: string;
  stats?: RunStats;
  durationMs?: number;
}

/**
 * Deterministic Mulberry32 PRNG using exact 32-bit integer arithmetic.
 * Produces identical sequences across browser V8, Node.js, Safari, and Firefox.
 */
export function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gameActionToReplayCode(action: GameAction): ReplayActionCode {
  switch (action) {
    case 'MOVE_BOARD_LEFT':
      return REPLAY_ACTION.MOVE_LEFT;
    case 'MOVE_BOARD_RIGHT':
      return REPLAY_ACTION.MOVE_RIGHT;
    case 'ROTATE_CW':
      return REPLAY_ACTION.ROTATE_CW;
    case 'ROTATE_CCW':
      return REPLAY_ACTION.ROTATE_CCW;
    case 'ROTATE_180':
      return REPLAY_ACTION.ROTATE_180;
    case 'SOFT_DROP':
      return REPLAY_ACTION.SOFT_DROP;
    case 'HARD_DROP':
      return REPLAY_ACTION.HARD_DROP;
    case 'HOLD':
      return REPLAY_ACTION.HOLD;
  }
}

export function applyReplayAction(engine: TurnTrisEngine, code: ReplayActionCode): boolean {
  switch (code) {
    case REPLAY_ACTION.MOVE_LEFT:
      return engine.moveLateral(-1);
    case REPLAY_ACTION.MOVE_RIGHT:
      return engine.moveLateral(1);
    case REPLAY_ACTION.ROTATE_CW:
      return engine.rotate(1);
    case REPLAY_ACTION.ROTATE_CCW:
      return engine.rotate(-1);
    case REPLAY_ACTION.ROTATE_180:
      return engine.rotate(2);
    case REPLAY_ACTION.SOFT_DROP:
      return engine.softDropStep();
    case REPLAY_ACTION.HARD_DROP:
      return engine.hardDrop();
    case REPLAY_ACTION.HOLD:
      return engine.hold();
    default:
      return false;
  }
}

/**
 * Deterministically replays a ranked TurnTris run (Level 1, Gravity Shifts ON, Exotic Pieces ON)
 * from the server-issued seed and client input log, returning authoritative verified stats.
 */
export function verifyRankedReplay(
  seed: number,
  inputs: unknown,
  finalTick: unknown,
): ReplayVerificationResult {
  if (!Number.isInteger(seed) || seed <= 0 || seed > 0xffffffff) {
    return { valid: false, reason: 'Invalid run seed.' };
  }
  if (
    typeof finalTick !== 'number' ||
    !Number.isInteger(finalTick) ||
    finalTick < 0 ||
    finalTick > MAX_REPLAY_TICKS
  ) {
    return { valid: false, reason: 'Invalid replay length.' };
  }
  if (!Array.isArray(inputs) || inputs.length > MAX_REPLAY_INPUTS) {
    return { valid: false, reason: 'Invalid or oversized input log.' };
  }

  // Validate input tuple structure, monotonicity, and per-tick action cap
  let prevTick = 0;
  let sameTickCount = 0;
  const validated: ReplayInputTuple[] = new Array(inputs.length);

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    if (!Array.isArray(item) || item.length !== 2) {
      return { valid: false, reason: 'Malformed replay input tuple.' };
    }
    const [tick, code] = item;
    if (
      typeof tick !== 'number' ||
      !Number.isInteger(tick) ||
      tick < prevTick ||
      tick > finalTick
    ) {
      return { valid: false, reason: 'Non-monotonic or out-of-range replay tick.' };
    }
    if (typeof code !== 'number' || !Number.isInteger(code) || code < 0 || code > 7) {
      return { valid: false, reason: 'Unknown replay action code.' };
    }

    if (tick === prevTick && i > 0) {
      sameTickCount += 1;
      if (sameTickCount > MAX_ACTIONS_PER_TICK) {
        return { valid: false, reason: 'Excessive actions on a single tick.' };
      }
    } else {
      prevTick = tick;
      sameTickCount = 1;
    }

    validated[i] = [tick, code as ReplayActionCode];
  }

  const engine = new TurnTrisEngine({
    startLevel: 1,
    gravityShiftEnabled: true,
    exoticPiecesEnabled: true,
    rng: createSeededRng(seed),
  });
  engine.start();
  engine.drainEvents();

  let inputIdx = 0;
  let completedTicks = 0;
  const isOver = () => engine.status === 'gameover';

  for (let t = 0; t <= finalTick; t++) {
    while (inputIdx < validated.length && validated[inputIdx][0] === t) {
      applyReplayAction(engine, validated[inputIdx][1]);
      engine.drainEvents();
      inputIdx += 1;
      if (isOver()) break;
    }
    if (isOver()) {
      completedTicks = t;
      break;
    }
    if (t < finalTick) {
      engine.tick(FIXED_STEP_MS, false);
      engine.drainEvents();
      completedTicks = t + 1;
      if (isOver()) {
        break;
      }
    }
  }

  if (!isOver()) {
    return { valid: false, reason: 'Replay did not reach game over.' };
  }
  if (engine.stats.score <= 0) {
    return { valid: false, reason: 'Score must be greater than zero.' };
  }

  return {
    valid: true,
    stats: { ...engine.stats },
    durationMs: completedTicks * FIXED_STEP_MS,
  };
}
