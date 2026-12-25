import { randomInt, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { RunStats } from '../src/game/types';

export const RUN_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours (accommodates paused runs)
export const WEEKLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // rolling 7 days

export interface RunRecord {
  id: string;
  seed: number;
  issuedAt: number;
  expiresAt: number;
  consumedAt: number | null;
  clientIpHash: string;
}

export interface GlobalScoreEntry {
  id: string;
  handle: string;
  clientId: string;
  score: number;
  level: number;
  lines: number;
  gravityShifts: number;
  exoticsPlaced: number;
  maxCombo: number;
  tetrises: number;
  pentatrises: number;
  tSpins: number;
  durationMs: number;
  createdAt: string;
}

export interface SubmitScoreInput {
  runId: string;
  handle: string;
  clientId: string;
  stats: RunStats;
  durationMs: number;
  nowMs?: number;
}

export interface SubmitScoreResult {
  entry: GlobalScoreEntry;
  rankAllTime: number;
  totalAllTime: number;
  rankWeekly: number;
  totalWeekly: number;
}

export type ScorePeriod = 'all' | 'week';

export interface ScoreListResult {
  period: ScorePeriod;
  total: number;
  entries: GlobalScoreEntry[];
}

export class ScoreboardStore {
  private db: DatabaseSync;
  private opsSinceCleanup = 0;

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        seed INTEGER NOT NULL,
        issued_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        consumed_at INTEGER,
        client_ip_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS scores (
        id TEXT PRIMARY KEY,
        run_id TEXT UNIQUE NOT NULL REFERENCES runs(id),
        handle TEXT NOT NULL,
        client_id TEXT NOT NULL,
        score INTEGER NOT NULL,
        level INTEGER NOT NULL,
        lines INTEGER NOT NULL,
        gravity_shifts INTEGER NOT NULL,
        exotics_placed INTEGER NOT NULL,
        max_combo INTEGER NOT NULL,
        tetrises INTEGER NOT NULL,
        pentatrises INTEGER NOT NULL,
        t_spins INTEGER NOT NULL,
        duration_ms INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_scores_alltime ON scores (score DESC, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_scores_weekly ON scores (created_at DESC, score DESC);
      CREATE INDEX IF NOT EXISTS idx_runs_expires ON runs (expires_at);
    `);
  }

  healthCheck(): boolean {
    const row = this.db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  }

  close(): void {
    this.db.close();
  }

  private maybeCleanupExpiredRuns(nowMs: number): void {
    this.opsSinceCleanup += 1;
    if (this.opsSinceCleanup < 25) return;
    this.opsSinceCleanup = 0;
    this.db
      .prepare('DELETE FROM runs WHERE consumed_at IS NULL AND expires_at < ?')
      .run(nowMs);
  }

  createRun(clientIpHash: string, nowMs = Date.now()): {
    runId: string;
    seed: number;
    issuedAt: number;
    expiresAt: number;
  } {
    this.maybeCleanupExpiredRuns(nowMs);
    const runId = randomUUID();
    const seed = randomInt(1, 0xffffffff);
    const expiresAt = nowMs + RUN_TTL_MS;

    this.db
      .prepare(
        'INSERT INTO runs (id, seed, issued_at, expires_at, consumed_at, client_ip_hash) VALUES (?, ?, ?, ?, NULL, ?)',
      )
      .run(runId, seed, nowMs, expiresAt, clientIpHash);

    return { runId, seed, issuedAt: nowMs, expiresAt };
  }

  getRun(runId: string): RunRecord | null {
    const row = this.db
      .prepare(
        'SELECT id, seed, issued_at, expires_at, consumed_at, client_ip_hash FROM runs WHERE id = ?',
      )
      .get(runId) as
      | {
          id: string;
          seed: number;
          issued_at: number;
          expires_at: number;
          consumed_at: number | null;
          client_ip_hash: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      seed: row.seed,
      issuedAt: row.issued_at,
      expiresAt: row.expires_at,
      consumedAt: row.consumed_at,
      clientIpHash: row.client_ip_hash,
    };
  }

  submitVerifiedScore(input: SubmitScoreInput): SubmitScoreResult | null {
    const nowMs = input.nowMs ?? Date.now();
    const scoreId = randomUUID();
    const weekStart = nowMs - WEEKLY_WINDOW_MS;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const consumed = this.db
        .prepare(
          'UPDATE runs SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL AND expires_at >= ?',
        )
        .run(nowMs, input.runId, nowMs);

      if (consumed.changes !== 1) {
        this.db.exec('ROLLBACK');
        return null;
      }

      this.db
        .prepare(
          `INSERT INTO scores (
            id, run_id, handle, client_id, score, level, lines,
            gravity_shifts, exotics_placed, max_combo, tetrises,
            pentatrises, t_spins, duration_ms, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          scoreId,
          input.runId,
          input.handle,
          input.clientId,
          input.stats.score,
          input.stats.level,
          input.stats.lines,
          input.stats.gravityShifts,
          input.stats.exoticsPlaced,
          Math.max(0, input.stats.maxCombo),
          input.stats.tetrises,
          input.stats.pentatrises,
          input.stats.tSpins,
          Math.max(0, Math.floor(input.durationMs)),
          nowMs,
        );

      const rankAllRow = this.db
        .prepare(
          'SELECT COUNT(*) AS better FROM scores WHERE score > ? OR (score = ? AND created_at < ?)',
        )
        .get(input.stats.score, input.stats.score, nowMs) as { better: number };

      const totalAllRow = this.db
        .prepare('SELECT COUNT(*) AS total FROM scores')
        .get() as { total: number };

      const rankWeekRow = this.db
        .prepare(
          'SELECT COUNT(*) AS better FROM scores WHERE created_at >= ? AND (score > ? OR (score = ? AND created_at < ?))',
        )
        .get(weekStart, input.stats.score, input.stats.score, nowMs) as { better: number };

      const totalWeekRow = this.db
        .prepare('SELECT COUNT(*) AS total FROM scores WHERE created_at >= ?')
        .get(weekStart) as { total: number };

      this.db.exec('COMMIT');

      const entry: GlobalScoreEntry = {
        id: scoreId,
        handle: input.handle,
        clientId: input.clientId,
        score: input.stats.score,
        level: input.stats.level,
        lines: input.stats.lines,
        gravityShifts: input.stats.gravityShifts,
        exoticsPlaced: input.stats.exoticsPlaced,
        maxCombo: Math.max(0, input.stats.maxCombo),
        tetrises: input.stats.tetrises,
        pentatrises: input.stats.pentatrises,
        tSpins: input.stats.tSpins,
        durationMs: Math.max(0, Math.floor(input.durationMs)),
        createdAt: new Date(nowMs).toISOString(),
      };

      return {
        entry,
        rankAllTime: Number(rankAllRow.better) + 1,
        totalAllTime: Number(totalAllRow.total),
        rankWeekly: Number(rankWeekRow.better) + 1,
        totalWeekly: Number(totalWeekRow.total),
      };
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback error if transaction already closed
      }
      throw err;
    }
  }

  listScores(period: ScorePeriod, limit = 25, nowMs = Date.now()): ScoreListResult {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const weekStart = nowMs - WEEKLY_WINDOW_MS;

    type ScoreRow = {
      id: string;
      handle: string;
      client_id: string;
      score: number;
      level: number;
      lines: number;
      gravity_shifts: number;
      exotics_placed: number;
      max_combo: number;
      tetrises: number;
      pentatrises: number;
      t_spins: number;
      duration_ms: number;
      created_at: number;
    };

    const rows = (
      period === 'week'
        ? this.db
            .prepare(
              `SELECT id, handle, client_id, score, level, lines, gravity_shifts, exotics_placed,
                      max_combo, tetrises, pentatrises, t_spins, duration_ms, created_at
               FROM scores
               WHERE created_at >= ?
               ORDER BY score DESC, created_at ASC
               LIMIT ?`,
            )
            .all(weekStart, safeLimit)
        : this.db
            .prepare(
              `SELECT id, handle, client_id, score, level, lines, gravity_shifts, exotics_placed,
                      max_combo, tetrises, pentatrises, t_spins, duration_ms, created_at
               FROM scores
               ORDER BY score DESC, created_at ASC
               LIMIT ?`,
            )
            .all(safeLimit)
    ) as ScoreRow[];

    const totalRow = (
      period === 'week'
        ? this.db.prepare('SELECT COUNT(*) AS total FROM scores WHERE created_at >= ?').get(weekStart)
        : this.db.prepare('SELECT COUNT(*) AS total FROM scores').get()
    ) as { total: number };

    return {
      period,
      total: Number(totalRow.total),
      entries: rows.map((r) => ({
        id: r.id,
        handle: r.handle,
        clientId: r.client_id,
        score: r.score,
        level: r.level,
        lines: r.lines,
        gravityShifts: r.gravity_shifts,
        exoticsPlaced: r.exotics_placed,
        maxCombo: r.max_combo,
        tetrises: r.tetrises,
        pentatrises: r.pentatrises,
        tSpins: r.t_spins,
        durationMs: r.duration_ms,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    };
  }
}
