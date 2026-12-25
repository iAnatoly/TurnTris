import React from 'react';
import { Play, RotateCcw, Settings, Sparkles, Trophy } from 'lucide-react';
import { LINES_PER_LEVEL, MAX_START_LEVEL } from '../game/engine';
import { formatShiftLabel, GRAVITY_THEMES } from '../game/gravity';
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
  onUpdateSettings: (updater: (prev: GameSettings) => GameSettings) => void;
  onStart: () => void;
  onOpenSettings: () => void;
}

export const StartOverlay: React.FC<StartOverlayProps> = ({
  settings,
  onUpdateSettings,
  onStart,
  onOpenSettings,
}) => {
  const b = settings.bindings;
  const presetLabel =
    settings.preset === 'arrows_spatial'
      ? 'Arrows+'
      : settings.preset === 'wasd_board'
        ? 'WASD+ Board'
        : 'WASD+';

  return (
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
        </div>

        <div className="start-actions">
          <button className="primary-btn btn-lg" onClick={onStart}>
            <Play size={18} fill="currentColor" aria-hidden="true" /> PLAY NOW
          </button>
          <button className="ghost-btn" onClick={onOpenSettings}>
            <Settings size={15} aria-hidden="true" /> Controls ({presetLabel})
          </button>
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

interface GameOverOverlayProps {
  stats: RunStats;
  highScores: HighScoreEntry[];
  newHighScore: boolean;
  onPlayAgain: () => void;
}

export const GameOverOverlay: React.FC<GameOverOverlayProps> = ({
  stats,
  highScores,
  newHighScore,
  onPlayAgain,
}) => (
  <div className="arena-overlay">
    <div className="overlay-card gameover-card">
      {newHighScore && (
        <div className="record-badge">
          <Trophy size={14} aria-hidden="true" /> NEW HIGH SCORE!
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
        <button className="primary-btn btn-lg" onClick={onPlayAgain}>
          <RotateCcw size={16} aria-hidden="true" /> PLAY AGAIN
        </button>
      </div>
    </div>
  </div>
);
