import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { TorxtrisEngine } from '../src/game/engine';
import {
  applyReplayAction,
  createSeededRng,
  FIXED_STEP_MS,
  REPLAY_ACTION,
  type ReplayActionCode,
  type ReplayInputTuple,
} from '../src/game/replay';
import { createScoreboardHandler } from './app';
import { ScoreboardStore, WEEKLY_WINDOW_MS } from './db';

function simulateRankedRun(seed: number, variant = 0): {
  inputs: ReplayInputTuple[];
  finalTick: number;
  expectedScore: number;
} {
  const engine = new TorxtrisEngine({
    startLevel: 1,
    gravityShiftEnabled: true,
    exoticPiecesEnabled: true,
    rng: createSeededRng(seed),
  });
  engine.start();

  const inputs: ReplayInputTuple[] = [];
  let tick = 0;
  const patterns: ReplayActionCode[][] = [
    [REPLAY_ACTION.HARD_DROP],
    [REPLAY_ACTION.MOVE_LEFT, REPLAY_ACTION.ROTATE_CW, REPLAY_ACTION.HARD_DROP],
    [REPLAY_ACTION.MOVE_RIGHT, REPLAY_ACTION.SOFT_DROP, REPLAY_ACTION.HARD_DROP],
  ];
  const pat = patterns[variant % patterns.length];
  let idx = 0;

  while (engine.status === 'playing' && tick < 2000) {
    if (tick % 2 === 0) {
      const code = pat[idx % pat.length];
      idx += 1;
      applyReplayAction(engine, code);
      inputs.push([tick, code]);
      if (engine.status !== 'playing') break;
    }
    engine.tick(FIXED_STEP_MS, false);
    tick += 1;
  }

  return { inputs, finalTick: tick, expectedScore: engine.stats.score };
}

async function startTestServer(options: { now?: () => number; enforceWallClock?: boolean } = {}) {
  const store = new ScoreboardStore(':memory:');
  const handler = createScoreboardHandler({
    store,
    ipSalt: 'test-salt',
    enforceWallClock: options.enforceWallClock ?? true,
    rateLimitEnabled: false,
    now: options.now,
  });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, store, baseUrl: `http://127.0.0.1:${port}` };
}

