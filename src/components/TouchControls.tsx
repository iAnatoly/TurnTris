import React from 'react';
import { getKeyRoleBadge } from '../game/gravity';
import type { GameAction, GameSettings, GravityDir, ScreenDirection } from '../game/types';

interface TouchControlsProps {
  gravityDir: GravityDir;
  settings: GameSettings;
  onDirectionDown: (dir: ScreenDirection) => void;
  onDirectionUp: (dir: ScreenDirection) => void;
  onAction: (action: GameAction) => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  gravityDir,
  settings,
  onDirectionDown,
  onDirectionUp,
  onAction,
}) => {
  const isBoardRel = settings.preset === 'wasd_board';
  const badges = {
    UP: getKeyRoleBadge('UP', gravityDir, settings.oppositeKeyMode, isBoardRel),
    DOWN: getKeyRoleBadge('DOWN', gravityDir, settings.oppositeKeyMode, isBoardRel),
    LEFT: getKeyRoleBadge('LEFT', gravityDir, settings.oppositeKeyMode, isBoardRel),
    RIGHT: getKeyRoleBadge('RIGHT', gravityDir, settings.oppositeKeyMode, isBoardRel),
  };

  const dirBtnProps = (dir: ScreenDirection) => ({
    className: `touch-btn role-${badges[dir].role}`,
    'aria-label': `${dir} (${badges[dir].title})`,
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onDirectionDown(dir);
    },
    onPointerUp: () => onDirectionUp(dir),
    onPointerCancel: () => onDirectionUp(dir),
    onPointerLeave: () => onDirectionUp(dir),
  });

  const actionBtnProps = (action: GameAction, label: string, extraClass = '') => ({
    className: `touch-btn ${extraClass}`,
    'aria-label': label,
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      onAction(action);
    },
  });

  return (
    <div className="touch-bar" aria-label="Touch controls">
      <div className="touch-dpad">
        <button {...dirBtnProps('LEFT')}>{badges.LEFT.glyph}</button>
        <div className="touch-dpad-vert">
          <button {...dirBtnProps('UP')}>{badges.UP.glyph}</button>
          <button {...dirBtnProps('DOWN')}>{badges.DOWN.glyph}</button>
        </div>
        <button {...dirBtnProps('RIGHT')}>{badges.RIGHT.glyph}</button>
      </div>
      <div className="touch-actions">
        <button {...actionBtnProps('ROTATE_CCW', 'Rotate counter-clockwise')}>↺</button>
        <button {...actionBtnProps('ROTATE_CW', 'Rotate clockwise')}>↻</button>
        <button {...actionBtnProps('HOLD', 'Hold piece')}>HOLD</button>
        <button {...actionBtnProps('HARD_DROP', 'Hard drop', 'touch-drop')}>DROP</button>
      </div>
    </div>
  );
};
