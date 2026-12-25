import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SoundEngine } from './audio/synth';
import { ExoticCodex } from './components/ExoticCodex';
import { GravityCompass } from './components/GravityCompass';
import { PiecePreview } from './components/PiecePreview';
import { SettingsModal } from './components/SettingsModal';
import { LINES_PER_LEVEL, TurnTrisEngine } from './game/engine';
import {
  formatShiftLabel,
  GRAVITY_THEMES,
  mapBoardRelativeDirToAction,
  mapScreenDirToBoardAction,
} from './game/gravity';
import { PIECES } from './game/pieces';
import {
  formatKeyCode,
  loadHighScores,
  loadSettings,
  recordHighScore,
  saveSettings,
} from './game/settings';
import type {
  GameAction,
  GameSettings,
  GameStatus,
  GravityDir,
  GravityShiftBanner,
  HighScoreEntry,
  PieceId,
  RunStats,
  ScreenDirection,
} from './game/types';
import { ARENA_SIZE, ArenaRenderer } from './render/canvasRenderer';

interface HudSnapshot {
  status: GameStatus;
  stats: RunStats;
  gravityDir: GravityDir;
  targetAngleDeg: number;
  holdPiece: PieceId | null;
  holdUsed: boolean;
  nextQueue: PieceId[];
  linesUntilNext: number;
  levelProgress: number;
  shiftBanner: GravityShiftBanner | null;
}