describe('Scoreboard API integration', () => {
  const openServers: Array<{ server: Server; store: ScoreboardStore }> = [];

  afterEach(async () => {
    while (openServers.length > 0) {
      const item = openServers.pop()!;
      await new Promise<void>((resolve) => item.server.close(() => resolve()));
      item.store.close();
    }
  });

  it('issues a seeded run, verifies deterministic replay, allows multiple entries, and supports All-Time vs Weekly', async () => {
    let clock = 1_766_600_000_000;
    const srv = await startTestServer({ now: () => clock, enforceWallClock: true });
    openServers.push(srv);

    // Health check
    const healthRes = await fetch(`${srv.baseUrl}/tt/api/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true, db: 'ok' });

    // Run 1 (submitted 10 days earlier -> appears in All-Time, NOT Weekly)
    const run1 = (await (await fetch(`${srv.baseUrl}/tt/api/runs`, { method: 'POST' })).json()) as {
      runId: string;
      seed: number;
    };
    const sim1 = simulateRankedRun(run1.seed, 1);
    clock += sim1.finalTick * FIXED_STEP_MS + 1000;

    // Profane handle rejected WITHOUT consuming the run!
    const badHandleRes = await fetch(`${srv.baseUrl}/tt/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: run1.runId,
        handle: 'sh1thead',
        clientId: 'player-uuid-1111',
        finalTick: sim1.finalTick,
        inputs: sim1.inputs,
      }),
    });
    expect(badHandleRes.status).toBe(400);

    // Resubmit same run with clean handle -> succeeds!
    const submit1Res = await fetch(`${srv.baseUrl}/tt/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: run1.runId,
        handle: 'Toly_Pro',
        clientId: 'player-uuid-1111',
        finalTick: sim1.finalTick,
        inputs: sim1.inputs,
      }),
    });
    expect(submit1Res.status).toBe(201);
    const saved1 = (await submit1Res.json()) as {
      entry: { score: number; handle: string };
      rankAllTime: number;
      totalAllTime: number;
    };
    expect(saved1.entry.score).toBe(sim1.expectedScore);
    expect(saved1.entry.handle).toBe('Toly_Pro');
    expect(saved1.rankAllTime).toBe(1);

    // Double-submit of same runId -> 409 Conflict!
    const dupRes = await fetch(`${srv.baseUrl}/tt/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: run1.runId,
        handle: 'Toly_Pro',
        clientId: 'player-uuid-1111',
        finalTick: sim1.finalTick,
        inputs: sim1.inputs,
      }),
    });
    expect(dupRes.status).toBe(409);

    // Advance clock 10 days -> submit a 2nd entry from the SAME player (multiple entries allowed!)
    clock += WEEKLY_WINDOW_MS + 3 * 86_400_000;
    const run2 = (await (await fetch(`${srv.baseUrl}/tt/api/runs`, { method: 'POST' })).json()) as {
      runId: string;
      seed: number;
    };
    const sim2 = simulateRankedRun(run2.seed, 2);
    clock += sim2.finalTick * FIXED_STEP_MS + 1000;

    const submit2Res = await fetch(`${srv.baseUrl}/tt/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: run2.runId,
        handle: 'Toly_Pro',
        clientId: 'player-uuid-1111',
        finalTick: sim2.finalTick,
        inputs: sim2.inputs,
      }),
    });
    expect(submit2Res.status).toBe(201);

    // All-Time has both entries; Weekly has only the recent entry!
    const allRes = (await (await fetch(`${srv.baseUrl}/tt/api/scores?period=all`)).json()) as {
      total: number;
      entries: Array<{ score: number }>;
    };
    expect(allRes.total).toBe(2);
    expect(allRes.entries).toHaveLength(2);
    expect(allRes.entries[0].score).toBeGreaterThanOrEqual(allRes.entries[1].score);

    const weekRes = (await (await fetch(`${srv.baseUrl}/tt/api/scores?period=week`)).json()) as {
      total: number;
      entries: Array<{ score: number }>;
    };
    expect(weekRes.total).toBe(1);
    expect(weekRes.entries[0].score).toBe(sim2.expectedScore);
  });

  it('rejects speedhacked replays submitted faster than elapsed wall-clock time', async () => {
    let clock = 1_766_700_000_000;
    const srv = await startTestServer({ now: () => clock, enforceWallClock: true });
    openServers.push(srv);

    const run = (await (await fetch(`${srv.baseUrl}/tt/api/runs`, { method: 'POST' })).json()) as {
      runId: string;
      seed: number;
    };
    const sim = simulateRankedRun(run.seed, 0);
    // Artificially pad finalTick to a 30-second game (1875 ticks) by delaying first inputs? No: check if sim took > 4s, else create slow run
    const slowInputs: ReplayInputTuple[] = [];
    const engine = new TorxtrisEngine({
      startLevel: 1,
      gravityShiftEnabled: true,
      exoticPiecesEnabled: true,
      rng: createSeededRng(run.seed),
    });
    engine.start();
    let t = 0;
    while (engine.status === 'playing' && t < 3000) {
      if (t >= 600 && t % 5 === 0) {
        applyReplayAction(engine, REPLAY_ACTION.HARD_DROP);
        slowInputs.push([t, REPLAY_ACTION.HARD_DROP]);
        if (engine.status !== 'playing') break;
      }
      engine.tick(FIXED_STEP_MS, false);
      t += 1;
    }
    expect(t * FIXED_STEP_MS).toBeGreaterThan(8000);

    // Do NOT advance wall clock -> submitting a >8s game in 0ms must be rejected!
    const res = await fetch(`${srv.baseUrl}/tt/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: run.runId,
        handle: 'SpeedBot',
        clientId: 'bot-uuid-9999',
        finalTick: t,
        inputs: slowInputs,
      }),
    });
    expect(res.status).toBe(400);
    const err = (await res.json()) as { error: string };
    expect(err.error).toContain('elapsed real time');
    expect(sim.expectedScore).toBeGreaterThan(0);
  });
});
