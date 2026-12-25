import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { createScoreboardHandler } from './app';
import { ScoreboardStore } from './db';

const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? '3010');
const DB_PATH = resolve(process.env.DB_PATH ?? './data/turntris.db');
const IP_SALT = process.env.IP_SALT;

mkdirSync(dirname(DB_PATH), { recursive: true });

const store = new ScoreboardStore(DB_PATH);
const handler = createScoreboardHandler({
  store,
  ipSalt: IP_SALT,
  enforceWallClock: true,
  rateLimitEnabled: true,
});

const server = createServer((req, res) => {
  void handler(req, res);
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

server.listen(PORT, HOST, () => {
  console.log(`TurnTris Scoreboard API listening on http://${HOST}:${PORT} (db=${DB_PATH})`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}, shutting down TurnTris Scoreboard API...`);
  server.close(() => {
    store.close();
    process.exit(0);
  });
  setTimeout(() => {
    store.close();
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
