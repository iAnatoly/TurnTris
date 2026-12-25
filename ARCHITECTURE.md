# Torxtris (`TT`) — Architecture & Design Decisions

## 1. System Overview

Torxtris pairs a **deterministic client-side TypeScript game engine** with a **zero-dependency Node.js + SQLite scoreboard API** that imports the exact same engine code (`src/game/`) to replay and verify every submitted Ranked run server-side.

```mermaid
flowchart TB
    subgraph CLIENT["Browser Client (Vite + React 19 + Canvas 2D)"]
        INPUT["Keyboard (WASD+ / Arrows+ / Touch)<br/>Fixed 16ms Timestep Loop"]
        ENGINE_C["Shared Pure Engine (src/game/)<br/>TorxtrisEngine + Mulberry32 PRNG<br/>Replay Input Recorder [tick, action]"]
        OUT["ArenaRenderer (640×640 Canvas)<br/>SoundEngine (Web Audio + Compressor)<br/>React HUD + ScoreboardModal"]
        LS["localStorage<br/>Sanitized Settings, Handle, Local Bests"]
    end

    subgraph CLOUD["ora-srv (Ubuntu 24.04 ARM64 / toly.dev)"]
        NGINX["Nginx (:443 TLS + 'self' CSP)<br/>/tt/ Static SPA + /tt/api/ Rate-Limited Proxy"]
        API["torxtris-api.service (Node 22, 127.0.0.1:3010)<br/>Zero-dep esbuild bundle (server.mjs)<br/>Replays inputs through shared TorxtrisEngine"]
        DB[("SQLite WAL<br/>/var/lib/torxtris/scores.db<br/>runs + scores tables")]
        BKP["Daily Backup Timer<br/>ora-srv-backup.sh (sqlite3.backup)"]
    end

    INPUT --> ENGINE_C --> OUT
    LS <--> OUT
    CLIENT <-->|"POST /tt/api/runs (seed)<br/>POST /tt/api/scores (replay)<br/>GET /tt/api/scores?period=all|week"| NGINX
    NGINX --> API
    API <--> DB
    DB -.-> BKP
```

## 2. Module Layout

```text
src/
├── main.tsx                    # Self-hosted @fontsource Latin imports + ErrorBoundary mount
├── App.tsx                     # Fixed 16ms simulation loop, replay recorder, input & HUD orchestration
├── styles.css                  # Responsive dark-observatory theme, reduced-motion, touch CSS
├── api/
│   └── scoreboard.ts           # Typed /tt/api/* client + clientId/handle persistence + timeout fallback
├── game/                       # Pure, DOM-free deterministic simulation (shared by client & server!)
│   ├── types.ts                # Core domain types, events, settings, run stats
│   ├── pieces.ts               # 16 polyomino specs, precomputed rotations, SRS + exotic kicks
│   ├── gravity.ts              # 4-way gravity themes, shift transitions, screen↔board mapping
│   ├── bag.ts                  # 7-bag classic shuffle + low-prob exotic cooldown/debut pool
│   ├── replay.ts               # Mulberry32 PRNG, 16ms fixed-step action codes, verifyRankedReplay()
│   ├── handle.ts               # 2–16 char handle validator + leetspeak-aware profanity filter
│   ├── settings.ts             # Presets, strict localStorage schema validation & sanitization
│   ├── engine.ts               # TorxtrisEngine state machine, physics, lock delay, scoring
│   ├── engine.test.ts          # Engine, kicks, lock-delay, T-spin, and storage Vitest suite
│   └── replay.test.ts          # Deterministic replay & handle/profanity Vitest suite
├── render/
│   └── canvasRenderer.ts       # High-DPI Canvas 2D rotating arena, spring easing, VFX
├── audio/
│   └── synth.ts                # Zero-asset Web Audio synthesizer with compressor & lifecycle
└── components/
    ├── ErrorBoundary.tsx       # Fatal error fallback with Reload & Reset Saved Data
    ├── GravityCompass.tsx      # Rotating cardinal dial + live role-mapped WASD+ keycaps
    ├── ExoticCodex.tsx         # 3×3 exotic unlock grid & live spawn probability badge
    ├── PiecePreview.tsx        # Auto-scaled SVG preview synced with active gravity angle
    ├── Overlays.tsx            # Start, Pause, Game Over (+ ranked submit), and Shift banners
    ├── ScoreboardModal.tsx     # Accessible All-Time / Weekly (7d) / Local leaderboard dialog
    ├── SettingsModal.tsx       # Accessible focus-trapped dialog, presets, conflict-swap rebinding
    └── TouchControls.tsx       # Pointer-hold mobile/tablet D-pad + action pad

server/
├── index.ts                    # HTTP server entrypoint (127.0.0.1:3010, SIGTERM/SIGINT shutdown)
├── app.ts                      # Router, IP-hashed sliding rate limits, body caps, replay & wall-clock checks
├── db.ts                       # Built-in node:sqlite (WAL) store, atomic run consumption, rankings
└── server.test.ts              # End-to-end HTTP integration tests (replay, profanity, speedhack, periods)
```

