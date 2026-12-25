import React from 'react';
import { getKeyRoleBadge, GRAVITY_THEMES } from '../game/gravity';
import { formatKeyCode } from '../game/settings';
import type { GameSettings, GravityDir } from '../game/types';
import { PanelBolts, TorxScrew } from './TorxScrew';

interface GravityCompassProps {
  gravityDir: GravityDir;
  targetAngleDeg: number;
  instantRotate?: boolean;
  settings: GameSettings;
  pressedCodes: Set<string>;
}

export const GravityCompass: React.FC<GravityCompassProps> = ({
  gravityDir,
  targetAngleDeg,
  instantRotate = false,
  settings,
  pressedCodes,
}) => {
  const theme = GRAVITY_THEMES[gravityDir];
  const isBoardRel = settings.preset === 'wasd_board';
  const b = settings.bindings;

  const upBadge = getKeyRoleBadge('UP', gravityDir, settings.oppositeKeyMode, isBoardRel);
  const downBadge = getKeyRoleBadge('DOWN', gravityDir, settings.oppositeKeyMode, isBoardRel);
  const leftBadge = getKeyRoleBadge('LEFT', gravityDir, settings.oppositeKeyMode, isBoardRel);
  const rightBadge = getKeyRoleBadge('RIGHT', gravityDir, settings.oppositeKeyMode, isBoardRel);

  const keyClass = (code: string, role?: string) =>
    `keycap ${role ? `role-${role}` : ''} ${pressedCodes.has(code) ? 'is-pressed' : ''}`;

  return (
    <div className="panel compass-panel">
      <PanelBolts />
      <div className="panel-header">
        <span className="panel-title">GRAVITY</span>
        <span
          className="gravity-pill"
          style={{ color: theme.accent, borderColor: theme.accentGlow }}
        >
          {theme.arrow} {theme.label}
        </span>
      </div>

      <div className="compass-dial-wrap">
        <div className="compass-dial" style={{ borderColor: theme.accentGlow }}>
          <span className={`dial-mark mark-n ${gravityDir === 'UP' ? 'active' : ''}`}>N</span>
          <span className={`dial-mark mark-e ${gravityDir === 'RIGHT' ? 'active' : ''}`}>E</span>
          <span className={`dial-mark mark-s ${gravityDir === 'DOWN' ? 'active' : ''}`}>S</span>
          <span className={`dial-mark mark-w ${gravityDir === 'LEFT' ? 'active' : ''}`}>W</span>
          <TorxScrew size={18} angleDeg={targetAngleDeg} className="dial-torx-hub" />
          <div
            className="dial-needle"
            style={{
              transform: `rotate(${targetAngleDeg}deg)`,
              transition: instantRotate
                ? 'none'
                : 'transform 620ms cubic-bezier(0.22, 1.2, 0.36, 1)',
              color: theme.accent,
            }}
          >
            <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true">
              <path
                d="M14 4 L14 22 M8 16 L14 23 L20 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>

      <div className="keycap-cluster" aria-label="Live keyboard controls">
        <div className="keycap-row">
          <div className={keyClass(b.rotateCCW, 'rotate')} title="Rotate Counter-Clockwise">
            <span className="key-label">{formatKeyCode(b.rotateCCW)}</span>
            <span className="key-glyph">↺</span>
          </div>
          <div className={keyClass(b.up, upBadge.role)} title={upBadge.title}>
            <span className="key-label">{formatKeyCode(b.up)}</span>
            <span className="key-glyph">{upBadge.glyph}</span>
          </div>
          <div className={keyClass(b.rotateCW, 'rotate')} title="Rotate Clockwise">
            <span className="key-label">{formatKeyCode(b.rotateCW)}</span>
            <span className="key-glyph">↻</span>
          </div>
        </div>
        <div className="keycap-row">
          <div className={keyClass(b.left, leftBadge.role)} title={leftBadge.title}>
            <span className="key-label">{formatKeyCode(b.left)}</span>
            <span className="key-glyph">{leftBadge.glyph}</span>
          </div>
          <div className={keyClass(b.down, downBadge.role)} title={downBadge.title}>
            <span className="key-label">{formatKeyCode(b.down)}</span>
            <span className="key-glyph">{downBadge.glyph}</span>
          </div>
          <div className={keyClass(b.right, rightBadge.role)} title={rightBadge.title}>
            <span className="key-label">{formatKeyCode(b.right)}</span>
            <span className="key-glyph">{rightBadge.glyph}</span>
          </div>
        </div>
        <div className="keycap-row keycap-row-wide">
          <div className={`${keyClass(b.hardDrop, 'hard')} keycap-wide`} title="Hard Drop">
            <span className="key-label">{formatKeyCode(b.hardDrop)}</span>
            <span className="key-sub">DROP</span>
          </div>
          <div className={`${keyClass(b.hold, 'hold')} keycap-med`} title="Hold Piece">
            <span className="key-label">{formatKeyCode(b.hold)}</span>
            <span className="key-sub">HOLD</span>
          </div>
        </div>
      </div>
    </div>
  );
};
