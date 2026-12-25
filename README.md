# Torxtris (`TT`)

**Gravity-shifting Tetris for the web** — built with TypeScript, React 19, HTML5 Canvas 2D, procedural Web Audio, precision Torx-bolted hardware visuals, and a deterministic replay-verified Node.js + SQLite global scoreboard.

Play live: **[https://toly.dev/tt/](https://toly.dev/tt/)**

## What Makes Torxtris Different

1. **90° & 180° Gravity Shifts on Level-Up**
   - Every **8 lines**, you advance a level and the fall direction rotates **90° clockwise**, **90° counter-clockwise**, or flips **180°** (`↓ SOUTH`, `← WEST`, `↑ NORTH`, `→ EAST`).
   - The 10×20 well rotates smoothly inside a fixed square gyroscopic arena so classic Tetris proportions stay intact without unfair mid-air collisions or layout jumps.
   - Screen-aligned **`WASD+` controls** automatically remap to match your eyes, backed by a live **Gravity Compass & dynamic keycap map** on the HUD.

2. **Complex Low-Probability Exotic Polyominoes**
   - **Level 1** starts with the classic 7-bag tetrominoes (`I, O, T, S, Z, J, L`).
   - **Levels 2–10** progressively unlock 9 rare 5-cell pentominoes and a 6-cell hexomino with crystalline faceted visuals, bonus line-clear points, and an anti-streak cooldown (never back-to-back exotic spawns; total spawn rate ramps from `6%` at L2 to a `24%` cap at L10+):

| Unlock | ID | Name | Cells | Tactical Twist |
| :---: | :---: | :--- | :---: | :--- |
| L2 | `P` | **Thumb** | 5 | Heavy 2×2 spur that seals asymmetric ledges |
| L3 | `U` | **Bridge** | 5 | Cradle that spans 1-cell spires |
| L4 | `X` | **Cross** | 5 | Symmetric star — brutal without a notch |
| L5 | `W` | **Staircase** | 5 | Diagonal cascade for terraced stacks |
| L6 | `T5` | **Long Tau** | 5 | Deep anchor that plugs 2-deep shafts |
| L7 | `I5` | **Titan Bar** | 5 | 5-long mega rod capable of a **5-line PENTATRIS!** |
| L8 | `F` | **Valkyrie** | 5 | Chiral puzzle pentomino with jagged reach |
| L9 | `Z5` | **Lightning** | 5 | Extended 3-column bolt |
| L10 | `H6` | **Trident** | 6 | Boss 6-cell hexomino with twin prongs & stem |

3. **Deterministic Replay-Verified Global Scoreboard**
   - **Ranked Eligibility:** Requires **Start Level 1**, **Gravity Shifts ON**, and **Exotic Pieces ON** (custom modes remain saved locally).
   - **Zero-Trust Verification:** Starting a Ranked run fetches a server-issued RNG seed; during play the client runs on a fixed `16ms` integer timestep and records compact `[tick, action]` tuples. On submission, the backend replays the exact input stream through the shared `TorxtrisEngine` and checks real wall-clock duration to compute the authoritative score.
   - **Arcade Leaderboard:** 2–16 character arcade handles with leetspeak-aware profanity filtering, multiple entries per player allowed, and **All-Time** + **Weekly (rolling 7d)** tabs alongside local personal bests.

4. **Modern Guideline+ Feel**
   - 7-bag classic randomizer, SRS wall kicks + extended exotic kicks, T-Spin detection (Mini / Full), Back-to-Back 1.5× bonuses, Combo counter, Perfect Clear bonus, 5-piece Next queue, Hold slot, Ghost piece, tunable DAS / ARR / Soft Drop Factor, procedural Web Audio synth with dynamics compression, `prefers-reduced-motion` support, and mobile touch controls with hold-to-repeat.

## Default Controls (`WASD+ Spatial`)

| Action | Key | Notes |
| :--- | :---: | :--- |
| Move & Soft Drop | `W` `A` `S` `D` | Automatically follows active gravity direction on screen (Arrow keys also work as fallback) |
| Opposite-of-Gravity Key | *(auto)* | Defaults to **Rotate CW** (configurable in Settings to **Hard Drop** or **Disabled**) |
| Rotate CCW / CW / 180° | `Q` / `E` / `F` | Screen-consistent across all 4 gravity orientations |
| Hard Drop | `Space` | Instant drop + luminous trail & impact thump |
| Hold Piece | `Shift` (or `C`) | Swap once per drop |
| Pause / Resume | `P` or `Esc` | Auto-pauses if tab loses visibility |
| Restart | `Shift+R` (in game) / `R` (paused) | Guarded in active play to avoid accidental hits next to `E` |

Presets (`WASD+ Spatial`, `WASD+ Board`, `Arrows+ Spatial`) and full key rebinding with automatic conflict swap are available via the Settings gear icon.

## Development

Requirements: **Node.js >= 22** (uses built-in `node:sqlite`)

```bash
npm install
npm run server     # Start local Scoreboard API on http://127.0.0.1:3010 (proxied by Vite at /tt/api)
npm run dev        # Start local dev server at http://127.0.0.1:5174/
npm test           # Run Vitest suite (engine, deterministic replay, profanity, API integration)
npm run typecheck  # Strict TypeScript check (client + server)
npm run build      # Typecheck + production frontend (/tt/) + single-file backend bundle (dist-server/server.mjs)
npm run preview    # Preview production bundle locally at /tt/
```

## Deployment

Frontend assets (`dist/`) and the self-contained zero-dependency backend bundle (`dist-server/server.mjs`) deploy independently:

```bash
DEPLOY_TARGET=user@host:/var/www/toly.dev/tt/ npm run deploy
```

## Architecture

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** for the full system architecture, deterministic replay verification protocol, SQLite schema, coordinate transform math, and Architectural Decision Records (ADRs).

## License

[MIT](./LICENSE)