## 3. Coordinate Transform Mathematics

The engine operates internally in canonical board coordinates:
- `x ∈ [0, 9]` perpendicular to gravity
- `y ∈ [0, 23]` along gravity (`y = 0..3` spawn buffer, `y = 4..23` visible well, `y = 23` floor)

When gravity shifts to `gravityDir ∈ {DOWN: 0°, LEFT: 90°, UP: 180°, RIGHT: 270°}` (clockwise canvas rotation angle `θ`):

$$
\begin{pmatrix} v_x^{\text{screen}} \\ v_y^{\text{screen}} \end{pmatrix}
=
\begin{pmatrix} \cos\theta & -\sin\theta \\ \sin\theta & \cos\theta \end{pmatrix}
\begin{pmatrix} v_x^{\text{board}} \\ v_y^{\text{board}} \end{pmatrix}
$$

Because this is a proper 2D rotation ($\det = +1$, no reflection), clockwise (`E`) and counter-clockwise (`Q`) rotations preserve screen-space handedness across all 4 gravity orientations, while `mapScreenDirToBoardAction()` inverts the rotation for screen-aligned `WASD+` controls.

## 4. Deterministic Replay Verification Protocol

1. **Session Start (`POST /tt/api/runs`):** When a player starts a Ranked game (`Start Level = 1`, `Gravity Shifts = ON`, `Exotic Pieces = ON`), the backend generates a single-use `runId` (UUID), a cryptographic uint32 `seed`, and a 4-hour expiration window, persisting the row in SQLite `runs`.
2. **Fixed-Step Recording:** The client seeds `TorxtrisEngine` with Mulberry32 (`createSeededRng(seed)`) and steps the simulation in exact integer `FIXED_STEP_MS = 16` ms ticks (62.5 Hz). Every applied player action — discrete keypresses, DAS/ARR repeats, soft-drop hold steps, and touch holds — is applied at the start of its tick via `applyReplayAction(engine, code)` and appended as `[tick, actionCode]` (`0..7`).
3. **Server Verification (`POST /tt/api/scores`):**
   - Validates `handle` (2–16 chars, `[A-Za-z0-9 _-]`, leetspeak-aware profanity filter) *before* consuming the run so typos or filtered handles can be corrected without losing the run.
   - Verifies monotonic ticks, per-tick action cap (`<= 12`), total input cap (`<= 30,000`), and max duration (`<= 60 min`).
   - Replays the input stream through `TorxtrisEngine` from `run.seed` to `finalTick`, asserting the run reaches `status === 'gameover'` with `score > 0`.
   - Enforces a wall-clock anti-speedhack check (`now - run.issuedAt >= durationMs * 0.85 - 3000`) while allowing arbitrary pause durations.
   - Atomically marks `runs.consumed_at` inside a `BEGIN IMMEDIATE` SQLite transaction (preventing duplicate submissions), inserts the authoritative server-computed stats into `scores`, and returns exact All-Time and rolling 7-day Weekly ranks.

