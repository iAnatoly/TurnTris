import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Settings, Trophy, Volume2, VolumeX } from 'lucide-react';
import {
  getOrCreateClientId,
  isRankedEligible,
  loadSavedHandle,
  saveHandle,
  startRankedRun,
  submitRankedScore,
  type RankedRunSession,
  type SubmitScoreResponse,
} from './api/scoreboard';
import { SoundEngine } from './audio/synth';
import { ExoticCodex } from './components/ExoticCodex';
import { GravityCompass } from './components/GravityCompass';
import {
  GameOverOverlay,
  PauseOverlay,
  ShiftBannerOverlay,
  StartOverlay,
  type RankedRunMode,
} from './components/Overlays';
import { PiecePreview } from './components/PiecePreview';
import { ScoreboardModal } from './components/ScoreboardModal';
import { SettingsModal } from './components/SettingsModal';
import { PanelBolts, TorxScrew } from './components/TorxScrew';
import { TouchControls } from './components/TouchControls';
import { getGravityIntervalMs, LINES_PER_LEVEL, TorxtrisEngine } from './game/engine';
import {
  GRAVITY_THEMES,
  mapBoardRelativeDirToAction,
  mapScreenDirToBoardAction,
} from './game/gravity';
import { PIECES } from './game/pieces';
import {
  applyReplayAction,
  createSeededRng,
  FIXED_STEP_MS,
  gameActionToReplayCode,
  MAX_ACTIONS_PER_TICK,
  MAX_REPLAY_INPUTS,
  REPLAY_ACTION,
  type ReplayActionCode,
  type ReplayInputTuple,
} from './game/replay';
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

