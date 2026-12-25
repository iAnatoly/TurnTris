import type {
  CellOffset,
  ClassicPieceId,
  ExoticPieceId,
  PieceDef,
  PieceId,
  RotationState,
} from './types';

function rotateCellCW(cell: CellOffset, size: number): CellOffset {
  const [x, y] = cell;
  return [size - 1 - y, x] as const;
}

function buildRotations(
  cells: readonly CellOffset[],
  size: number,
  fixed = false,
): readonly (readonly CellOffset[])[] {
  if (fixed) {
    return [cells, cells, cells, cells];
  }
  const r0 = cells;
  const r1 = r0.map((c) => rotateCellCW(c, size));
  const r2 = r1.map((c) => rotateCellCW(c, size));
  const r3 = r2.map((c) => rotateCellCW(c, size));
  return [r0, r1, r2, r3];
}

interface PieceSpec {
  id: PieceId;
  name: string;
  codename: string;
  description: string;
  isExotic: boolean;
  unlockLevel: number;
  color: string;
  highlight: string;
  shadow: string;
  glow: string;
  size: number;
  cells: readonly CellOffset[];
  fixed?: boolean;
}

const PIECE_SPECS: readonly PieceSpec[] = [
  // --- Classic 7 Tetrominoes (Level 1) ---
  {
    id: 'I',
    name: 'I-Beam',
    codename: 'CLASSIC',
    description: '4-cell straight bar for Tetrises.',
    isExotic: false,
    unlockLevel: 1,
    color: '#22d3ee',
    highlight: '#a5f3fc',
    shadow: '#0e7490',
    glow: 'rgba(34, 211, 238, 0.55)',
    size: 4,
    cells: [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
    ],
  },
  {
    id: 'O',
    name: 'O-Cube',
    codename: 'CLASSIC',
    description: 'Solid 2x2 anchor block.',
    isExotic: false,
    unlockLevel: 1,
    color: '#facc15',
    highlight: '#fef08a',
    shadow: '#a16207',
    glow: 'rgba(250, 204, 21, 0.55)',
    size: 2,
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    fixed: true,
  },
  {
    id: 'T',
    name: 'T-Node',
    codename: 'CLASSIC',
    description: 'Versatile T-spin key.',
    isExotic: false,
    unlockLevel: 1,
    color: '#c084fc',
    highlight: '#e9d5ff',
    shadow: '#7e22ce',
    glow: 'rgba(192, 132, 252, 0.58)',
    size: 3,
    cells: [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: 'S',
    name: 'S-Skew',
    codename: 'CLASSIC',
    description: 'Right-leaning zigzag.',
    isExotic: false,
    unlockLevel: 1,
    color: '#4ade80',
    highlight: '#bbf7d0',
    shadow: '#15803d',
    glow: 'rgba(74, 222, 128, 0.55)',
    size: 3,
    cells: [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
    ],
  },
  {
    id: 'Z',
    name: 'Z-Skew',
    codename: 'CLASSIC',
    description: 'Left-leaning zigzag.',
    isExotic: false,
    unlockLevel: 1,
    color: '#fb7185',
    highlight: '#fecdd3',
    shadow: '#be123c',
    glow: 'rgba(251, 113, 133, 0.58)',
    size: 3,
    cells: [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: 'J',
    name: 'J-Hook',
    codename: 'CLASSIC',
    description: 'Left-facing L-block.',
    isExotic: false,
    unlockLevel: 1,
    color: '#60a5fa',
    highlight: '#bfdbfe',
    shadow: '#1d4ed8',
    glow: 'rgba(96, 165, 250, 0.58)',
    size: 3,
    cells: [
      [0, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: 'L',
    name: 'L-Hook',
    codename: 'CLASSIC',
    description: 'Right-facing L-block.',
    isExotic: false,
    unlockLevel: 1,
    color: '#fb923c',
    highlight: '#fed7aa',
    shadow: '#c2410c',
    glow: 'rgba(251, 146, 60, 0.58)',
    size: 3,
    cells: [
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },

  // --- Exotic Complex Low-Probability Figures (Levels 2..10) ---
  {
    id: 'P',
    name: 'Thumb',
    codename: 'P-PENTO',
    description: '5-cell heavy spur that seals asymmetric ledges.',
    isExotic: true,
    unlockLevel: 2,
    color: '#f472b6',
    highlight: '#fbcfe8',
    shadow: '#be185d',
    glow: 'rgba(244, 114, 182, 0.68)',
    size: 3,
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
    ],
  },
  {
    id: 'U',
    name: 'Bridge',
    codename: 'U-PENTO',
    description: '5-cell cradle that spans single-cell spires.',
    isExotic: true,
    unlockLevel: 3,
    color: '#2dd4bf',
    highlight: '#99f6e4',
    shadow: '#0f766e',
    glow: 'rgba(45, 212, 191, 0.68)',
    size: 3,
    cells: [
      [0, 0],
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ],
  },
  {
    id: 'X',
    name: 'Cross',
    codename: 'X-PENTO',
    description: '5-cell symmetric star — brutal without a notch.',
    isExotic: true,
    unlockLevel: 4,
    color: '#f43f5e',
    highlight: '#fda4af',
    shadow: '#9f1239',
    glow: 'rgba(244, 63, 94, 0.72)',
    size: 3,
    cells: [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [1, 2],
    ],
    fixed: true,
  },
  {
    id: 'W',
    name: 'Staircase',
    codename: 'W-PENTO',
    description: '5-cell diagonal cascade for terraced stacks.',
    isExotic: true,
    unlockLevel: 5,
    color: '#a3e635',
    highlight: '#d9f99d',
    shadow: '#4d7c0f',
    glow: 'rgba(163, 230, 53, 0.68)',
    size: 3,
    cells: [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
  },
  {
    id: 'T5',
    name: 'Long Tau',
    codename: 'T5-PENTO',
    description: '5-cell deep anchor that plugs 2-deep shafts.',
    isExotic: true,
    unlockLevel: 6,
    color: '#818cf8',
    highlight: '#c7d2fe',
    shadow: '#4338ca',
    glow: 'rgba(129, 140, 248, 0.72)',
    size: 3,
    cells: [
      [0, 0],
      [1, 0],
      [2, 0],
      [1, 1],
      [1, 2],
    ],
  },
  {
    id: 'I5',
    name: 'Titan Bar',
    codename: 'I5-PENTO',
    description: '5-cell mega rod capable of a 5-line PENTATRIS!',
    isExotic: true,
    unlockLevel: 7,
    color: '#38bdf8',
    highlight: '#e0f2fe',
    shadow: '#0369a1',
    glow: 'rgba(56, 189, 248, 0.75)',
    size: 5,
    cells: [
      [0, 2],
      [1, 2],
      [2, 2],
      [3, 2],
      [4, 2],
    ],
  },
  {
    id: 'F',
    name: 'Valkyrie',
    codename: 'F-PENTO',
    description: '5-cell chiral puzzle piece with jagged reach.',
    isExotic: true,
    unlockLevel: 8,
    color: '#fbbf24',
    highlight: '#fde68a',
    shadow: '#b45309',
    glow: 'rgba(251, 191, 36, 0.72)',
    size: 3,
    cells: [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
      [1, 2],
    ],
  },
  {
    id: 'Z5',
    name: 'Lightning',
    codename: 'Z5-PENTO',
    description: '5-cell extended bolt across three columns.',
    isExotic: true,
    unlockLevel: 9,
    color: '#e879f9',
    highlight: '#f5d0fe',
    shadow: '#a21caf',
    glow: 'rgba(232, 121, 249, 0.72)',
    size: 3,
    cells: [
      [0, 0],
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 2],
    ],
  },
  {
    id: 'H6',
    name: 'Twin-Bridge',
    codename: 'H6-HEXO',
    description: 'Rare 6-cell boss hexomino — double cradle!',
    isExotic: true,
    unlockLevel: 10,
    color: '#ff6b35',
    highlight: '#ffd6c2',
    shadow: '#9a3412',
    glow: 'rgba(255, 107, 53, 0.78)',
    size: 3,
    cells: [
      [0, 0],
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [0, 2],
      // Wait: 6-cell H is [0,0],[2,0],[0,1],[1,1],[2,1],[0,2],[2,2] (7 cells) -> use 6-cell Crown/C6 or Asymmetric H6!
      // Let's make H6 a crisp 6-cell Twin-Tower: [0,0],[2,0],[0,1],[1,1],[2,1],[1,2] (6 cells! Symmetric Trident/Y-Bridge!)
    ],
  },
];

// Clean 6-cell Trident/Crown hexomino for H6 (6 cells: symmetric & super playable!)
const H6_CELLS: readonly CellOffset[] = [
  [0, 0],
  [2, 0],
  [0, 1],
  [1, 1],
  [2, 1],
  [1, 2],
];

export const PIECES: Record<PieceId, PieceDef> = Object.fromEntries(
  PIECE_SPECS.map((spec) => {
    const cells = spec.id === 'H6' ? H6_CELLS : spec.cells;
    const def: PieceDef = {
      id: spec.id,
      name: spec.id === 'H6' ? 'Trident' : spec.name,
      codename: spec.id === 'H6' ? 'Y6-HEXO' : spec.codename,
      description:
        spec.id === 'H6'
          ? 'Rare 6-cell boss hexomino with twin prongs and stem.'
          : spec.description,
      isExotic: spec.isExotic,
      unlockLevel: spec.unlockLevel,
      color: spec.color,
      highlight: spec.highlight,
      shadow: spec.shadow,
      glow: spec.glow,
      size: spec.size,
      cells,
      rotationStates: buildRotations(cells, spec.size, spec.fixed),
    };
    return [spec.id, def];
  }),
) as Record<PieceId, PieceDef>;

export const CLASSIC_PIECE_IDS: readonly ClassicPieceId[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export const EXOTIC_PIECE_IDS: readonly ExoticPieceId[] = [
  'P',
  'U',
  'X',
  'W',
  'T5',
  'I5',
  'F',
  'Z5',
  'H6',
];

export function getUnlockedExotics(level: number): ExoticPieceId[] {
  return EXOTIC_PIECE_IDS.filter((id) => PIECES[id].unlockLevel <= level);
}

export function getExoticUnlockedAtLevel(level: number): ExoticPieceId | null {
  return EXOTIC_PIECE_IDS.find((id) => PIECES[id].unlockLevel === level) ?? null;
}

export function getPieceCells(id: PieceId, rotation: RotationState): readonly CellOffset[] {
  return PIECES[id].rotationStates[rotation];
}

// SRS Wall Kick tables in board coordinates (+x RIGHT, +y DOWN).
// Standard Tetris Guideline dy is negated because +y points down in our grid.
const JLSTZ_KICKS: Record<string, readonly CellOffset[]> = {
  '0>1': [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  '1>0': [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  '1>2': [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, -2],
    [1, -2],
  ],
  '2>1': [
    [0, 0],
    [-1, 0],
    [-1, -1],
    [0, 2],
    [-1, 2],
  ],
  '2>3': [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
  '3>2': [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
  '3>0': [
    [0, 0],
    [-1, 0],
    [-1, 1],
    [0, -2],
    [-1, -2],
  ],
  '0>3': [
    [0, 0],
    [1, 0],
    [1, -1],
    [0, 2],
    [1, 2],
  ],
};

const I_KICKS: Record<string, readonly CellOffset[]> = {
  '0>1': [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  '1>0': [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  '1>2': [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
  '2>1': [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
  '2>3': [
    [0, 0],
    [2, 0],
    [-1, 0],
    [2, -1],
    [-1, 2],
  ],
  '3>2': [
    [0, 0],
    [-2, 0],
    [1, 0],
    [-2, 1],
    [1, -2],
  ],
  '3>0': [
    [0, 0],
    [1, 0],
    [-2, 0],
    [1, 2],
    [-2, -1],
  ],
  '0>3': [
    [0, 0],
    [-1, 0],
    [2, 0],
    [-1, -2],
    [2, 1],
  ],
};

// Generous kicks for 5-long I5 and 180-degree flips
const I5_KICKS: readonly CellOffset[] = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [-2, 0],
  [2, 0],
  [0, -1],
  [0, -2],
  [-1, -1],
  [1, -1],
  [0, 1],
  [0, 2],
];

const FLIP_180_KICKS: readonly CellOffset[] = [
  [0, 0],
  [0, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [1, -1],
  [-1, -1],
  [0, -2],
];

const EXOTIC_FALLBACK_KICKS: readonly CellOffset[] = [
  [0, -1],
  [0, 1],
  [-2, 0],
  [2, 0],
  [0, -2],
];

export function getWallKicks(
  id: PieceId,
  from: RotationState,
  to: RotationState,
): readonly CellOffset[] {
  if (id === 'O' || id === 'X') {
    return [[0, 0]];
  }
  const diff = (to - from + 4) % 4;
  if (diff === 2) {
    return id === 'I5' ? I5_KICKS : FLIP_180_KICKS;
  }
  const key = `${from}>${to}`;
  if (id === 'I') {
    return I_KICKS[key] ?? [[0, 0]];
  }
  if (id === 'I5') {
    return I5_KICKS;
  }
  const base = JLSTZ_KICKS[key] ?? [[0, 0]];
  if (PIECES[id].isExotic) {
    return [...base, ...EXOTIC_FALLBACK_KICKS];
  }
  return base;
}