## 5. SQLite Schema (`/var/lib/torxtris/scores.db`)

- **`runs`**: `(id PRIMARY KEY, seed, issued_at, expires_at, consumed_at, client_ip_hash)` — single-use ranked sessions with periodic cleanup of expired unconsumed runs. Raw client IPs are never stored (only a salted SHA-256 prefix).
- **`scores`**: `(id PRIMARY KEY, run_id UNIQUE REFERENCES runs(id), handle, client_id, score, level, lines, gravity_shifts, exotics_placed, max_combo, tetrises, pentatrises, t_spins, duration_ms, created_at)` — indexed on `(score DESC, created_at ASC)` for All-Time queries and `(created_at DESC, score DESC)` for rolling 7-day Weekly queries.

## 6. Architectural Decision Records (ADRs)

### ADR-1: Rotating 10×20 Well Inside a Fixed Square Arena (`640×640`)
Keep classic 10×20 proportions (`CELL_SIZE = 25`, playfield `250×500`, half-diagonal `279.5px < 300px` orbital ring) and rotate the well cleanly through `0°/90°/180°/270°` so level-up gravity shifts never cause unfair instant top-outs or viewport reflow.

### ADR-2: Deepest-Occupied-Row Lock Delay (`lowestRow`)
Track `lowestRow` as the deepest occupied board cell (`y + max(cy)`) and reset `lockResets` / `lockAccMs` only on strictly deeper descent, neutralizing flat-floor 180° flip and ledge step-off infinite stalling while preserving fair reset replenishment.

### ADR-3: 7-Bag Classic Core + Cooldown-Gated Exotic Polyomino Pool
Combine a strict Fisher-Yates 7-bag classic shuffle with an exotic injection layer unlocking 1 figure per level (`L2..L10`), capped at `24%` total chance, enforcing a 2-classic cooldown, preventing consecutive duplicate exotics, and boosting newly unlocked pieces across their first 3 exotic draws.

### ADR-4: Self-Hosted Fonts & Strict `'self'`-Only CSP on `toly.dev/tt/`
Bundle Latin subsets of `@fontsource/space-grotesk` and `@fontsource/jetbrains-mono` into `/tt/assets/` with `Cache-Control: public, max-age=31536000, immutable`, keep HTML `no-cache, must-revalidate`, and enforce a `'self'`-only CSP (`connect-src 'self'` for `/tt/api/*`).

### ADR-5: Zero-Dependency Single-File Node 22 + Built-in `node:sqlite` Backend
Bundle `server/index.ts` and shared `src/game/` modules via `esbuild` into a single `dist-server/server.mjs` (~58 KB) running on Node 22 LTS built-in `node:sqlite` (`WAL` mode) under a sandboxed `torxtris-api.service` systemd unit (`127.0.0.1:3010`, `MemoryMax=256M`). Eliminates ARM64 native addon compilation, keeps `node_modules` off the server, and integrates directly into `ora-srv-backup.sh` via online `sqlite3.backup()`.

### ADR-6: Exact Integer Fixed Timestep (`16ms`) for Bit-Exact Client/Server Replay
Using `FIXED_STEP_MS = 16` (exact integer arithmetic) instead of floating-point `16.6667ms` guarantees zero rounding drift between browser and server V8 across arbitrarily long games, while recording only applied actions keeps replay payloads compact (~2–15 KB).

### ADR-7: Procedural Web Audio Synth with Master Dynamics Compression & Defensive Persistence
Route all oscillators through `masterGain -> DynamicsCompressorNode -> ctx.destination`, guard all Web Audio and `localStorage` paths defensively (`sanitizeSettings`, `sanitizeHighScores`), and wrap the app in an `ErrorBoundary` with Reload and Reset Saved Data recovery actions.
