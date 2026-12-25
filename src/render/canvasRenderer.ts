import { BOARD_COLS, BUFFER_ROWS, TorxtrisEngine, VISIBLE_ROWS } from '../game/engine';
import { GRAVITY_THEMES } from '../game/gravity';
import { getPieceCells, PIECES } from '../game/pieces';
import type { ClearedCellInfo, HardDropTrail } from '../game/types';

export const ARENA_SIZE = 640;
// 25px cells -> 250x500 well -> half-diagonal 279.5px, comfortably inside orbital ring (r=300)
export const CELL_SIZE = 25;
export const BOARD_PX_W = BOARD_COLS * CELL_SIZE; // 250
export const BOARD_PX_H = VISIBLE_ROWS * CELL_SIZE; // 500

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  lifeMs: number;
  maxLifeMs: number;
  isExotic: boolean;
}

interface DropBeam {
  cells: Array<{ x: number; y: number }>;
  distance: number;
  color: string;
  lifeMs: number;
  maxLifeMs: number;
}

interface RowFlash {
  rows: number[];
  lifeMs: number;
  maxLifeMs: number;
  color: string;
}

interface FloatingCallout {
  title: string;
  subtitle: string | null;
  pointsText: string;
  color: string;
  lifeMs: number;
  maxLifeMs: number;
}

export class ArenaRenderer {
  private visualAngleDeg = 0;
  private angleStartDeg = 0;
  private angleTargetDeg = 0;
  private angleAnimMs = 0;
  private readonly angleAnimDurationMs = 760;

  private shakeIntensity = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;

