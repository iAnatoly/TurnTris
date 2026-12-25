import React, { useState } from 'react';
import { CheckCircle2, Play, RotateCcw, Send, Settings, Sparkles, Trophy } from 'lucide-react';
import {
  isRankedEligible,
  type SubmitScoreResponse,
} from '../api/scoreboard';
import { LINES_PER_LEVEL, MAX_START_LEVEL } from '../game/engine';
import { formatShiftLabel, GRAVITY_THEMES } from '../game/gravity';
import { HANDLE_MAX_LEN, validateHandle } from '../game/handle';
import { PIECES } from '../game/pieces';
import { formatKeyCode } from '../game/settings';
import type {
  GameSettings,
  GravityDir,
  GravityShiftBanner,
  HighScoreEntry,
  RunStats,
} from '../game/types';
import { PiecePreview } from './PiecePreview';
import { PanelBolts, TorxScrew } from './TorxScrew';

function formatDuration(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const ShiftBannerOverlay: React.FC<{ banner: GravityShiftBanner }> = ({ banner }) => (
  <div className="shift-banner" role="status" aria-live="polite" key={banner.newLevel}>
    <div className="shift-banner-lv">LEVEL {banner.newLevel}</div>
    {banner.shiftType && (
      <div className="shift-banner-dir">
        <span className="shift-arrow" aria-hidden="true">
          {GRAVITY_THEMES[banner.newGravity].arrow}
        </span>
        <span>
          {formatShiftLabel(banner.shiftType)} · {GRAVITY_THEMES[banner.newGravity].label}
        </span>
      </div>
    )}
    {banner.unlockedExotic && (
      <div className="shift-banner-unlock">
        <Sparkles size={14} aria-hidden="true" />
        <span>
          UNLOCKED: <strong>{PIECES[banner.unlockedExotic].name}</strong>
        </span>
        <PiecePreview pieceId={banner.unlockedExotic} cellSize={9} />
      </div>
    )}
  </div>
);

interface StartOverlayProps {
  settings: GameSettings;
  starting: boolean;
  onUpdateSettings: (updater: (prev: GameSettings) => GameSettings) => void;
  onStart: () => void;
  onOpenSettings: () => void;
  onOpenScoreboard: () => void;
}

export const StartOverlay: React.FC<StartOverlayProps> = ({
  settings,
  starting,
  onUpdateSettings,
  onStart,
  onOpenSettings,
  onOpenScoreboard,
}) => {
  const b = settings.bindings;
  const ranked = isRankedEligible(settings);
  const presetLabel =
    settings.preset === 'arrows_spatial'
      ? 'Arrows+'
      : settings.preset === 'wasd_board'
        ? 'WASD+ Board'
        : 'WASD+';

  return (
    <div className="arena-overlay">
      <div className="overlay-card start-card">
        <PanelBolts />
        <div className="hero-torx-wrap" aria-hidden="true">
          <TorxScrew size={40} angleDeg={15} glowAccent />
        </div>
        <div className="hero-pill">GRAVITY-SHIFTING TETRIS</div>
        <h2 className="hero-title">TORXTRIS</h2>
        <p className="hero-desc">
          Every {LINES_PER_LEVEL} lines, gravity rotates <strong>90° or 180°</strong> and a rare{' '}
          <strong>complex polyomino</strong> enters the bag.
        </p>

        <div className="start-options">
          <div className="option-row">
            <span>Start Level</span>
            <div className="stepper">
              <button
                aria-label="Decrease start level"
                onClick={() =>
                  onUpdateSettings((s) => ({ ...s, startLevel: Math.max(1, s.startLevel - 1) }))
                }
              >
                −
              </button>
              <span aria-live="polite">{settings.startLevel}</span>
              <button
                aria-label="Increase start level"
                onClick={() =>
                  onUpdateSettings((s) => ({
                    ...s,
                    startLevel: Math.min(MAX_START_LEVEL, s.startLevel + 1),
                  }))
                }
              >
                +
              </button>
            </div>
          </div>

          <div className="option-toggles">
            <button
              className={`chip-toggle ${settings.gravityShiftEnabled ? 'active' : ''}`}
              aria-pressed={settings.gravityShiftEnabled}
              onClick={() =>
                onUpdateSettings((s) => ({
                  ...s,
                  gravityShiftEnabled: !s.gravityShiftEnabled,
                }))
              }
            >
              Gravity Shifts: {settings.gravityShiftEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              className={`chip-toggle ${settings.exoticPiecesEnabled ? 'active' : ''}`}
              aria-pressed={settings.exoticPiecesEnabled}
              onClick={() =>
                onUpdateSettings((s) => ({
                  ...s,
                  exoticPiecesEnabled: !s.exoticPiecesEnabled,
                }))
              }
            >
              Exotic Pieces: {settings.exoticPiecesEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className={`ranked-status-pill ${ranked ? 'is-ranked' : 'is-custom'}`}>
            {ranked
              ? 'RANKED · Eligible for Global Scoreboard'
              : 'CUSTOM MODE · Local Scores Only (L1 + Shifts + Exotics for Ranked)'}
          </div>
        </div>

        <div className="start-actions">
          <button className="primary-btn btn-lg" onClick={onStart} disabled={starting}>
            <Play size={18} fill="currentColor" aria-hidden="true" />{' '}
            {starting ? 'STARTING…' : 'PLAY NOW'}
          </button>
          <div className="start-secondary-row">
            <button className="ghost-btn" onClick={onOpenScoreboard}>
              <Trophy size={15} aria-hidden="true" /> Scoreboard
            </button>
            <button className="ghost-btn" onClick={onOpenSettings}>
              <Settings size={15} aria-hidden="true" /> {presetLabel}
            </button>
          </div>
        </div>

        <div className="controls-teaser">
          <span>
            <kbd>{formatKeyCode(b.up)}</kbd>
            <kbd>{formatKeyCode(b.left)}</kbd>
            <kbd>{formatKeyCode(b.down)}</kbd>
            <kbd>{formatKeyCode(b.right)}</kbd> Move &amp; Drop
          </span>
          <span>
            <kbd>{formatKeyCode(b.rotateCCW)}</kbd>/<kbd>{formatKeyCode(b.rotateCW)}</kbd> Rotate
          </span>
          <span>
            <kbd>{formatKeyCode(b.hardDrop)}</kbd> Hard Drop
          </span>
          <span>
            <kbd>{formatKeyCode(b.hold)}</kbd> Hold
          </span>
        </div>
      </div>
    </div>
  );
};

interface PauseOverlayProps {
  gravityDir: GravityDir;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
}

export const PauseOverlay: React.FC<PauseOverlayProps> = ({
  gravityDir,
  onResume,
  onRestart,
  onOpenSettings,
}) => {
  const theme = GRAVITY_THEMES[gravityDir];
  return (
    <div className="arena-overlay">
      <div className="overlay-card compact-card">
        <PanelBolts />
        <h2>PAUSED</h2>
        <p className="hero-desc">
          Gravity is pulling{' '}
          <strong>
            {theme.label} {theme.arrow}
          </strong>
        </p>
        <div className="start-actions">
          <button className="primary-btn" onClick={onResume}>
            <Play size={16} fill="currentColor" aria-hidden="true" /> Resume
          </button>
          <button className="ghost-btn" onClick={onRestart}>
            <RotateCcw size={15} aria-hidden="true" /> Restart
          </button>
          <button className="ghost-btn" onClick={onOpenSettings}>
            <Settings size={15} aria-hidden="true" /> Settings
          </button>
        </div>
      </div>
    </div>
  );
};

export type RankedRunMode = 'ranked' | 'custom' | 'offline';

interface GameOverOverlayProps {
  stats: RunStats;
  highScores: HighScoreEntry[];
  newHighScore: boolean;
  rankedMode: RankedRunMode;
  initialHandle: string;
  submitting: boolean;
  submitError: string | null;
  submitResult: SubmitScoreResponse | null;
  onSubmitGlobal: (handle: string) => void;
  onOpenScoreboard: () => void;
  onPlayAgain: () => void;
}

export const GameOverOverlay: React.FC<GameOverOverlayProps> = ({
  stats,
  highScores,
  newHighScore,
  rankedMode,
  initialHandle,
  submitting,
  submitError,
  submitResult,
  onSubmitGlobal,
  onOpenScoreboard,
  onPlayAgain,
}) => {
  const [handle, setHandle] = useState(initialHandle);
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);

  const canSubmit = rankedMode === 'ranked' && stats.score > 0 && !submitResult;

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateHandle(handle);
    if (!check.valid) {
      setLocalValidationError(check.error ?? 'Invalid handle.');
      return;
    }
    setLocalValidationError(null);
    onSubmitGlobal(check.normalized);
  };

  return (
    <div className="arena-overlay">
      <div className="overlay-card gameover-card">
        <PanelBolts />
        {newHighScore && (
          <div className="record-badge">
            <Trophy size={14} aria-hidden="true" /> NEW PERSONAL BEST!
          </div>
        )}
        <h2>GAME OVER</h2>
        <div className="final-score">{stats.score.toLocaleString()}</div>

        <div className="summary-grid">
          <div>
            <span>LEVEL</span>
            <strong>{stats.level}</strong>
          </div>
          <div>
            <span>LINES</span>
            <strong>{stats.lines}</strong>
          </div>
          <div>
            <span>SHIFTS</span>
            <strong>{stats.gravityShifts}</strong>
          </div>
          <div>
            <span>EXOTICS</span>
            <strong>{stats.exoticsPlaced}</strong>
          </div>
          <div>
            <span>MAX COMBO</span>
            <strong>{stats.maxCombo > 0 ? `×${stats.maxCombo + 1}` : '—'}</strong>
          </div>
          <div>
            <span>TIME</span>
            <strong>{formatDuration(stats.elapsedMs)}</strong>
          </div>
        </div>

        {/* GLOBAL SCOREBOARD SUBMISSION / VERIFIED RANK */}
        {submitResult ? (
          <div className="submit-verified-box" role="status">
            <div className="submit-verified-head">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>REPLAY VERIFIED · {submitResult.entry.handle}</span>
            </div>
            <div className="submit-verified-ranks">
              <span>
                All-Time: <strong>#{submitResult.rankAllTime}</strong> / {submitResult.totalAllTime}
              </span>
              <span>
                This Week: <strong>#{submitResult.rankWeekly}</strong> / {submitResult.totalWeekly}
              </span>
            </div>
          </div>
        ) : canSubmit ? (
          <form className="submit-score-form" onSubmit={handleSubmitForm}>
            <label className="submit-label" htmlFor="arcade-handle-input">
              SUBMIT TO GLOBAL SCOREBOARD
            </label>
            <div className="submit-input-row">
              <input
                id="arcade-handle-input"
                type="text"
                value={handle}
                maxLength={HANDLE_MAX_LEN}
                placeholder="Arcade handle (2–16)"
                autoComplete="nickname"
                disabled={submitting}
                onChange={(e) => {
                  setHandle(e.target.value);
                  if (localValidationError) setLocalValidationError(null);
                }}
              />
              <button type="submit" className="primary-btn submit-btn" disabled={submitting}>
                <Send size={14} aria-hidden="true" />
                {submitting ? 'Verifying…' : 'Post'}
              </button>
            </div>
            {(localValidationError || submitError) && (
              <div className="submit-error" role="alert">
                {localValidationError ?? submitError}
              </div>
            )}
          </form>
        ) : (
          <div className="unranked-note">
            {rankedMode === 'custom'
              ? 'Custom mode run — saved locally (use L1 + Shifts + Exotics for Ranked)'
              : rankedMode === 'offline'
                ? 'Scoreboard offline — saved locally'
                : 'Score > 0 required to post globally'}
          </div>
        )}

        {highScores.length > 0 && (
          <div className="leaderboard">
            <div className="leaderboard-title">LOCAL PERSONAL BESTS</div>
            {highScores.slice(0, 3).map((entry, idx) => (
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
          <button className="primary-btn btn-lg" onClick={onPlayAgain}>
            <RotateCcw size={16} aria-hidden="true" /> PLAY AGAIN
          </button>
          <button className="ghost-btn" onClick={onOpenScoreboard}>
            <Trophy size={15} aria-hidden="true" /> Global Scoreboard
          </button>
        </div>
      </div>
    </div>
  );
};