function captureHud(engine: TurnTrisEngine): HudSnapshot {
  return {
    status: engine.status,
    stats: { ...engine.stats },
    gravityDir: engine.gravityDir,
    targetAngleDeg: engine.targetAngleDeg,
    holdPiece: engine.holdPiece,
    holdUsed: engine.holdUsed,
    nextQueue: [...engine.nextQueue],
    linesUntilNext: engine.getLinesUntilNextLevel(),
    levelProgress: engine.getLevelProgress(),
    shiftBanner: engine.shiftBanner ? { ...engine.shiftBanner } : null,
  };
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [highScores, setHighScores] = useState<HighScoreEntry[]>(() => loadHighScores());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newHighScore, setNewHighScore] = useState(false);
  const [pressedCodes, setPressedCodes] = useState<Set<string>>(() => new Set());

  const engineRef = useRef<TurnTrisEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new TurnTrisEngine({
      startLevel: settings.startLevel,
      gravityShiftEnabled: settings.gravityShiftEnabled,
      exoticPiecesEnabled: settings.exoticPiecesEnabled,
    });
  }
  const rendererRef = useRef<ArenaRenderer>(new ArenaRenderer());
  const soundRef = useRef<SoundEngine>(new SoundEngine());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;

  const [hud, setHud] = useState<HudSnapshot>(() => captureHud(engineRef.current!));

  // Track currently held directional keys & DAS/ARR state for frame-accurate input
  const heldScreenDirsRef = useRef<Set<ScreenDirection>>(new Set());
  const lateralDasRef = useRef<{
    dir: -1 | 1 | 0;
    elapsedMs: number;
    repeatAccMs: number;
  }>({ dir: 0, elapsedMs: 0, repeatAccMs: 0 });

  useEffect(() => {
    saveSettings(settings);
    soundRef.current.configure(settings.soundEnabled, settings.volume);
    engineRef.current?.configure({
      startLevel: settings.startLevel,
      gravityShiftEnabled: settings.gravityShiftEnabled,
      exoticPiecesEnabled: settings.exoticPiecesEnabled,
    });
  }, [settings]);

  const syncHud = useCallback(() => {
    if (engineRef.current) {
      setHud(captureHud(engineRef.current));
    }
  }, []);

  const clearHeldInputs = useCallback(() => {
    heldScreenDirsRef.current.clear();
    lateralDasRef.current = { dir: 0, elapsedMs: 0, repeatAccMs: 0 };
    setPressedCodes(new Set());
  }, []);

  const startGame = useCallback(() => {
    const engine = engineRef.current!;
    const s = settingsRef.current;
    engine.configure({
      startLevel: s.startLevel,
      gravityShiftEnabled: s.gravityShiftEnabled,
      exoticPiecesEnabled: s.exoticPiecesEnabled,
    });
    engine.start();
    rendererRef.current.reset(0);
    clearHeldInputs();
    setNewHighScore(false);
    setSettingsOpen(false);
    syncHud();
  }, [clearHeldInputs, syncHud]);

  const togglePause = useCallback(() => {
    const engine = engineRef.current!;
    if (engine.status === 'playing' || engine.status === 'paused') {
      engine.togglePause();
      clearHeldInputs();
      syncHud();
    }
  }, [clearHeldInputs, syncHud]);

  const openSettings = useCallback(() => {
    const engine = engineRef.current!;
    if (engine.status === 'playing') {
      engine.pause();
      clearHeldInputs();
      syncHud();
    }
    setSettingsOpen(true);
  }, [clearHeldInputs, syncHud]);

  const resolveDirectionAction = useCallback(
    (screenDir: ScreenDirection): GameAction | null => {
      const engine = engineRef.current!;
      const s = settingsRef.current;
      return s.preset === 'wasd_board'
        ? mapBoardRelativeDirToAction(screenDir, s.oppositeKeyMode)
        : mapScreenDirToBoardAction(screenDir, engine.gravityDir, s.oppositeKeyMode);
    },
    [],
  );

  const dispatchGameAction = useCallback((action: GameAction) => {
    const engine = engineRef.current!;
    if (engine.status !== 'playing' || engine.isShiftPaused()) return;
    switch (action) {
      case 'MOVE_BOARD_LEFT':
        engine.moveLateral(-1);
        break;
      case 'MOVE_BOARD_RIGHT':
        engine.moveLateral(1);
        break;
      case 'SOFT_DROP':
        engine.softDropStep();
        break;
      case 'HARD_DROP':
        engine.hardDrop();
        break;
      case 'ROTATE_CW':
        engine.rotate(1);
        break;
      case 'ROTATE_CCW':
        engine.rotate(-1);
        break;
      case 'ROTATE_180':
        engine.rotate(2);
        break;
      case 'HOLD':
        engine.hold();
        break;
    }
  }, []);

  // Process engine events -> audio, canvas VFX, high scores
  const processEvents = useCallback(() => {
    const engine = engineRef.current!;
    const events = engine.drainEvents();
    if (events.length === 0) return false;

    const sound = soundRef.current;
    const renderer = rendererRef.current;
    const s = settingsRef.current;
    const theme = GRAVITY_THEMES[engine.gravityDir];

    for (const ev of events) {
      switch (ev.type) {
        case 'move':
          sound.playMove();
          break;
        case 'rotate':
          sound.playRotate(ev.isTSpinSetup);
          break;
        case 'soft_drop':
          sound.playSoftDrop();
          break;
        case 'hard_drop':
          sound.playHardDrop(ev.trail.distance);
          renderer.spawnHardDropEffect(ev.trail, theme.angleDeg, s.screenShake);
          break;
        case 'lock':
          sound.playLock(ev.isExotic);
          break;
        case 'hold':
          sound.playHold();
          break;
        case 'exotic_spawn':
          sound.playExoticSpawn();
          break;
        case 'line_clear':
          sound.playLineClear(ev.count, ev.combo, ev.allClear);
          renderer.spawnLineClearEffect(
            ev.rows,
            ev.clearedCells,
            ev.label,
            ev.sublabel,
            ev.points,
            theme.accent,
            s.screenShake,
          );
          break;
        case 'level_up':
          sound.playLevelUp(ev.deltaDeg, ev.unlockedExotic !== null);
          if (ev.shiftType) {
            renderer.triggerAngleChange(engine.targetAngleDeg);
            // Reset held directional repeat across gravity shifts so stale holds never mis-steer
            heldScreenDirsRef.current.clear();
            lateralDasRef.current = { dir: 0, elapsedMs: 0, repeatAccMs: 0 };
          }
          break;
        case 'game_over': {
          sound.playGameOver();
          const prevBest = highScores[0]?.score ?? 0;
          const updated = recordHighScore({
            score: ev.score,
            level: ev.level,
            lines: ev.lines,
            gravityShifts: engine.stats.gravityShifts,
            exoticsPlaced: engine.stats.exoticsPlaced,
          });
          setHighScores(updated);
          setNewHighScore(ev.score > 0 && ev.score > prevBest);
          break;
        }
      }
    }
    return true;
  }, [highScores]);

  // Keyboard bindings listener
  useEffect(() => {
    const codeToScreenDir = (code: string, s: GameSettings): ScreenDirection | null => {
      const b = s.bindings;
      if (code === b.up) return 'UP';
      if (code === b.down) return 'DOWN';
      if (code === b.left) return 'LEFT';
      if (code === b.right) return 'RIGHT';
      // Secondary fallback: allow Arrow keys alongside WASD+ when not bound elsewhere
      if (s.preset !== 'arrows_spatial') {
        const boundValues = new Set(Object.values(b));
        if (!boundValues.has(code)) {
          if (code === 'ArrowUp') return 'UP';
          if (code === 'ArrowDown') return 'DOWN';
          if (code === 'ArrowLeft') return 'LEFT';
          if (code === 'ArrowRight') return 'RIGHT';
        }
      }
      return null;
    };

    const isGameKey = (code: string, s: GameSettings): boolean => {
      const b = s.bindings;
      return (
        Object.values(b).includes(code) ||
        code === 'Escape' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space' ||
        code === 'ShiftRight'
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpenRef.current) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const s = settingsRef.current;
      const engine = engineRef.current!;

      if (isGameKey(e.code, s)) {
        e.preventDefault();
      }
      if (e.repeat) return;

      // Start from idle on Enter / Space
      if (engine.status === 'idle') {
        if (e.code === 'Enter' || e.code === 'Space') {
          startGame();
        }
        return;
      }

      if (engine.status === 'gameover') {
        if (e.code === 'Enter' || e.code === s.bindings.restart) {
          startGame();
        }
        return;
      }

      if (e.code === s.bindings.pause || e.code === 'Escape') {
        togglePause();
        return;
      }

      if (e.code === s.bindings.restart) {
        startGame();
        return;
      }

      if (engine.status !== 'playing') return;

      setPressedCodes((prev) => {
        if (prev.has(e.code)) return prev;
        const next = new Set(prev);
        next.add(e.code);
        return next;
      });

      const b = s.bindings;
      if (e.code === b.hardDrop) {
        dispatchGameAction('HARD_DROP');
        return;
      }
      if (e.code === b.rotateCW) {
        dispatchGameAction('ROTATE_CW');
        return;
      }
      if (e.code === b.rotateCCW) {
        dispatchGameAction('ROTATE_CCW');
        return;
      }
      if (e.code === b.rotate180) {
        dispatchGameAction('ROTATE_180');
        return;
      }
      if (
        e.code === b.hold ||
        (b.hold === 'ShiftLeft' && (e.code === 'ShiftRight' || e.code === 'KeyC'))
      ) {
        dispatchGameAction('HOLD');
        return;
      }

      const screenDir = codeToScreenDir(e.code, s);
      if (screenDir) {
        heldScreenDirsRef.current.add(screenDir);
        const action = resolveDirectionAction(screenDir);
        if (action === 'MOVE_BOARD_LEFT') {
          lateralDasRef.current = { dir: -1, elapsedMs: 0, repeatAccMs: 0 };
          dispatchGameAction('MOVE_BOARD_LEFT');
        } else if (action === 'MOVE_BOARD_RIGHT') {
          lateralDasRef.current = { dir: 1, elapsedMs: 0, repeatAccMs: 0 };
          dispatchGameAction('MOVE_BOARD_RIGHT');
        } else if (action === 'SOFT_DROP') {
          dispatchGameAction('SOFT_DROP');
        } else if (action) {
          dispatchGameAction(action);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const s = settingsRef.current;
      setPressedCodes((prev) => {
        if (!prev.has(e.code)) return prev;
        const next = new Set(prev);
        next.delete(e.code);
        return next;
      });

      const screenDir = codeToScreenDir(e.code, s);
      if (screenDir) {
        heldScreenDirsRef.current.delete(screenDir);
        // Check if opposite lateral key is still held
        let remainingLat: -1 | 1 | 0 = 0;
        for (const d of heldScreenDirsRef.current) {
          const act = resolveDirectionAction(d);
          if (act === 'MOVE_BOARD_LEFT') remainingLat = -1;
          else if (act === 'MOVE_BOARD_RIGHT') remainingLat = 1;
        }
        if (remainingLat !== lateralDasRef.current.dir) {
          lateralDasRef.current = { dir: remainingLat, elapsedMs: 0, repeatAccMs: 0 };
        }
      }
    };

    const onVisibility = () => {
      if (document.hidden && engineRef.current?.status === 'playing') {
        engineRef.current.pause();
        clearHeldInputs();
        syncHud();
      }
    };

    const onBlur = () => {
      clearHeldInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [clearHeldInputs, dispatchGameAction, resolveDirectionAction, startGame, syncHud, togglePause]);

  // Main 60fps simulation + render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncAcc = 0;

    const frame = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - lastTs));
      lastTs = now;

      const engine = engineRef.current!;
      const renderer = rendererRef.current;
      const s = settingsRef.current;

      if (engine.status === 'playing' && !engine.isShiftPaused()) {
        // DAS / ARR lateral auto-repeat
        const das = lateralDasRef.current;
        if (das.dir !== 0) {
          das.elapsedMs += dt;
          if (das.elapsedMs >= s.dasMs) {
            das.repeatAccMs += dt;
            const stepMs = Math.max(10, s.arrMs);
            while (das.repeatAccMs >= stepMs) {
              das.repeatAccMs -= stepMs;
              if (!engine.moveLateral(das.dir)) break;
            }
          }
        }
      }

      // Check whether soft-drop key is currently held
      let softDropHeld = false;
      if (engine.status === 'playing' && !engine.isShiftPaused()) {
        for (const d of heldScreenDirsRef.current) {
          if (resolveDirectionAction(d) === 'SOFT_DROP') {
            softDropHeld = true;
            break;
          }
        }
      }

      engine.tick(dt, softDropHeld, s.softDropFactor);
      const hadEvents = processEvents();
      renderer.update(dt, engine);

      // Render high-DPI square arena canvas
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetPx = Math.round(ARENA_SIZE * dpr);
        if (canvas.width !== targetPx || canvas.height !== targetPx) {
          canvas.width = targetPx;
          canvas.height = targetPx;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderer.render(ctx, engine, s.ghostPiece);
          ctx.restore();
        }
      }

      hudSyncAcc += dt;
      if (hadEvents || hudSyncAcc >= 120) {
        hudSyncAcc = 0;
        setHud(captureHud(engine));
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [processEvents, resolveDirectionAction]);

  const theme = GRAVITY_THEMES[hud.gravityDir];
  const bestScore = Math.max(highScores[0]?.score ?? 0, hud.stats.score);

  const handleTouchDir = (dir: ScreenDirection) => {
    const action = resolveDirectionAction(dir);
    if (action) dispatchGameAction(action);
  };

  return (
    <div
      className="app-shell"
      style={
        {
          '--accent': theme.accent,
          '--accent-soft': theme.accentSoft,
          '--accent-glow': theme.accentGlow,
        } as React.CSSProperties
      }
    >
      <header className="top-bar">
        <div className="brand">
          <div className="brand-badge">TT</div>
          <div className="brand-text">
            <h1>TURNTRIS</h1>
            <span className="brand-sub">GRAVITY SHIFT · EXOTIC POLYOMINOES</span>
          </div>
        </div>

        <div className="top-actions">
          {hud.status === 'playing' || hud.status === 'paused' ? (
            <>
              <button className="icon-btn" onClick={togglePause} title="Pause / Resume (P)">
                {hud.status === 'paused' ? <Play size={16} /> : <Pause size={16} />}
              </button>
              <button className="icon-btn" onClick={startGame} title="Restart (R)">
                <RotateCcw size={16} />
              </button>
            </>
          ) : null}
          <button
            className="icon-btn"
            onClick={() => setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
            title={settings.soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
          >
            {settings.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button className="icon-btn" onClick={openSettings} title="Controls & Settings">
            <Settings size={16} />
          </button>
        </div>
      </header>

      <main className="game-layout">
        {/* LEFT RAIL */}
        <aside className="rail rail-left">
          <div className="panel hold-panel">
            <div className="panel-header">
              <span className="panel-title">HOLD</span>
              <span className="kbd-chip">{formatKeyCode(settings.bindings.hold)}</span>
            </div>
            <div className="hold-box">
              <PiecePreview
                pieceId={hud.holdPiece}
                cellSize={16}
                rotationDeg={hud.targetAngleDeg}
                dimmed={hud.holdUsed}
              />
            </div>
          </div>

          <div className="panel stats-panel">
            <div className="stat-primary">
              <span className="stat-label">SCORE</span>
              <span className="stat-value score-num">{hud.stats.score.toLocaleString()}</span>
            </div>

            <div className="stat-grid">
              <div className="stat-cell">
                <span className="stat-label">LEVEL</span>
                <span className="stat-value">{hud.stats.level}</span>
              </div>
              <div className="stat-cell">
                <span className="stat-label">LINES</span>
                <span className="stat-value">{hud.stats.lines}</span>
              </div>
              <div className="stat-cell">
                <span className="stat-label">SHIFTS</span>
                <span className="stat-value">{hud.stats.gravityShifts}</span>
              </div>
              <div className="stat-cell">
                <span className="stat-label">BEST</span>
                <span className="stat-value stat-best">{bestScore.toLocaleString()}</span>
              </div>
            </div>

            <div className="level-progress-wrap">
              <div className="level-progress-head">
                <span>NEXT SHIFT</span>
                <span>
                  {LINES_PER_LEVEL - hud.linesUntilNext}/{LINES_PER_LEVEL} LINES
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.round(hud.levelProgress * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <GravityCompass
            gravityDir={hud.gravityDir}
            targetAngleDeg={hud.targetAngleDeg}
            settings={settings}
            pressedCodes={pressedCodes}
          />
        </aside>

        {/* CENTER ROTATING ARENA */}
        <section className="arena-stage">
          <div className="arena-frame">
            <canvas
              ref={canvasRef}
              className="arena-canvas"
              width={ARENA_SIZE}
              height={ARENA_SIZE}
            />

            {/* LEVEL-UP / GRAVITY SHIFT KINETIC BANNER */}
            {hud.status === 'playing' && hud.shiftBanner && (
              <div className="shift-banner" key={hud.shiftBanner.newLevel}>
                <div className="shift-banner-lv">LEVEL {hud.shiftBanner.newLevel}</div>
                {hud.shiftBanner.shiftType && (
                  <div className="shift-banner-dir">
                    <span className="shift-arrow">{GRAVITY_THEMES[hud.shiftBanner.newGravity].arrow}</span>
                    <span>
                      {formatShiftLabel(hud.shiftBanner.shiftType)} ·{' '}
                      {GRAVITY_THEMES[hud.shiftBanner.newGravity].label}
                    </span>
                  </div>
                )}
                {hud.shiftBanner.unlockedExotic && (
                  <div className="shift-banner-unlock">
                    <Sparkles size={14} />
                    <span>
                      UNLOCKED: <strong>{PIECES[hud.shiftBanner.unlockedExotic].name}</strong>
                    </span>
                    <PiecePreview pieceId={hud.shiftBanner.unlockedExotic} cellSize={9} />
                  </div>
                )}
              </div>
            )}

            {/* IDLE / START SCREEN OVERLAY */}
            {hud.status === 'idle' && (
              <div className="arena-overlay">
                <div className="overlay-card start-card">
                  <div className="hero-pill">GRAVITY-SHIFTING TETRIS</div>
                  <h2 className="hero-title">TURNTRIS</h2>
                  <p className="hero-desc">
                    Every {LINES_PER_LEVEL} lines, gravity rotates <strong>90° or 180°</strong> and a rare{' '}
                    <strong>complex polyomino</strong> enters the bag.
                  </p>

                  <div className="start-options">
                    <div className="option-row">
                      <span>Start Level</span>
                      <div className="stepper">
                        <button
                          onClick={() =>
                            setSettings((s) => ({ ...s, startLevel: Math.max(1, s.startLevel - 1) }))
                          }
                        >
                          −
                        </button>
                        <span>{settings.startLevel}</span>
                        <button
                          onClick={() =>
                            setSettings((s) => ({ ...s, startLevel: Math.min(10, s.startLevel + 1) }))
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="option-toggles">
                      <button
                        className={`chip-toggle ${settings.gravityShiftEnabled ? 'active' : ''}`}
                        onClick={() =>
                          setSettings((s) => ({
                            ...s,
                            gravityShiftEnabled: !s.gravityShiftEnabled,
                          }))
                        }
                      >
                        Gravity Shifts: {settings.gravityShiftEnabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        className={`chip-toggle ${settings.exoticPiecesEnabled ? 'active' : ''}`}
                        onClick={() =>
                          setSettings((s) => ({
                            ...s,
                            exoticPiecesEnabled: !s.exoticPiecesEnabled,
                          }))
                        }
                      >
                        Exotic Pieces: {settings.exoticPiecesEnabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>

                  <div className="start-actions">
                    <button className="primary-btn btn-lg" onClick={startGame}>
                      <Play size={18} fill="currentColor" /> PLAY NOW
                    </button>
                    <button className="ghost-btn" onClick={openSettings}>
                      <Settings size={15} /> Controls (WASD+)
                    </button>
                  </div>

                  <div className="controls-teaser">
                    <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move &amp; Drop</span>
                    <span><kbd>Q</kbd>/<kbd>E</kbd> Rotate</span>
                    <span><kbd>Space</kbd> Hard Drop</span>
                    <span><kbd>Shift</kbd> Hold</span>
                  </div>
                </div>
              </div>
            )}

            {/* PAUSED OVERLAY */}
            {hud.status === 'paused' && !settingsOpen && (
              <div className="arena-overlay">
                <div className="overlay-card compact-card">
                  <h2>PAUSED</h2>
                  <p className="hero-desc">
                    Gravity is pulling <strong>{theme.label} {theme.arrow}</strong>
                  </p>
                  <div className="start-actions">
                    <button className="primary-btn" onClick={togglePause}>
                      <Play size={16} fill="currentColor" /> Resume
                    </button>
                    <button className="ghost-btn" onClick={startGame}>
                      <RotateCcw size={15} /> Restart
                    </button>
                    <button className="ghost-btn" onClick={openSettings}>
                      <Settings size={15} /> Settings
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* GAME OVER OVERLAY */}
            {hud.status === 'gameover' && (
              <div className="arena-overlay">
                <div className="overlay-card gameover-card">
                  {newHighScore && (
                    <div className="record-badge">
                      <Trophy size={14} /> NEW HIGH SCORE!
                    </div>
                  )}
                  <h2>GAME OVER</h2>
                  <div className="final-score">{hud.stats.score.toLocaleString()}</div>

                  <div className="summary-grid">
                    <div>
                      <span>LEVEL</span>
                      <strong>{hud.stats.level}</strong>
                    </div>
                    <div>
                      <span>LINES</span>
                      <strong>{hud.stats.lines}</strong>
                    </div>
                    <div>
                      <span>SHIFTS</span>
                      <strong>{hud.stats.gravityShifts}</strong>
                    </div>
                    <div>
                      <span>EXOTICS</span>
                      <strong>{hud.stats.exoticsPlaced}</strong>
                    </div>
                    <div>
                      <span>MAX COMBO</span>
                      <strong>{hud.stats.maxCombo > 0 ? `×${hud.stats.maxCombo + 1}` : '—'}</strong>
                    </div>
                    <div>
                      <span>TIME</span>
                      <strong>{formatDuration(hud.stats.elapsedMs)}</strong>
                    </div>
                  </div>

                  {highScores.length > 0 && (
                    <div className="leaderboard">
                      <div className="leaderboard-title">TOP SCORES</div>
                      {highScores.slice(0, 4).map((entry, idx) => (
                        <div key={entry.id} className="lb-row">
                          <span className="lb-rank">#{idx + 1}</span>
                          <span className="lb-score">{entry.score.toLocaleString()}</span>
                          <span className="lb-meta">
                            L{entry.level} · {entry.lines}L · {entry.gravityShifts}↻
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="start-actions">
                    <button className="primary-btn btn-lg" onClick={startGame}>
                      <RotateCcw size={16} /> PLAY AGAIN
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* TOUCH CONTROLS (shown on mobile / narrow screens) */}
          <div className="touch-bar" aria-label="Touch controls">
            <div className="touch-dpad">
              <button onClick={() => handleTouchDir('LEFT')} aria-label="Left">←</button>
              <div className="touch-dpad-vert">
                <button onClick={() => handleTouchDir('UP')} aria-label="Up">↑</button>
                <button onClick={() => handleTouchDir('DOWN')} aria-label="Down">↓</button>
              </div>
              <button onClick={() => handleTouchDir('RIGHT')} aria-label="Right">→</button>
            </div>
            <div className="touch-actions">
              <button onClick={() => dispatchGameAction('ROTATE_CCW')}>↺</button>
              <button onClick={() => dispatchGameAction('ROTATE_CW')}>↻</button>
              <button onClick={() => dispatchGameAction('HOLD')}>HOLD</button>
              <button className="touch-drop" onClick={() => dispatchGameAction('HARD_DROP')}>DROP</button>
            </div>
          </div>
        </section>

        {/* RIGHT RAIL */}
        <aside className="rail rail-right">
          <div className="panel next-panel">
            <div className="panel-header">
              <span className="panel-title">NEXT</span>
              <span className="panel-hint">QUEUE</span>
            </div>
            <div className="next-list">
              {hud.nextQueue.map((id, idx) => {
                const def = PIECES[id];
                return (
                  <div
                    key={`${idx}-${id}`}
                    className={`next-item ${idx === 0 ? 'is-first' : ''} ${def.isExotic ? 'is-exotic' : ''}`}
                  >
                    <PiecePreview
                      pieceId={id}
                      cellSize={idx === 0 ? 15 : 12}
                      rotationDeg={hud.targetAngleDeg}
                    />
                    {def.isExotic && <span className="exotic-tag">EXOTIC</span>}
                  </div>
                );
              })}
              {hud.nextQueue.length === 0 && (
                <div className="next-placeholder">Press PLAY to launch</div>
              )}
            </div>
          </div>

          <ExoticCodex level={hud.stats.level} enabled={settings.exoticPiecesEnabled} />
        </aside>
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
};