  private particles: Particle[] = [];
  private beams: DropBeam[] = [];
  private flashes: RowFlash[] = [];
  private callouts: FloatingCallout[] = [];
  private timeMs = 0;
  private reducedMotion = false;

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (reduced) {
      this.shakeIntensity = 0;
    }
  }

  reset(angleDeg = 0): void {
    this.visualAngleDeg = angleDeg;
    this.angleStartDeg = angleDeg;
    this.angleTargetDeg = angleDeg;
    this.angleAnimMs = this.angleAnimDurationMs;
    this.shakeIntensity = 0;
    this.particles = [];
    this.beams = [];
    this.flashes = [];
    this.callouts = [];
  }

  triggerAngleChange(targetDeg: number, screenShake: boolean): void {
    this.angleStartDeg = this.visualAngleDeg;
    this.angleTargetDeg = targetDeg;
    this.angleAnimMs = 0;
    if (screenShake && !this.reducedMotion) {
      this.addShake(6.5, 0, 0);
    }
  }

  addShake(intensity: number, dirX = 0, dirY = 0): void {
    if (this.reducedMotion) return;
    this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, intensity));
    this.shakeDirX = dirX;
    this.shakeDirY = dirY;
  }

  spawnHardDropEffect(trail: HardDropTrail, gravityAngleDeg: number, screenShake: boolean): void {
    if (trail.distance > 0) {
      this.beams.push({
        cells: trail.cells,
        distance: trail.distance,
        color: trail.color,
        lifeMs: 220,
        maxLifeMs: 220,
      });
    }
    if (screenShake && !this.reducedMotion) {
      const rad = (gravityAngleDeg * Math.PI) / 180;
      const gx = -Math.sin(rad);
      const gy = Math.cos(rad);
      this.addShake(Math.min(6.5, 2.0 + trail.distance * 0.24), gx, gy);
    }
  }

  spawnLineClearEffect(
    rows: number[],
    clearedCells: ClearedCellInfo[],
    label: string,
    sublabel: string | null,
    points: number,
    color: string,
    screenShake: boolean,
  ): void {
    if (rows.length > 0) {
      this.flashes.push({
        rows,
        lifeMs: 260,
        maxLifeMs: 260,
        color: rows.length >= 4 ? '#facc15' : color,
      });
    }

    if (!this.reducedMotion) {
      for (const c of clearedCells) {
        const visibleRow = c.y - BUFFER_ROWS;
        if (visibleRow < 0) continue;
        const bx = -BOARD_PX_W / 2 + (c.x + 0.5) * CELL_SIZE;
        const by = -BOARD_PX_H / 2 + (visibleRow + 0.5) * CELL_SIZE;
        const count = c.isExotic ? 5 : 3;
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 70 + Math.random() * 200;
          this.particles.push({
            x: bx,
            y: by,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: c.isExotic ? 5 : 3.8,
            color: c.color,
            alpha: 1,
            lifeMs: 500 + Math.random() * 260,
            maxLifeMs: 760,
            isExotic: c.isExotic,
          });
        }
      }
    }

    this.callouts.push({
      title: label,
      subtitle: sublabel,
      pointsText: `+${points.toLocaleString()}`,
      color: rows.length >= 4 ? '#fde047' : color,
      lifeMs: 1250,
      maxLifeMs: 1250,
    });

    if (screenShake && !this.reducedMotion && rows.length > 0) {
      this.addShake(rows.length >= 4 ? 9 : 2.8 + rows.length * 1.3, 0, 0);
    }
  }

  private easeOutBack(t: number): number {
    if (this.reducedMotion) {
      // Smooth cubic ease-out without spring overshoot
      return 1 - Math.pow(1 - t, 3);
    }
    const c1 = 1.2;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  update(dtMs: number, engine: TorxtrisEngine, screenShake: boolean): void {
    // Freeze animations while paused so timers, particles, and rotation stay intact
    if (engine.status === 'paused') return;

    const clamped = Math.max(0, Math.min(dtMs, 64));
    this.timeMs += clamped;

    if (this.angleTargetDeg !== engine.targetAngleDeg) {
      this.triggerAngleChange(engine.targetAngleDeg, screenShake);
    }

    const animDur = this.reducedMotion ? 260 : this.angleAnimDurationMs;
    if (this.angleAnimMs < animDur) {
      this.angleAnimMs = Math.min(animDur, this.angleAnimMs + clamped);
      const t = this.angleAnimMs / animDur;
      const eased = this.easeOutBack(t);
      this.visualAngleDeg = this.angleStartDeg + (this.angleTargetDeg - this.angleStartDeg) * eased;
    } else {
      this.visualAngleDeg = this.angleTargetDeg;
    }

    if (this.shakeIntensity > 0.05) {
      this.shakeIntensity *= Math.pow(0.84, clamped / 16.67);
    } else {
      this.shakeIntensity = 0;
    }

    const dtSec = clamped / 1000;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.lifeMs -= clamped;
      if (p.lifeMs <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vy += 320 * dtSec;
      p.alpha = Math.max(0, p.lifeMs / p.maxLifeMs);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].lifeMs -= clamped;
      if (this.beams[i].lifeMs <= 0) this.beams.splice(i, 1);
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].lifeMs -= clamped;
      if (this.flashes[i].lifeMs <= 0) this.flashes.splice(i, 1);
    }

    for (let i = this.callouts.length - 1; i >= 0; i--) {
      this.callouts[i].lifeMs -= clamped;
      if (this.callouts[i].lifeMs <= 0) this.callouts.splice(i, 1);
    }
  }

  render(ctx: CanvasRenderingContext2D, engine: TorxtrisEngine, showGhost: boolean): void {
    const theme = GRAVITY_THEMES[engine.gravityDir];
    const cx = ARENA_SIZE / 2;
    const cy = ARENA_SIZE / 2;

    ctx.save();
    ctx.clearRect(0, 0, ARENA_SIZE, ARENA_SIZE);

    this.drawOrbitalChamber(ctx, cx, cy, theme.accent, theme.bgTint, engine.gravityDir);

    let sx = 0;
    let sy = 0;
    if (this.shakeIntensity > 0 && !this.reducedMotion) {
      if (this.shakeDirX !== 0 || this.shakeDirY !== 0) {
        sx =
          this.shakeDirX * this.shakeIntensity +
          (Math.random() - 0.5) * this.shakeIntensity * 0.35;
        sy =
          this.shakeDirY * this.shakeIntensity +
          (Math.random() - 0.5) * this.shakeIntensity * 0.35;
      } else {
        sx = (Math.random() - 0.5) * this.shakeIntensity * 1.3;
        sy = (Math.random() - 0.5) * this.shakeIntensity * 1.3;
      }
    }

    ctx.save();
    ctx.translate(cx + sx, cy + sy);
    ctx.rotate((this.visualAngleDeg * Math.PI) / 180);

    const left = -BOARD_PX_W / 2;
    const top = -BOARD_PX_H / 2;

    // Machined playfield chassis flange + outer glow
    ctx.save();
    ctx.shadowColor = theme.accentGlow;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#0d1424';
    this.roundRect(ctx, left - 12, top - 12, BOARD_PX_W + 24, BOARD_PX_H + 24, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();

    // 4 machined Torx corner bolts fastening the rotating well chassis
    const flangeOffsets: Array<[number, number, number]> = [
      [left - 5.5, top - 5.5, 0.25],
      [left + BOARD_PX_W + 5.5, top - 5.5, 0.72],
      [left - 5.5, top + BOARD_PX_H + 5.5, 1.05],
      [left + BOARD_PX_W + 5.5, top + BOARD_PX_H + 5.5, 0.48],
    ];
    for (const [fx, fy, rot] of flangeOffsets) {
      this.drawTorxScrew(ctx, fx, fy, 5.2, rot, theme.accent);
    }

    // Inner well clip for grid, streamlines, beams, settled blocks, ghost, flashes
    ctx.save();
    this.roundRect(ctx, left, top, BOARD_PX_W, BOARD_PX_H, 8);
    ctx.clip();

    const bgGrad = ctx.createLinearGradient(0, top, 0, top + BOARD_PX_H);
    bgGrad.addColorStop(0, '#0a1020');
    bgGrad.addColorStop(0.65, '#070b15');
    bgGrad.addColorStop(1, '#0d1526');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(left, top, BOARD_PX_W, BOARD_PX_H);

    this.drawGravityStreamlines(ctx, left, top, theme.accent);

    // Subtle cell grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < BOARD_COLS; c++) {
      const x = left + c * CELL_SIZE + 0.5;
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + BOARD_PX_H);
    }
    for (let r = 1; r < VISIBLE_ROWS; r++) {
      const y = top + r * CELL_SIZE + 0.5;
      ctx.moveTo(left, y);
      ctx.lineTo(left + BOARD_PX_W, y);
    }
    ctx.stroke();

    // Danger pulse near spawn edge
    const danger = engine.getDangerLevel();
    if (danger > 0 && engine.status === 'playing') {
      const pulse = this.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.timeMs * 0.01);
      const dangerGrad = ctx.createLinearGradient(0, top, 0, top + CELL_SIZE * 5);
      dangerGrad.addColorStop(0, `rgba(244, 63, 94, ${danger * (0.2 + pulse * 0.2)})`);
      dangerGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = dangerGrad;
      ctx.fillRect(left, top, BOARD_PX_W, CELL_SIZE * 5);
    }

    // Hard drop laser beams
    for (const beam of this.beams) {
      const alpha = (beam.lifeMs / beam.maxLifeMs) * 0.34;
      for (const cell of beam.cells) {
        const endVisY = cell.y - BUFFER_ROWS;
        const startVisY = Math.max(0, endVisY - beam.distance);
        if (endVisY < 0) continue;
        const x = left + cell.x * CELL_SIZE;
        const y0 = top + startVisY * CELL_SIZE;
        const h = (endVisY - startVisY + 1) * CELL_SIZE;
        const grad = ctx.createLinearGradient(0, y0, 0, y0 + h);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(1, this.hexWithAlpha(beam.color, alpha));
        ctx.fillStyle = grad;
        ctx.fillRect(x + 2, y0, CELL_SIZE - 4, h);
      }
    }

    // Settled board cells
    for (let r = BUFFER_ROWS; r < BUFFER_ROWS + VISIBLE_ROWS; r++) {
      const visRow = r - BUFFER_ROWS;
      for (let c = 0; c < BOARD_COLS; c++) {
        const cell = engine.board[r][c];
        if (!cell) continue;
        this.drawBlock(
          ctx,
          left + c * CELL_SIZE,
          top + visRow * CELL_SIZE,
          CELL_SIZE,
          cell.color,
          cell.highlight,
          cell.shadow,
          cell.isExotic,
          0,
        );
      }
    }

    // Ghost piece
    if (showGhost && engine.active && engine.status !== 'gameover') {
      const ghostY = engine.getGhostY();
      const def = PIECES[engine.active.id];
      const cells = getPieceCells(engine.active.id, engine.active.rotation);
      for (const [ox, oy] of cells) {
        const gx = engine.active.x + ox;
        const gy = ghostY + oy - BUFFER_ROWS;
        if (gy < 0 || gy >= VISIBLE_ROWS) continue;
        this.drawGhostBlock(
          ctx,
          left + gx * CELL_SIZE,
          top + gy * CELL_SIZE,
          CELL_SIZE,
          def.color,
          def.isExotic,
        );
      }
    }

    // Row clear flashes
    for (const flash of this.flashes) {
      const alpha = flash.lifeMs / flash.maxLifeMs;
      ctx.fillStyle = this.hexWithAlpha('#ffffff', alpha * 0.85);
      for (const r of flash.rows) {
        const vis = r - BUFFER_ROWS;
        if (vis < 0) continue;
        ctx.fillRect(left, top + vis * CELL_SIZE, BOARD_PX_W, CELL_SIZE);
      }
    }

    // Spawn portal bar (top of board)
    const spawnGrad = ctx.createLinearGradient(left, top, left + BOARD_PX_W, top);
    spawnGrad.addColorStop(0, 'rgba(255,255,255,0)');
    spawnGrad.addColorStop(0.5, theme.accent);
    spawnGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = spawnGrad;
    ctx.fillRect(left, top, BOARD_PX_W, 3);

    // Magnetized floor bar (bottom of board)
    ctx.fillStyle = theme.accent;
    ctx.fillRect(left, top + BOARD_PX_H - 4, BOARD_PX_W, 4);

    ctx.restore(); // end well clip

    // Active falling piece drawn outside inner clip so spawn buffer rows fade in visibly
    if (engine.active && engine.status !== 'gameover') {
      const def = PIECES[engine.active.id];
      const cells = getPieceCells(engine.active.id, engine.active.rotation);
      const lockProgress = engine.getLockProgress();
      for (const [ox, oy] of cells) {
        const bx = engine.active.x + ox;
        const by = engine.active.y + oy - BUFFER_ROWS;
        if (by < -2 || by >= VISIBLE_ROWS) continue;
        const spawnAlpha = by < 0 ? Math.max(0.32, 1 + by * 0.32) : 1;
        ctx.save();
        ctx.globalAlpha = spawnAlpha;
        this.drawBlock(
          ctx,
          left + bx * CELL_SIZE,
          top + by * CELL_SIZE,
          CELL_SIZE,
          def.color,
          def.highlight,
          def.shadow,
          def.isExotic,
          lockProgress,
        );
        ctx.restore();
      }
    }

    // Crisp outer border around well
    ctx.strokeStyle = this.hexWithAlpha(theme.accent, 0.55);
    ctx.lineWidth = 2;
    this.roundRect(ctx, left - 1, top - 1, BOARD_PX_W + 2, BOARD_PX_H + 2, 9);
    ctx.stroke();

    // Particles rendered outside well clip so shards fly freely across edges
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      if (p.isExotic) {
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.restore();
    }

    // Floor directional arrow badge
    this.drawFloorArrow(ctx, 0, top + BOARD_PX_H + 20, theme.accent);

    ctx.restore(); // end board rotation

    // Screen-space upright floating callouts (offset above center if shift banner is showing)
    this.drawCallouts(ctx, cx, cy, engine.shiftBanner !== null);

    ctx.restore();
  }

  private drawOrbitalChamber(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    accent: string,
    bgTint: string,
    gravityDir: string,
  ): void {
    const radius = ARENA_SIZE * 0.468;

    const aura = ctx.createRadialGradient(cx, cy, 40, cx, cy, radius);
    aura.addColorStop(0, bgTint);
    aura.addColorStop(1, 'rgba(7, 9, 15, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, ARENA_SIZE, ARENA_SIZE);

    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const dirAngles: Record<string, number> = {
      DOWN: Math.PI / 2,
      LEFT: Math.PI,
      UP: -Math.PI / 2,
      RIGHT: 0,
    };
    const activeRad = dirAngles[gravityDir] ?? Math.PI / 2;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, activeRad - 0.32, activeRad + 0.32);
    ctx.stroke();
    ctx.restore();

    const markers: Array<{ label: string; dir: string; x: number; y: number }> = [
      { label: '↑', dir: 'UP', x: cx, y: 14 },
      { label: '↓', dir: 'DOWN', x: cx, y: ARENA_SIZE - 14 },
      { label: '←', dir: 'LEFT', x: 14, y: cy },
      { label: '→', dir: 'RIGHT', x: ARENA_SIZE - 14, y: cy },
    ];
    ctx.save();
    ctx.font = '700 13px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const m of markers) {
      const isActive = m.dir === gravityDir;
      ctx.fillStyle = isActive ? accent : 'rgba(148, 163, 184, 0.4)';
      ctx.fillText(m.label, m.x, m.y);
    }
    ctx.restore();

    // 4 outer machined corner mounting plates with Torx screws anchoring the chamber
    const cornerPlates: Array<{ x: number; y: number; sx: number; sy: number; rot: number }> = [
      { x: 30, y: 30, sx: 1, sy: 1, rot: 0.2 },
      { x: ARENA_SIZE - 30, y: 30, sx: -1, sy: 1, rot: 0.65 },
      { x: 30, y: ARENA_SIZE - 30, sx: 1, sy: -1, rot: 0.9 },
      { x: ARENA_SIZE - 30, y: ARENA_SIZE - 30, sx: -1, sy: -1, rot: 0.42 },
    ];
    for (const cp of cornerPlates) {
      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.scale(cp.sx, cp.sy);
      ctx.beginPath();
      ctx.moveTo(-22, -22);
      ctx.lineTo(18, -22);
      ctx.lineTo(26, -12);
      ctx.lineTo(-12, 26);
      ctx.lineTo(-22, 18);
      ctx.closePath();
      ctx.fillStyle = 'rgba(20, 30, 50, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.26)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      this.drawTorxScrew(ctx, cp.x - cp.sx * 4, cp.y - cp.sy * 4, 8.2, cp.rot, accent);
    }
  }

  private drawTorxScrew(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    rotRad: number,
    accent: string,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotRad);

    // Outer chamfered titanium bezel
    const rimGrad = ctx.createLinearGradient(-radius, -radius, radius, radius);
    rimGrad.addColorStop(0, '#64748b');
    rimGrad.addColorStop(0.5, '#2b3950');
    rimGrad.addColorStop(1, '#0c1220');
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = rimGrad;
    ctx.fill();
    ctx.strokeStyle = this.hexWithAlpha(accent, 0.32);
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Brushed recessed screw face
    const innerR = radius * 0.8;
    const faceGrad = ctx.createRadialGradient(
      -innerR * 0.3,
      -innerR * 0.3,
      innerR * 0.1,
      0,
      0,
      innerR,
    );
    faceGrad.addColorStop(0, '#3a4a66');
    faceGrad.addColorStop(0.7, '#192336');
    faceGrad.addColorStop(1, '#0b101d');
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.fillStyle = faceGrad;
    ctx.fill();

    // Authentic 6-lobe ISO Torx hexalobular star socket
    const rOuter = radius * 0.56;
    const rInner = radius * 0.31;
    const rMid = (rOuter + rInner) / 2;
    const rAmp = (rOuter - rInner) / 2;
    const steps = 36;
    ctx.beginPath();
    for (let i = 0; i < steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const r = rMid + rAmp * Math.cos(6 * theta);
      const px = r * Math.cos(theta);
      const py = r * Math.sin(theta);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#050810';
    ctx.fill();
    ctx.strokeStyle = this.hexWithAlpha(accent, 0.5);
    ctx.lineWidth = 0.7;
    ctx.stroke();

    ctx.restore();
  }

  private drawGravityStreamlines(
    ctx: CanvasRenderingContext2D,
    left: number,
    top: number,
    accent: string,
  ): void {
    const spacing = 86;
    const offset = this.reducedMotion ? 0 : (this.timeMs * 0.04) % spacing;
    ctx.save();
    ctx.strokeStyle = this.hexWithAlpha(accent, 0.09);
    ctx.lineWidth = 1.5;
    for (let y = top - spacing + offset; y < top + BOARD_PX_H + spacing; y += spacing) {
      for (let col = 0; col < 3; col++) {
        const cx = left + (col + 0.5) * (BOARD_PX_W / 3);
        ctx.beginPath();
        ctx.moveTo(cx - 9, y - 4.5);
        ctx.lineTo(cx, y + 3.5);
        ctx.lineTo(cx + 9, y - 4.5);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawFloorArrow(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 4);
    ctx.lineTo(x + 9, y - 4);
    ctx.lineTo(x, y + 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawBlock(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    color: string,
    highlight: string,
    shadow: string,
    isExotic: boolean,
    lockProgress: number,
  ): void {
    const pad = 1.2;
    const bx = x + pad;
    const by = y + pad;
    const bs = size - pad * 2;

    ctx.fillStyle = color;
    this.roundRect(ctx, bx, by, bs, bs, 3.8);
    ctx.fill();

    ctx.save();
    ctx.fillStyle = highlight;
    ctx.globalAlpha = ctx.globalAlpha * 0.55;
    ctx.fillRect(bx + 2, by + 1.5, bs - 4, 2.8);
    ctx.fillRect(bx + 1.5, by + 2, 2.4, bs - 4);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = shadow;
    ctx.globalAlpha = ctx.globalAlpha * 0.65;
    ctx.fillRect(bx + 2, by + bs - 3.8, bs - 4, 2.8);
    ctx.fillRect(bx + bs - 3.8, by + 2, 2.8, bs - 4);
    ctx.restore();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(bx + 4.5, by + 4.5, bs - 9, bs - 9);

    if (isExotic) {
      const cx = bx + bs / 2;
      const cy = by + bs / 2;
      const rOuter = bs * 0.29;
      const rInner = bs * 0.16;
      const rMid = (rOuter + rInner) / 2;
      const rAmp = (rOuter - rInner) / 2;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const theta = (i / 24) * Math.PI * 2;
        const r = rMid + rAmp * Math.cos(6 * theta);
        const px = cx + r * Math.cos(theta);
        const py = cy + r * Math.sin(theta);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(6, 9, 17, 0.45)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.15;
      ctx.stroke();
      ctx.restore();
    }

    if (lockProgress > 0.05) {
      ctx.fillStyle = `rgba(255, 255, 255, ${lockProgress * 0.42})`;
      this.roundRect(ctx, bx, by, bs, bs, 3.8);
      ctx.fill();
    }
  }

  private drawGhostBlock(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    color: string,
    isExotic: boolean,
  ): void {
    const pad = 2.4;
    const bx = x + pad;
    const by = y + pad;
    const bs = size - pad * 2;

    ctx.save();
    ctx.fillStyle = this.hexWithAlpha(color, isExotic ? 0.16 : 0.11);
    this.roundRect(ctx, bx, by, bs, bs, 3.2);
    ctx.fill();

    ctx.strokeStyle = this.hexWithAlpha(color, isExotic ? 0.82 : 0.62);
    ctx.lineWidth = 1.5;
    if (isExotic) ctx.setLineDash([3, 2]);
    this.roundRect(ctx, bx, by, bs, bs, 3.2);
    ctx.stroke();
    ctx.restore();
  }

  private drawCallouts(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    shiftBannerActive: boolean,
  ): void {
    const baseY = shiftBannerActive ? cy - 130 : cy - 42;
    for (const c of this.callouts) {
      const t = 1 - c.lifeMs / c.maxLifeMs;
      const alpha = t < 0.15 ? t / 0.15 : t > 0.72 ? (1 - t) / 0.28 : 1;
      const y = baseY - t * (this.reducedMotion ? 16 : 48);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '800 24px "Space Grotesk", system-ui, sans-serif';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = c.color;
      ctx.fillText(c.title, cx, y);

      ctx.font = '700 14px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(c.pointsText, cx, y + 23);

      if (c.subtitle) {
        ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = '#38bdf8';
        ctx.fillText(c.subtitle, cx, y + 40);
      }
      ctx.restore();
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private hexWithAlpha(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(255,255,255,${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
