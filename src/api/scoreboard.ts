import type { ReplayInputTuple } from '../game/replay';
import type { GameSettings } from '../game/types';

export type ScorePeriod = 'all' | 'week';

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

export interface ScoreListResponse {
  period: ScorePeriod;
  total: number;
  entries: GlobalScoreEntry[];
}

export interface RankedRunSession {
  runId: string;
  seed: number;
  expiresAt: string;
}

export interface SubmitScoreResponse {
  entry: GlobalScoreEntry;
  rankAllTime: number;
  totalAllTime: number;
  rankWeekly: number;
  totalWeekly: number;
}

const API_BASE = '/tt/api';
const CLIENT_ID_KEY = 'torxtris.clientId.v1';
const LEGACY_CLIENT_ID_KEY = 'turntris.clientId.v1';
const HANDLE_KEY = 'torxtris.handle.v1';
const LEGACY_HANDLE_KEY = 'turntris.handle.v1';

export function isRankedEligible(settings: GameSettings): boolean {
  return (
    settings.startLevel === 1 &&
    settings.gravityShiftEnabled &&
    settings.exoticPiecesEnabled
  );
}

export function getOrCreateClientId(): string {
  if (typeof window === 'undefined') return 'local-client-id';
  try {
    const existing =
      window.localStorage.getItem(CLIENT_ID_KEY) ??
      window.localStorage.getItem(LEGACY_CLIENT_ID_KEY);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) {
      window.localStorage.setItem(CLIENT_ID_KEY, existing);
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `tt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `tt-${Date.now().toString(36)}`;
  }
}

export function loadSavedHandle(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      window.localStorage.getItem(HANDLE_KEY) ??
      window.localStorage.getItem(LEGACY_HANDLE_KEY) ??
      ''
    );
  } catch {
    return '';
  }
}

export function saveHandle(handle: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HANDLE_KEY, handle);
  } catch {
    // Ignore storage quota errors
  }
}

export async function startRankedRun(timeoutMs = 2000): Promise<RankedRunSession | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}/runs`, {
      method: 'POST',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RankedRunSession>;
    if (
      typeof data.runId === 'string' &&
      typeof data.seed === 'number' &&
      Number.isInteger(data.seed) &&
      typeof data.expiresAt === 'string'
    ) {
      return { runId: data.runId, seed: data.seed, expiresAt: data.expiresAt };
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function submitRankedScore(payload: {
  runId: string;
  handle: string;
  clientId: string;
  finalTick: number;
  inputs: ReplayInputTuple[];
}): Promise<{ ok: true; data: SubmitScoreResponse } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API_BASE}/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = (await res.json().catch(() => ({}))) as Partial<SubmitScoreResponse> & {
      error?: string;
    };
    if (!res.ok) {
      return { ok: false, error: body.error ?? `Submission failed (HTTP ${res.status}).` };
    }
    return { ok: true, data: body as SubmitScoreResponse };
  } catch {
    return { ok: false, error: 'Could not reach the scoreboard server. Check your connection.' };
  }
}

export async function fetchGlobalScores(
  period: ScorePeriod,
  limit = 25,
): Promise<{ ok: true; data: ScoreListResponse } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API_BASE}/scores?period=${period}&limit=${limit}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return { ok: false, error: `Scoreboard unavailable (HTTP ${res.status}).` };
    }
    const data = (await res.json()) as ScoreListResponse;
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Scoreboard server is unreachable right now.' };
  }
}
