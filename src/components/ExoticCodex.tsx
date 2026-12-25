import React from 'react';
import { getExoticSpawnChance } from '../game/bag';
import { EXOTIC_PIECE_IDS, PIECES } from '../game/pieces';
import { PiecePreview } from './PiecePreview';
import { PanelBolts } from './TorxScrew';

interface ExoticCodexProps {
  level: number;
  enabled: boolean;
}

export const ExoticCodex: React.FC<ExoticCodexProps> = ({ level, enabled }) => {
  const chancePct = Math.round(getExoticSpawnChance(level, enabled) * 100);
  const unlockedCount = enabled
    ? EXOTIC_PIECE_IDS.filter((id) => PIECES[id].unlockLevel <= level).length
    : 0;

  return (
    <div className="panel codex-panel">
      <PanelBolts />
      <div className="panel-header">
        <span className="panel-title">EXOTIC POOL</span>
        <span className={`exotic-rate-pill ${chancePct > 0 ? 'is-live' : ''}`}>
          {enabled ? `${chancePct}% · ${unlockedCount}/${EXOTIC_PIECE_IDS.length}` : 'OFF'}
        </span>
      </div>

      <div className="codex-grid">
        {EXOTIC_PIECE_IDS.map((id) => {
          const def = PIECES[id];
          const isUnlocked = enabled && def.unlockLevel <= level;
          return (
            <div
              key={id}
              className={`codex-slot ${isUnlocked ? 'is-unlocked' : 'is-locked'}`}
              title={
                isUnlocked
                  ? `${def.name} (${def.codename}) — ${def.description}`
                  : `Unlocks at Level ${def.unlockLevel}: ${def.name}`
              }
            >
              <PiecePreview pieceId={id} cellSize={8} locked={!isUnlocked} />
              <span className="codex-lv">
                {isUnlocked ? def.id : `L${def.unlockLevel}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
