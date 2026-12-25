import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { validateHandle } from '../src/game/handle';
import { verifyRankedReplay } from '../src/game/replay';
import type { ScoreboardStore, ScorePeriod } from './db';

const MAX_BODY_BYTES = 192 * 1024; // 192 KB
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AppOptions {
  store: ScoreboardStore;
  ipSalt?: string;
  enforceWallClock?: boolean;
  rateLimitEnabled?: boolean;
  now?: () => number;
}

class SlidingRateLimiter {
  private buckets = new Map<string, number[]>();

  allow(key: string, maxRequests: number, windowMs: number, nowMs: number): boolean {
    const existing = this.buckets.get(key) ?? [];
    const cutoff = nowMs - windowMs;
    const recent = existing.filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    this.buckets.set(key, recent);

    if (this.buckets.size > 4000) {
      for (const [k, list] of this.buckets) {
        if (list.length === 0 || list[list.length - 1] <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }
    return true;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

class BodyTooLargeError extends Error {}
class InvalidJsonError extends Error {}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        reject(new BodyTooLargeError());
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (total === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new InvalidJsonError());
      }
    });

    req.on('error', (err) => reject(err));
  });
}

function normalizePath(pathname: string): string {
  if (pathname.startsWith('/tt/api/')) return pathname.slice('/tt/api'.length);
  if (pathname === '/tt/api') return '/';
  if (pathname.startsWith('/api/')) return pathname.slice('/api'.length);
  if (pathname === '/api') return '/';
  return pathname;
}

function extractClientIp(req: IncomingMessage): string {
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.trim();
  }
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export function createScoreboardHandler(options: AppOptions) {
  const store = options.store;
  const ipSalt = options.ipSalt ?? randomBytes(16).toString('hex');
  const enforceWallClock = options.enforceWallClock ?? true;
  const rateLimitEnabled = options.rateLimitEnabled ?? true;
  const now = options.now ?? (() => Date.now());
  const limiter = new SlidingRateLimiter();

  const hashIp = (ip: string): string =>
    createHash('sha256').update(`${ipSalt}:${ip}`).digest('hex').slice(0, 32);

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? 'GET';
    const rawUrl = req.url ?? '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    const route = normalizePath(parsedUrl.pathname);
    const nowMs = now();
    const ipHash = hashIp(extractClientIp(req));

    try {
      // GET /health
      if (method === 'GET' && route === '/health') {
        const ok = store.healthCheck();
        sendJson(res, ok ? 200 : 503, { ok, db: ok ? 'ok' : 'error' });
        return;
      }

      // GET /scores?period=all|week&limit=25
      if (method === 'GET' && route === '/scores') {
        if (rateLimitEnabled && !limiter.allow(`get:${ipHash}`, 60, 60_000, nowMs)) {
          sendJson(res, 429, { error: 'Too many requests. Please slow down.' });
          return;
        }
        const periodParam = parsedUrl.searchParams.get('period');
        const period: ScorePeriod = periodParam === 'week' ? 'week' : 'all';
        const limitRaw = Number(parsedUrl.searchParams.get('limit') ?? '25');
        const limit = Number.isFinite(limitRaw) ? limitRaw : 25;

        const data = store.listScores(period, limit, nowMs);
        sendJson(res, 200, data);
        return;
      }

      // POST /runs — issue a seeded ranked run session
      if (method === 'POST' && route === '/runs') {
        if (rateLimitEnabled && !limiter.allow(`run:${ipHash}`, 25, 60_000, nowMs)) {
          sendJson(res, 429, { error: 'Too many ranked starts. Try again shortly.' });
          return;
        }
        const run = store.createRun(ipHash, nowMs);
        sendJson(res, 201, {
          runId: run.runId,
          seed: run.seed,
          expiresAt: new Date(run.expiresAt).toISOString(),
        });
        return;
      }

      // POST /scores — deterministically verify replay and record score
      if (method === 'POST' && route === '/scores') {
        if (rateLimitEnabled && !limiter.allow(`submit:${ipHash}`, 12, 60_000, nowMs)) {
          sendJson(res, 429, { error: 'Too many submissions. Please wait a minute.' });
          return;
        }
        const contentType = req.headers['content-type'] ?? '';
        if (!contentType.toLowerCase().includes('application/json')) {
          sendJson(res, 415, { error: 'Content-Type must be application/json.' });
          return;
        }

        const body = await readJsonBody(req);
        if (typeof body !== 'object' || body === null || Array.isArray(body)) {
          sendJson(res, 400, { error: 'Request body must be a JSON object.' });
          return;
        }

        const payload = body as Record<string, unknown>;
        const runId = typeof payload.runId === 'string' ? payload.runId.trim() : '';
        if (!UUID_RE.test(runId)) {
          sendJson(res, 400, { error: 'Invalid runId.' });
          return;
        }

        const clientId = typeof payload.clientId === 'string' ? payload.clientId.trim() : '';
        if (!CLIENT_ID_RE.test(clientId)) {
          sendJson(res, 400, { error: 'Invalid clientId.' });
          return;
        }

        // Validate handle BEFORE touching/consuming run so player can fix handle typos/profanity
        const handleCheck = validateHandle(payload.handle);
        if (!handleCheck.valid) {
          sendJson(res, 400, { error: handleCheck.error ?? 'Invalid handle.' });
          return;
        }

        const run = store.getRun(runId);
        if (!run) {
          sendJson(res, 404, { error: 'Ranked run session not found.' });
          return;
        }
        if (run.consumedAt !== null) {
          sendJson(res, 409, { error: 'This run has already been submitted.' });
          return;
        }
        if (nowMs > run.expiresAt) {
          sendJson(res, 410, { error: 'This ranked run session has expired.' });
          return;
        }

        const replay = verifyRankedReplay(run.seed, payload.inputs, payload.finalTick);
        if (!replay.valid || !replay.stats || replay.durationMs === undefined) {
          sendJson(res, 400, { error: replay.reason ?? 'Replay verification failed.' });
          return;
        }

        if (enforceWallClock) {
          const wallElapsedMs = nowMs - run.issuedAt;
          const minRequiredWallMs = Math.floor(replay.durationMs * 0.85) - 3000;
          if (wallElapsedMs < minRequiredWallMs) {
            sendJson(res, 400, {
              error: 'Run duration does not match elapsed real time.',
            });
            return;
          }
        }

        const saved = store.submitVerifiedScore({
          runId,
          handle: handleCheck.normalized,
          clientId,
          stats: replay.stats,
          durationMs: replay.durationMs,
          nowMs,
        });

        if (!saved) {
          sendJson(res, 409, { error: 'This run was already submitted or expired.' });
          return;
        }

        sendJson(res, 201, saved);
        return;
      }

      sendJson(res, 404, { error: 'Not found.' });
    } catch (err) {
      if (err instanceof BodyTooLargeError) {
        sendJson(res, 413, { error: 'Replay payload exceeds maximum size.' });
        return;
      }
      if (err instanceof InvalidJsonError) {
        sendJson(res, 400, { error: 'Malformed JSON body.' });
        return;
      }
      console.error('TurnTris API error:', err);
      sendJson(res, 500, { error: 'Internal server error.' });
    }
  };
}
