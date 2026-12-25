# TurnTris (`TT`) — Architecture & Design Decisions

## 1. System Overview

TurnTris is a client-side TypeScript web game engineered with a strict separation between **deterministic game simulation**, **high-DPI Canvas rendering**, **procedural Web Audio synthesis**, and **React HUD / input orchestration**. The pure game engine has zero DOM, React, Canvas, or Web Audio dependencies, making all physics, rotation math, gravity transforms, and scoring rules 100% unit-testable in Node via Vitest.

```mermaid
flowchart TB
    subgraph INPUT["Input & Persistence"]
        KB["Keyboard (WASD+ / Arrows+ / Custom)<br/>Frame-accurate DAS / ARR"]
        TOUCH["Touch Controls<br/>Pointer-hold repeat"]
        LS["localStorage<br/>Sanitized Settings & High Scores"]
    end

    subgraph ENGINE["Pure TypeScript Engine (src/game/)"]
        GRAV["gravity.ts<br/>Screen ↔ Board Transforms"]
        PIECES["pieces.ts<br/>7 Classic + 9 Exotic Polyominoes<br/>SRS & Extended Wall Kicks"]
        BAG["bag.ts<br/>7-Bag + Exotic Cooldown Pool"]
        CORE["engine.ts (TurnTrisEngine)<br/>Grid, Lock Delay, T-Spin, Scoring, Level-Up"]
    end

    subgraph OUTPUT["Presentation & Audio (60fps RAF)"]
        CANVAS["canvasRenderer.ts (ArenaRenderer)<br/>Rotating 640×640 Gyroscopic Arena<br/>Particles, Drop Beams, Callouts"]
        AUDIO["synth.ts (SoundEngine)<br/>Web Audio Synth → Master Gain → Compressor"]
        UI["React HUD & Modals<br/>GravityCompass, ExoticCodex,<br/>Overlays, SettingsModal, ErrorBoundary"]
    end

    KB & TOUCH --> GRAV --> CORE
    LS <--> UI
    PIECES & BAG --> CORE
    CORE -->|"Typed GameEvent queue"| CANVAS & AUDIO & UI
```

## 2. Module Layout

