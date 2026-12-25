import React from 'react';
import { PIECES } from '../game/pieces';
import type { PieceId } from '../game/types';

interface PiecePreviewProps {
  pieceId: PieceId | null;
  cellSize?: number;
  rotationDeg?: number;
  locked?: boolean;
  dimmed?: boolean;
}

export const PiecePreview: React.FC<PiecePreviewProps> = ({
  pieceId,
  cellSize = 14,
  rotationDeg = 0,
  locked = false,
  dimmed = false,
}) => {
  if (!pieceId) {
    return <div className="piece-preview-empty">—</div>;
  }

  const def = PIECES[pieceId];
  const cells = def.cells;
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const cols = maxX - minX + 1;
  const rows = maxY - minY + 1;
  const pad = 4;
  const width = cols * cellSize + pad * 2;
  const height = rows * cellSize + pad * 2;

  return (
    <div
      className={`piece-preview ${def.isExotic ? 'is-exotic' : ''} ${locked ? 'is-locked' : ''} ${dimmed ? 'is-dimmed' : ''}`}
      style={{
        transform: rotationDeg ? `rotate(${rotationDeg}deg)` : undefined,
        transition: 'transform 520ms cubic-bezier(0.22, 1.25, 0.36, 1)',
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-label={def.name}
      >
        {cells.map(([cx, cy], idx) => {
          const x = pad + (cx - minX) * cellSize;
          const y = pad + (cy - minY) * cellSize;
          const s = cellSize - 2;
          return (
            <g key={idx}>
              <rect
                x={x + 1}
                y={y + 1}
                width={s}
                height={s}
                rx={2.5}
                fill={locked ? 'rgba(148, 163, 184, 0.25)' : def.color}
                stroke={locked ? 'rgba(148, 163, 184, 0.35)' : def.highlight}
                strokeWidth={0.9}
              />
              {def.isExotic && !locked && (
                <polygon
                  points={`${x + 1 + s / 2},${y + 3} ${x + s - 1},${y + 1 + s / 2} ${x + 1 + s / 2},${y + s - 1} ${x + 3},${y + 1 + s / 2}`}
                  fill="rgba(255,255,255,0.45)"
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
