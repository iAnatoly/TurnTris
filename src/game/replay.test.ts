import { describe, expect, it } from 'vitest';
import { TurnTrisEngine } from './engine';
import { containsProfanity, validateHandle } from './handle';
import {
  applyReplayAction,
  createSeededRng,
  FIXED_STEP_MS,
  REPLAY_ACTION,
  type ReplayActionCode,
  type ReplayInputTuple,
  verifyRankedReplay,
} from './replay';

describe('Deterministic replay verification', () => {
  it('reproduces identical stats for a full played game ending in game over', () => {
    const seed = 987654321;
    const clientEngine = new TurnTrisEngine({
      startLevel: 1,
      gravityShiftEnabled: true,
      exoticPiecesEnabled: true,
      rng: createSeededRng(seed),
    });
    clientEngine.start();

    const inputs: ReplayInputTuple[] = [];
    let tick = 0;

    // Play a deterministic sequence of moves, rotations, holds, soft drops, and hard drops until game over
    const script: ReplayActionCode[] = [
      REPLAY_ACTION.MOVE_LEFT,
      REPLAY_ACTION.ROTATE_CW,
      REPLAY_ACTION.SOFT_DROP,
      REPLAY_ACTION.HARD_DROP,
      REPLAY_ACTION.HOLD,
      REPLAY_ACTION.MOVE_RIGHT,
      REPLAY_ACTION.ROTATE_CCW,
      REPLAY_ACTION.HARD_DROP,
      REPLAY_ACTION.ROTATE_180,
      REPLAY_ACTION.HARD_DROP,
    ];

    let stepIdx = 0;
    while (clientEngine.status === 'playing' && tick < 2000) {
      if (tick % 3 === 0) {
        const action = script[stepIdx % script.length];
        stepIdx += 1;
        applyReplayAction(clientEngine, action);
        inputs.push([tick, action]);
        if (clientEngine.status !== 'playing') break;
      }
      clientEngine.tick(FIXED_STEP_MS, false);
      tick += 1;
    }

    expect(clientEngine.status).toBe('gameover');
    expect(clientEngine.stats.score).toBeGreaterThan(0);

    const verified = verifyRankedReplay(seed, inputs, tick);
    expect(verified.valid).toBe(true);
    expect(verified.stats).toEqual(clientEngine.stats);
  });

  it('rejects incomplete replays, non-monotonic ticks, unknown action codes, and tick spam', () => {
    const seed = 42;
    expect(verifyRankedReplay(seed, [[0, REPLAY_ACTION.HARD_DROP]], 5).valid).toBe(false);
    expect(
      verifyRankedReplay(
        seed,
        [
          [5, REPLAY_ACTION.MOVE_LEFT],
          [3, REPLAY_ACTION.MOVE_RIGHT],
        ],
        10,
      ).valid,
    ).toBe(false);
    expect(verifyRankedReplay(seed, [[0, 99]], 10).valid).toBe(false);

    // Spam >12 actions on tick 0
    const spam = Array.from({ length: 15 }, () => [0, REPLAY_ACTION.MOVE_LEFT]);
    expect(verifyRankedReplay(seed, spam, 10).valid).toBe(false);
  });
});

describe('Arcade handle validation & profanity filter', () => {
  it('accepts clean 2-16 character arcade handles including benign words', () => {
    for (const h of ['TT', 'Toly_99', 'Titan Bar', 'Classic-Pro', 'Compass', 'Ace 42', 'GrassHopper']) {
      const res = validateHandle(h);
      expect(res.valid).toBe(true);
    }
  });

  it('rejects invalid lengths, invalid characters, profanity, and leetspeak evasions', () => {
    expect(validateHandle('A').valid).toBe(false);
    expect(validateHandle('ThisHandleIsWayTooLong').valid).toBe(false);
    expect(validateHandle('bad<script>').valid).toBe(false);

    for (const bad of ['fuck', 'F_U_C_K', 'sh1thead', 'f4gg0t', 'b1tch99', 'a$$hole', 'fuuuuck', 'ass']) {
      expect(containsProfanity(bad)).toBe(true);
      expect(validateHandle(bad).valid).toBe(false);
    }
  });
});