```text
src/
├── main.tsx                    # Self-hosted @fontsource imports + ErrorBoundary mount
├── App.tsx                     # 60fps RAF loop, DAS/ARR input controller, HUD composition
├── styles.css                  # Responsive dark-observatory theme, reduced-motion, touch CSS
├── game/                       # Pure, DOM-free deterministic simulation
│   ├── types.ts                # Core domain types, events, settings, run stats
│   ├── pieces.ts               # 16 polyomino specs, precomputed rotations, SRS + exotic kicks
│   ├── gravity.ts              # 4-way gravity themes, shift transitions, screen↔board mapping
│   ├── bag.ts                  # 7-bag classic shuffle + low-prob exotic cooldown/debut pool
│   ├── settings.ts             # Presets, strict localStorage schema validation & sanitization
│   ├── engine.ts               # TurnTrisEngine state machine, physics, lock delay, scoring
│   └── engine.test.ts          # Vitest regression & invariant test suite
├── render/
│   └── canvasRenderer.ts       # High-DPI Canvas 2D rotating arena, spring easing, VFX
├── audio/
│   └── synth.ts                # Zero-asset Web Audio synthesizer with compressor & lifecycle
└── components/
    ├── ErrorBoundary.tsx       # Fatal error fallback with Reload & Reset Saved Data
    ├── GravityCompass.tsx      # Rotating cardinal dial + live role-mapped WASD+ keycaps
    ├── ExoticCodex.tsx         # 3×3 exotic unlock grid & live spawn probability badge
    ├── PiecePreview.tsx        # Auto-scaled SVG preview synced with active gravity angle
    ├── Overlays.tsx            # Start, Pause, Game Over, and kinetic Gravity Shift banners
    ├── SettingsModal.tsx       # Accessible focus-trapped dialog, presets, conflict-swap rebinding
    └── TouchControls.tsx       # Pointer-hold mobile/tablet D-pad + action pad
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

Because this is a proper 2D rotation ($\det = +1$, no reflection):
1. **Handedness is preserved:** Clockwise rotation (`E`) and counter-clockwise rotation (`Q`) in board space remain visually clockwise and counter-clockwise in screen space across all 4 gravity orientations.
2. **Screen-aligned WASD+ mapping:** `mapScreenDirToBoardAction()` inverts the rotation so `W/A/S/D` always move/drop along the exact screen cardinal directions regardless of orientation.
3. **Physics invariance:** All SRS wall kicks, T-spin 3-corner checks, ghost projections, and line clears execute in canonical coordinates with zero orientation-specific branching bugs.

## 4. Architectural Decision Records (ADRs)

### ADR-1: Rotating 10×20 Well Inside a Fixed Square Arena (`640×640`)
- **Context:** Changing fall direction by 90° on a fixed rectangular well collapses drop height to 10 cells and doubles line-clear width to 20 cells, while per-cell slumping on a square grid turns nearly-full rows into instant top-out spires.
- **Decision:** Keep the authentic 10×20 well geometry and rotate the entire playfield (`0°`, `90°`, `180°`, `270°`) smoothly inside a fixed square `640×640` canvas (`CELL_SIZE = 25`, playfield `250×500`, half-diagonal `279.5px < 300px` orbital ring radius).
- **Consequences:** Classic Tetris pacing, T-spins, and stacking strategy survive every gravity shift without unfair level-up deaths, while the outer viewport never reflows during 90°/180° transitions.

### ADR-2: Deepest-Occupied-Row Lock Delay (`lowestRow`)
- **Context:** Resetting lock delay whenever `!isOnGround` allows infinite stalling on a flat floor via 180° flips (`T` state `2 ↔ 0`) or stepping off/on a ledge after exhausting `MAX_LOCK_RESETS = 15`.
- **Decision:** Track `lowestRow` as the deepest occupied board cell (`y + max(cy)`) rather than bounding-box `y`. Reset `lockResets` and `lockAccMs` *only* when the piece reaches a strictly greater `lowestRow`. Once grounded adjustments hit 15 resets at the current `lowestRow`, `lockAccMs` continues accumulating across non-descending maneuvers until lock.
- **Consequences:** Completely eliminates infinite stalling while fairly replenishing lock resets whenever a piece genuinely falls deeper into a well.

### ADR-3: 7-Bag Classic Core + Cooldown-Gated Exotic Polyomino Pool
- **Context:** Pure random spawning of 5- and 6-cell pieces causes frustrating droughts of classic `I` bars or impossible consecutive `X`/`H6` streaks.
- **Decision:** Keep classic pieces on a strict Fisher-Yates 7-bag shuffle and overlay an exotic injection layer that unlocks one exotic figure per level (`L2..L10`), caps total exotic chance at `24%`, enforces a minimum 2-classic cooldown between exotics, prevents back-to-back duplicate exotics when 2+ are unlocked, and boosts newly unlocked pieces across their first 3 exotic draws.
- **Consequences:** Exotic spawns feel dramatic, readable, and strategically rewarding (+50×level per cleared exotic cell; 5-line **PENTATRIS** with `I5`) without breaking core Tetris flow.

### ADR-4: Self-Hosted Fonts & Strict `'self'`-Only CSP on `toly.dev/tt/`
- **Context:** External Google Fonts links stall First Paint on offline/captive networks, leak visitor metadata, and force loosening `style-src`/`font-src` CSP directives.
- **Decision:** Bundle `@fontsource/space-grotesk` and `@fontsource/jetbrains-mono` directly into `/tt/assets/` via Vite, serve hashed assets with `Cache-Control: public, max-age=31536000, immutable`, serve `/tt/` HTML with `no-cache, must-revalidate`, and enforce a `'self'`-only Content Security Policy alongside HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy`.
- **Consequences:** Zero external runtime requests, instant repeat loads, and resilient offline/PWA readiness.

### ADR-5: Procedural Web Audio Synth with Master Dynamics Compression
- **Context:** Multi-event frames (hard drop + lock + Tetris/Pentatris clear + level-up shift) can trigger 8–12 simultaneous oscillators, causing harsh digital clipping if routed straight to `ctx.destination`.
- **Decision:** Route all synthesized oscillators through `masterGain -> DynamicsCompressorNode -> ctx.destination`, immediately ramp `masterGain` on mute/volume updates, drop tones while `ctx.state !== 'running'` to prevent suspended-queue blasts, and guard every Web Audio call in `try/catch` with `dispose()` cleanup on unmount.

### ADR-6: Defensive Persistence & `ErrorBoundary` Recovery
- **Context:** Corrupt or hand-edited `localStorage` payloads (`NaN`, `null` bindings, malformed high-score entries) can throw uncaught `TypeError`s or freeze physics ticks.
- **Decision:** Run all loaded settings and scores through strict schema sanitizers (`sanitizeSettings`, `sanitizeHighScores`) with finite-number range clamps, and wrap the React tree in an `ErrorBoundary` offering one-click **Reload** and **Reset Saved Data & Reload**.