function captureHud(engine: TorxtrisEngine): HudSnapshot {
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

export const App: React.FC = () => {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [highScores, setHighScores] = useState<HighScoreEntry[]>(() => loadHighScores());
  const [clientId] = useState<string>(() => getOrCreateClientId());
  const [savedHandle, setSavedHandle] = useState<string>(() => loadSavedHandle());

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [startingRun, setStartingRun] = useState(false);
  const [rankedMode, setRankedMode] = useState<RankedRunMode>('custom');
  const [submittingScore, setSubmittingScore] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<SubmitScoreResponse | null>(null);

  const [newHighScore, setNewHighScore] = useState(false);
  const [instantRotate, setInstantRotate] = useState(false);
  const [canvasUnavailable, setCanvasUnavailable] = useState(false);
  const [pressedCodes, setPressedCodes] = useState<Set<string>>(() => new Set());

  // Lazily initialized refs (never recreated on re-renders)
  const engineRef = useRef<TorxtrisEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new TorxtrisEngine({
      startLevel: settings.startLevel,
      gravityShiftEnabled: settings.gravityShiftEnabled,
      exoticPiecesEnabled: settings.exoticPiecesEnabled,
    });
  }

  const rendererRef = useRef<ArenaRenderer | null>(null);
  if (!rendererRef.current) {
    rendererRef.current = new ArenaRenderer();
  }

  const soundRef = useRef<SoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new SoundEngine();
  }

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const modalOpenRef = useRef(false);
  modalOpenRef.current = settingsOpen || scoreboardOpen;

  const startingRunRef = useRef(false);

  // Deterministic fixed-timestep simulation & replay recording state
  const rankedSessionRef = useRef<RankedRunSession | null>(null);
  const replayInputsRef = useRef<ReplayInputTuple[]>([]);
  const pendingActionsRef = useRef<ReplayActionCode[]>([]);
  const simTickRef = useRef(0);
  const finalTickRef = useRef(0);
  const simAccMsRef = useRef(0);
  const softDropAccMsRef = useRef(0);

  const [hud, setHud] = useState<HudSnapshot>(() => captureHud(engineRef.current!));

  // Track held directional inputs keyed by source (e.code or touch:<dir>) so overlapping inputs never drop
  const heldDirSourcesRef = useRef<Map<string, ScreenDirection>>(new Map());
  const lateralDasRef = useRef<{
    dir: -1 | 1 | 0;
    elapsedMs: number;
    repeatAccMs: number;
    triggered: boolean;
  }>({ dir: 0, elapsedMs: 0, repeatAccMs: 0, triggered: false });

  useEffect(() => {
    saveSettings(settings);
    soundRef.current?.configure(settings.soundEnabled, settings.volume);
    engineRef.current?.configure({
      startLevel: settings.startLevel,
      gravityShiftEnabled: settings.gravityShiftEnabled,
      exoticPiecesEnabled: settings.exoticPiecesEnabled,
    });
  }, [settings]);

  // Dispose Web Audio context cleanly on unmount
  useEffect(() => {
    const sound = soundRef.current;
    return () => {
      sound?.dispose();
    };
  }, []);

  // Respect system prefers-reduced-motion dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => rendererRef.current?.setReducedMotion(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // Cache 2D canvas context once on mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctxRef.current = ctx;
    setCanvasUnavailable(ctx === null);
  }, []);

  const syncHud = useCallback(() => {
    if (engineRef.current) {
      setHud(captureHud(engineRef.current));
    }
  }, []);

  const clearHeldInputs = useCallback(() => {
    heldDirSourcesRef.current.clear();
    lateralDasRef.current = { dir: 0, elapsedMs: 0, repeatAccMs: 0, triggered: false };
    softDropAccMsRef.current = 0;
    pendingActionsRef.current = [];
    setPressedCodes((prev) => (prev.size === 0 ? prev : new Set()));
  }, []);

  const startGame = useCallback(() => {
    if (startingRunRef.current) return;
    startingRunRef.current = true;
    setStartingRun(true);

    const launch = async () => {
      const engine = engineRef.current!;
      const renderer = rendererRef.current!;
      const s = settingsRef.current;

      soundRef.current?.unlock();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      const eligible = isRankedEligible(s);
      let session: RankedRunSession | null = null;
      if (eligible) {
        session = await startRankedRun(2000);
      }

      const needsSnap = engine.targetAngleDeg !== 0;
      if (needsSnap) {
        setInstantRotate(true);
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => setInstantRotate(false));
        });
      }

      rankedSessionRef.current = session;
      replayInputsRef.current = [];
      pendingActionsRef.current = [];
      simTickRef.current = 0;
      finalTickRef.current = 0;
      simAccMsRef.current = 0;
      softDropAccMsRef.current = 0;

      setRankedMode(eligible ? (session ? 'ranked' : 'offline') : 'custom');
      setSubmitError(null);
      setSubmitResult(null);
      setSubmittingScore(false);

      engine.configure({
        startLevel: s.startLevel,
        gravityShiftEnabled: s.gravityShiftEnabled,
        exoticPiecesEnabled: s.exoticPiecesEnabled,
      });
      engine.start(session ? createSeededRng(session.seed) : Math.random);
      renderer.reset(0);
      clearHeldInputs();
      setNewHighScore(false);
      setSettingsOpen(false);
      setScoreboardOpen(false);
      syncHud();

      startingRunRef.current = false;
      setStartingRun(false);
    };

    void launch();
  }, [clearHeldInputs, syncHud]);

  const handleSubmitGlobalScore = useCallback(
    async (handle: string) => {
      const session = rankedSessionRef.current;
      if (!session || submittingScore) return;
      setSubmittingScore(true);
      setSubmitError(null);
      saveHandle(handle);
      setSavedHandle(handle);

      const res = await submitRankedScore({
        runId: session.runId,
        handle,
        clientId,
        finalTick: finalTickRef.current,
        inputs: replayInputsRef.current,
      });

      if (res.ok) {
        setSubmitResult(res.data);
      } else {
        setSubmitError(res.error);
      }
      setSubmittingScore(false);
    },
    [clientId, submittingScore],
  );

  const togglePause = useCallback(() => {
    const engine = engineRef.current!;
    if (engine.status === 'playing' || engine.status === 'paused') {
      engine.togglePause();
      if (engine.status === 'playing' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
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
    setScoreboardOpen(false);
    setSettingsOpen(true);
  }, [clearHeldInputs, syncHud]);

  const openScoreboard = useCallback(() => {
    const engine = engineRef.current!;
    if (engine.status === 'playing') {
      engine.pause();
      clearHeldInputs();
      syncHud();
    }
    setSettingsOpen(false);
    setScoreboardOpen(true);
  }, [clearHeldInputs, syncHud]);

  const resolveDirectionAction = useCallback((screenDir: ScreenDirection): GameAction | null => {
    const engine = engineRef.current!;
    const s = settingsRef.current;
    return s.preset === 'wasd_board'
      ? mapBoardRelativeDirToAction(screenDir, s.oppositeKeyMode)
      : mapScreenDirToBoardAction(screenDir, engine.gravityDir, s.oppositeKeyMode);
  }, []);

  const queueGameAction = useCallback((action: GameAction) => {
    const engine = engineRef.current!;
    if (engine.status !== 'playing' || engine.isShiftPaused()) return;
    if (pendingActionsRef.current.length < MAX_ACTIONS_PER_TICK) {
      pendingActionsRef.current.push(gameActionToReplayCode(action));
    }
  }, []);

  const pressDirectionSource = useCallback(
    (sourceKey: string, screenDir: ScreenDirection) => {
      soundRef.current?.unlock();
      heldDirSourcesRef.current.set(sourceKey, screenDir);
      const action = resolveDirectionAction(screenDir);
      if (action === 'MOVE_BOARD_LEFT') {
        lateralDasRef.current = { dir: -1, elapsedMs: 0, repeatAccMs: 0, triggered: false };
        queueGameAction('MOVE_BOARD_LEFT');
      } else if (action === 'MOVE_BOARD_RIGHT') {
        lateralDasRef.current = { dir: 1, elapsedMs: 0, repeatAccMs: 0, triggered: false };
        queueGameAction('MOVE_BOARD_RIGHT');
      } else if (action === 'SOFT_DROP') {
        softDropAccMsRef.current = 0;
        queueGameAction('SOFT_DROP');
      } else if (action) {
        queueGameAction(action);
      }
    },
    [queueGameAction, resolveDirectionAction],
  );

  const releaseDirectionSource = useCallback(
    (sourceKey: string) => {
      if (!heldDirSourcesRef.current.delete(sourceKey)) return;
      let remainingLat: -1 | 1 | 0 = 0;
      let softDropStillHeld = false;
      for (const d of heldDirSourcesRef.current.values()) {
        const act = resolveDirectionAction(d);
        if (act === 'MOVE_BOARD_LEFT') remainingLat = -1;
        else if (act === 'MOVE_BOARD_RIGHT') remainingLat = 1;
        else if (act === 'SOFT_DROP') softDropStillHeld = true;
      }
      if (remainingLat !== lateralDasRef.current.dir) {
        lateralDasRef.current = {
          dir: remainingLat,
          elapsedMs: 0,
          repeatAccMs: 0,
          triggered: false,
        };
      }
      if (!softDropStillHeld) {
        softDropAccMsRef.current = 0;
      }
    },
    [resolveDirectionAction],
  );

  // Stable event processor (zero React state deps so RAF loop never restarts)
  const processEvents = useCallback(() => {
    const engine = engineRef.current!;
    const events = engine.drainEvents();
    if (events.length === 0) return false;

    const sound = soundRef.current!;
    const renderer = rendererRef.current!;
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
            renderer.triggerAngleChange(engine.targetAngleDeg, s.screenShake);
            heldDirSourcesRef.current.clear();
            lateralDasRef.current = { dir: 0, elapsedMs: 0, repeatAccMs: 0, triggered: false };
            softDropAccMsRef.current = 0;
            pendingActionsRef.current = [];
          }
          break;
        case 'game_over': {
          sound.playGameOver();
          clearHeldInputs();
          const prevBest = loadHighScores()[0]?.score ?? 0;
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
  }, [clearHeldInputs]);

  // Keyboard bindings listener
  useEffect(() => {
    const getBoundSet = (s: GameSettings) => new Set(Object.values(s.bindings));

    const getCompassCodes = (s: GameSettings) => {
      const b = s.bindings;
      return new Set([
        b.up,
        b.down,
        b.left,
        b.right,
        b.rotateCW,
        b.rotateCCW,
        b.hardDrop,
        b.hold,
      ]);
    };

    const codeToScreenDir = (code: string, s: GameSettings): ScreenDirection | null => {
      const b = s.bindings;
      if (code === b.up) return 'UP';
      if (code === b.down) return 'DOWN';
      if (code === b.left) return 'LEFT';
      if (code === b.right) return 'RIGHT';
      if (s.preset !== 'arrows_spatial') {
        const boundValues = getBoundSet(s);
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
      const bound = getBoundSet(s);
      return (
        bound.has(code) ||
        code === 'Escape' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpenRef.current) return;
      // Never intercept typing inside handle inputs or text fields
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const s = settingsRef.current;
      const b = s.bindings;
      const boundSet = getBoundSet(s);
      const engine = engineRef.current!;

      if (e.metaKey) return;
      const isModifierKeyItself =
        e.code === 'ControlLeft' ||
        e.code === 'ControlRight' ||
        e.code === 'AltLeft' ||
        e.code === 'AltRight';
      if ((e.ctrlKey || e.altKey) && !(isModifierKeyItself && boundSet.has(e.code))) {
        return;
      }

      if (isGameKey(e.code, s)) {
        e.preventDefault();
      }
      if (e.repeat) return;

      soundRef.current?.unlock();

      if (engine.status === 'idle') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          startGame();
        }
        return;
      }

      if (engine.status === 'gameover') {
        if (e.code === 'Enter' || e.code === b.restart) {
          e.preventDefault();
          startGame();
        }
        return;
      }

      if (e.code === b.pause || e.code === 'Escape') {
        e.preventDefault();
        togglePause();
        return;
      }

      if (e.code === b.restart) {
        if (engine.status === 'paused' || e.shiftKey) {
          e.preventDefault();
          startGame();
        }
        return;
      }

      if (engine.status !== 'playing') return;

      if (getCompassCodes(s).has(e.code)) {
        setPressedCodes((prev) => {
          if (prev.has(e.code)) return prev;
          const next = new Set(prev);
          next.add(e.code);
          return next;
        });
      }

      if (e.code === b.hardDrop) {
        queueGameAction('HARD_DROP');
        return;
      }
      if (e.code === b.rotateCW) {
        queueGameAction('ROTATE_CW');
        return;
      }
      if (e.code === b.rotateCCW) {
        queueGameAction('ROTATE_CCW');
        return;
      }
      if (e.code === b.rotate180) {
        queueGameAction('ROTATE_180');
        return;
      }
      if (
        e.code === b.hold ||
        (b.hold === 'ShiftLeft' &&
          !boundSet.has(e.code) &&
          (e.code === 'ShiftRight' || e.code === 'KeyC'))
      ) {
        queueGameAction('HOLD');
        return;
      }

      const screenDir = codeToScreenDir(e.code, s);
      if (screenDir) {
        pressDirectionSource(e.code, screenDir);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      setPressedCodes((prev) => {
        if (!prev.has(e.code)) return prev;
        const next = new Set(prev);
        next.delete(e.code);
        return next;
      });
      releaseDirectionSource(e.code);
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
  }, [
    clearHeldInputs,
    pressDirectionSource,
    queueGameAction,
    releaseDirectionSource,
    startGame,
    syncHud,
    togglePause,
  ]);

  // Main 60fps fixed-timestep simulation + render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncAcc = 0;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);

      const dt = Math.min(64, Math.max(0, now - lastTs));
      lastTs = now;

      const engine = engineRef.current!;
      const renderer = rendererRef.current!;
      const s = settingsRef.current;

      if (engine.status === 'playing') {
        simAccMsRef.current = Math.min(simAccMsRef.current + dt, FIXED_STEP_MS * 6);

        while (simAccMsRef.current >= FIXED_STEP_MS && engine.status === 'playing') {
          let actionsThisTick = 0;
          const recordAndApply = (code: ReplayActionCode): boolean => {
            if (engine.status !== 'playing' || engine.isShiftPaused()) return false;
            if (actionsThisTick >= MAX_ACTIONS_PER_TICK) return false;
            const applied = applyReplayAction(engine, code);
            if (applied) {
              actionsThisTick += 1;
              if (
                rankedSessionRef.current &&
                replayInputsRef.current.length < MAX_REPLAY_INPUTS
              ) {
                replayInputsRef.current.push([simTickRef.current, code]);
              }
            }
            return applied;
          };

          // 1. Drain discrete player actions queued since previous step
          if (pendingActionsRef.current.length > 0) {
            const queued = pendingActionsRef.current;
            pendingActionsRef.current = [];
            for (const code of queued) {
              recordAndApply(code);
              if (engine.status !== 'playing') break;
            }
          }

          // 2. Fixed-step DAS / ARR & soft-drop hold steps
          if (engine.status === 'playing' && !engine.isShiftPaused()) {
            const das = lateralDasRef.current;
            if (das.dir !== 0) {
              const latCode =
                das.dir === -1 ? REPLAY_ACTION.MOVE_LEFT : REPLAY_ACTION.MOVE_RIGHT;
              das.elapsedMs += FIXED_STEP_MS;
              if (das.elapsedMs >= s.dasMs) {
                const stepMs = Math.max(10, s.arrMs);
                if (!das.triggered) {
                  das.triggered = true;
                  const overshoot = Math.min(das.elapsedMs - s.dasMs, stepMs * 2);
                  if (recordAndApply(latCode)) {
                    das.repeatAccMs = overshoot;
                  } else {
                    das.repeatAccMs = 0;
                  }
                } else {
                  das.repeatAccMs = Math.min(das.repeatAccMs + FIXED_STEP_MS, stepMs * 4);
                }
                while (das.repeatAccMs >= stepMs) {
                  das.repeatAccMs -= stepMs;
                  if (!recordAndApply(latCode)) {
                    das.repeatAccMs = 0;
                    break;
                  }
                }
              }
            }

            let softDropHeld = false;
            for (const d of heldDirSourcesRef.current.values()) {
              if (resolveDirectionAction(d) === 'SOFT_DROP') {
                softDropHeld = true;
                break;
              }
            }
            if (softDropHeld) {
              const baseInterval = getGravityIntervalMs(engine.stats.level);
              const sdInterval = Math.max(
                20,
                Math.round(baseInterval / Math.max(2, s.softDropFactor)),
              );
              softDropAccMsRef.current += FIXED_STEP_MS;
              while (softDropAccMsRef.current >= sdInterval && engine.status === 'playing') {
                softDropAccMsRef.current -= sdInterval;
                if (!recordAndApply(REPLAY_ACTION.SOFT_DROP)) {
                  softDropAccMsRef.current = 0;
                  break;
                }
              }
            }
          }

          if (engine.status !== 'playing') {
            finalTickRef.current = simTickRef.current;
            simAccMsRef.current = 0;
            break;
          }

          // 3. Advance deterministic engine tick
          engine.tick(FIXED_STEP_MS, false);
          simTickRef.current += 1;
          simAccMsRef.current -= FIXED_STEP_MS;

          if (engine.status !== 'playing') {
            finalTickRef.current = simTickRef.current;
            simAccMsRef.current = 0;
            break;
          }
        }
      }

      let hadEvents = false;
      try {
        hadEvents = processEvents();
      } catch (err) {
        console.error('Event processing error:', err);
      }

      renderer.update(dt, engine, s.screenShake);

      const canvas = canvasRef.current;
      const ctx = ctxRef.current;
      if (canvas && ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetPx = Math.round(ARENA_SIZE * dpr);
        if (canvas.width !== targetPx || canvas.height !== targetPx) {
          canvas.width = targetPx;
          canvas.height = targetPx;
        }
        ctx.save();
        ctx.scale(dpr, dpr);
        renderer.render(ctx, engine, s.ghostPiece);
        ctx.restore();
      }

      if (hadEvents) {
        hudSyncAcc = 0;
        setHud(captureHud(engine));
      } else if (engine.status === 'playing') {
        hudSyncAcc += dt;
        if (hudSyncAcc >= 160) {
          hudSyncAcc = 0;
          setHud(captureHud(engine));
        }
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [processEvents, resolveDirectionAction]);

  const theme = GRAVITY_THEMES[hud.gravityDir];
  const bestScore = Math.max(highScores[0]?.score ?? 0, hud.stats.score);
  const codexLevel = hud.status === 'idle' ? settings.startLevel : hud.stats.level;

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
          <div className="brand-torx" aria-hidden="true">
            <TorxScrew size={34} angleDeg={hud.targetAngleDeg} glowAccent />
          </div>
          <div className="brand-text">
            <h1>TORXTRIS</h1>
            <span className="brand-sub">GRAVITY SHIFT · EXOTIC POLYOMINOES</span>
          </div>
        </div>

        <div className="top-actions">
          {hud.status === 'playing' || hud.status === 'paused' ? (
            <>
              <button
                className="icon-btn"
                onClick={togglePause}
                aria-label={hud.status === 'paused' ? 'Resume game' : 'Pause game'}
                title="Pause / Resume (P)"
              >
                {hud.status === 'paused' ? <Play size={16} /> : <Pause size={16} />}
              </button>
              <button
                className="icon-btn"
                onClick={startGame}
                aria-label="Restart game"
                title="Restart (Shift+R in game)"
              >
                <RotateCcw size={16} />
              </button>
            </>
          ) : null}
          <button
            className="icon-btn"
            onClick={openScoreboard}
            aria-label="Global scoreboard"
            title="Global Scoreboard"
          >
            <Trophy size={16} />
          </button>
          <button
            className="icon-btn"
            onClick={() => {
              soundRef.current?.unlock();
              setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
            }}
            aria-label={settings.soundEnabled ? 'Mute audio' : 'Unmute audio'}
            aria-pressed={!settings.soundEnabled}
            title={settings.soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
          >
            {settings.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button
            className="icon-btn"
            onClick={openSettings}
            aria-label="Controls and settings"
            title="Controls & Settings"
          >
            <Settings size={16} />
          </button>
        </div>
      </header>

      <main className="game-layout">
        {/* LEFT RAIL */}
        <aside className="rail rail-left">
          <div className="panel hold-panel">
            <PanelBolts />
            <div className="panel-header">
              <span className="panel-title">HOLD</span>
              <span className="kbd-chip">{formatKeyCode(settings.bindings.hold)}</span>
            </div>
            <div className="hold-box">
              <PiecePreview
                pieceId={hud.holdPiece}
                cellSize={16}
                maxBoxSize={66}
                rotationDeg={hud.targetAngleDeg}
                instantRotate={instantRotate}
                dimmed={hud.holdUsed}
              />
            </div>
          </div>

          <div className="panel stats-panel">
            <PanelBolts />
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
            instantRotate={instantRotate}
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
              aria-label={`Torxtris playfield, level ${hud.stats.level}, gravity ${theme.label}, score ${hud.stats.score}`}
            />

            {canvasUnavailable && (
              <div className="arena-overlay">
                <div className="overlay-card compact-card" role="alert">
                  <h2>Canvas Unavailable</h2>
                  <p className="hero-desc">
                    Your browser could not initialize a 2D rendering context. Try reloading or
                    disabling strict canvas blocking for this site.
                  </p>
                </div>
              </div>
            )}

            {hud.status === 'playing' && hud.shiftBanner && (
              <ShiftBannerOverlay banner={hud.shiftBanner} />
            )}

            {hud.status === 'idle' && !canvasUnavailable && (
              <StartOverlay
                settings={settings}
                starting={startingRun}
                onUpdateSettings={setSettings}
                onStart={startGame}
                onOpenSettings={openSettings}
                onOpenScoreboard={openScoreboard}
              />
            )}

            {hud.status === 'paused' && !settingsOpen && !scoreboardOpen && (
              <PauseOverlay
                gravityDir={hud.gravityDir}
                onResume={togglePause}
                onRestart={startGame}
                onOpenSettings={openSettings}
              />
            )}

            {hud.status === 'gameover' && (
              <GameOverOverlay
                stats={hud.stats}
                highScores={highScores}
                newHighScore={newHighScore}
                rankedMode={rankedMode}
                initialHandle={savedHandle}
                submitting={submittingScore}
                submitError={submitError}
                submitResult={submitResult}
                onSubmitGlobal={(h) => void handleSubmitGlobalScore(h)}
                onOpenScoreboard={openScoreboard}
                onPlayAgain={startGame}
              />
            )}
          </div>

          <TouchControls
            gravityDir={hud.gravityDir}
            settings={settings}
            onDirectionDown={(dir) => pressDirectionSource(`touch:${dir}`, dir)}
            onDirectionUp={(dir) => releaseDirectionSource(`touch:${dir}`)}
            onAction={(action) => {
              soundRef.current?.unlock();
              queueGameAction(action);
            }}
          />
        </section>

        {/* RIGHT RAIL */}
        <aside className="rail rail-right">
          <div className="panel next-panel">
            <PanelBolts />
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
                      maxBoxSize={idx === 0 ? 58 : 44}
                      rotationDeg={hud.targetAngleDeg}
                      instantRotate={instantRotate}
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

          <ExoticCodex level={codexLevel} enabled={settings.exoticPiecesEnabled} />
        </aside>
      </main>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {scoreboardOpen && (
        <ScoreboardModal
          clientId={clientId}
          localScores={highScores}
          onClose={() => setScoreboardOpen(false)}
        />
      )}
    </div>
  );
};
