import React from 'react';
import { PIECES } from '../game/pieces';
import type { PieceId } from '../game/types';

interface PiecePreviewProps {
  pieceId: PieceId | null;
  cellSize?: number;
  /** Maximum container box size (px) so rotated 4/5-cell bars never overflow */
  maxBoxSize?: number;
  rotationDeg?: number;
  instantRotate?: boolean;
  locked?: boolean;
  dimmed?: boolean;
}

export const PiecePreview: React.FC<PiecePreviewProps> = ({
  pieceId,
  cellSize = 14,
  maxBoxSize,
  rotationDeg = 0,
  instantRotate = false,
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
  const pad = 3;
  const maxSpan = Math.max(cols, rows);
  const effectiveCell =
    maxBoxSize !== undefined
      ? Math.min(cellSize, Math.max(6, Math.floor((maxBoxSize - pad * 2) / maxSpan)))
      : cellSize;

  const width = cols * effectiveCell + pad * 2;
  const height = rows * effectiveCell + pad * 2;

  return (
    <div
      className={`piece-preview ${def.isExotic ? 'is-exotic' : ''} ${locked ? 'is-locked' : ''} ${dimmed ? 'is-dimmed' : ''}`}
      style={{
        transform: `rotate(${rotationDeg}deg)`,
        transition: instantRotate
          ? 'none'
          : 'transform 520ms cubic-bezier(0.22, 1.2, 0.36, 1)',
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-label={def.name}
      >
        {cells.map(([cx, cy], idx) => {
          const x = pad + (cx - minX) * effectiveCell;
          const y = pad + (cy - minY) * effectiveCell;
          const s = Math.max(4, effectiveCell - 1.8);
          return (
            <g key={idx}>
              <rect
                x={x + 0.9}
                y={y + 0.9}
                width={s}
                height={s}
                rx={Math.min(2.5, s * 0.25)}
                fill={locked ? 'rgba(148, 163, 184, 0.28)' : def.color}
                stroke={locked ? 'rgba(148, 163, 184, 0.42)' : def.highlight}
                strokeWidth={0.9}
              />
              {def.isExotic && !locked && s >= 7 && (
                <polygon
                  points={`${x + 0.9 + s / 2},${y + 2.6} ${x + s - 0.8},${y + 0.9 + s / 2} ${x + 0.9 + s / 2},${y + s - 0.8} ${x + 2.6},${y + 0.9 + s / 2}`}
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
