import React, { useId } from 'react';

/**
 * Generates an authentic ISO 10664 6-lobe hexalobular Torx socket SVG path
 * centered at (cx, cy) using smooth sinusoidal lobes: r(θ) = rMid + rAmp * cos(6θ).
 */
function buildTorxStarPath(cx: number, cy: number, rOuter: number, rInner: number): string {
  const rMid = (rOuter + rInner) / 2;
  const rAmp = (rOuter - rInner) / 2;
  const steps = 48;
  const parts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const r = rMid + rAmp * Math.cos(6 * theta);
    const x = cx + r * Math.cos(theta);
    const y = cy + r * Math.sin(theta);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

const STAR_PATH_24 = buildTorxStarPath(12, 12, 6.5, 3.6);

interface TorxScrewProps {
  size?: number;
  angleDeg?: number;
  glowAccent?: boolean;
  className?: string;
}

export const TorxScrew: React.FC<TorxScrewProps> = ({
  size = 11,
  angleDeg = 0,
  glowAccent = false,
  className = '',
}) => {
  const uid = useId();
  const rimId = `${uid}-rim`;
  const faceId = `${uid}-face`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`torx-screw ${glowAccent ? 'is-accent' : ''} ${className}`}
      style={{ transform: `rotate(${angleDeg}deg)` }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#64748b" />
          <stop offset="50%" stopColor="#334155" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <radialGradient id={faceId} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#3b4963" />
          <stop offset="65%" stopColor="#1b2436" />
          <stop offset="100%" stopColor="#0c1220" />
        </radialGradient>
      </defs>
      {/* Outer machined bezel */}
      <circle
        cx="12"
        cy="12"
        r="10.8"
        fill={`url(#${rimId})`}
        stroke="rgba(148,163,184,0.35)"
        strokeWidth="0.9"
      />
      {/* Brushed recessed head */}
      <circle cx="12" cy="12" r="8.8" fill={`url(#${faceId})`} />
      {/* 6-lobe Torx star socket */}
      <path
        d={STAR_PATH_24}
        fill={glowAccent ? 'var(--accent)' : '#050810'}
        stroke={glowAccent ? '#f8fafc' : 'rgba(148,163,184,0.45)'}
        strokeWidth={glowAccent ? '0.8' : '0.9'}
        fillOpacity={glowAccent ? '0.92' : '1'}
      />
    </svg>
  );
};

export const PanelBolts: React.FC = () => (
  <>
    <TorxScrew size={10} angleDeg={14} className="panel-bolt bolt-tl" />
    <TorxScrew size={10} angleDeg={38} className="panel-bolt bolt-tr" />
    <TorxScrew size={10} angleDeg={52} className="panel-bolt bolt-bl" />
    <TorxScrew size={10} angleDeg={26} className="panel-bolt bolt-br" />
  </>
);
