import { CLASSIC_PIECE_IDS, getUnlockedExotics } from './pieces';
import type { ExoticPieceId, PieceId } from './types';

/**
 * Returns the probability [0..0.24] that a newly generated piece is an exotic polyomino
 * at the given level. Level 1 is always 0% (pure classic warmup).
 */
export function getExoticSpawnChance(level: number, enabled: boolean): number {
  if (!enabled || !Number.isFinite(level) || level < 2) return 0;
  // Level 2: ~6.2%, Level 3: ~8.4%, ..., capped at 24%
  const unlockedCount = getUnlockedExotics(level).length;
  if (unlockedCount === 0) return 0;
  return Math.min(0.24, 0.04 + unlockedCount * 0.022);
}

export class PieceBag {
  private classicBag: PieceId[] = [];
  private exoticCooldown = 0;
  private lastExoticId: ExoticPieceId | null = null;
  private rng: () => number;
  private debutExotic: ExoticPieceId | null = null;
  private debutExoticDrawsRemaining = 0;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  reset(rng?: () => number): void {
    if (rng) this.rng = rng;
    this.classicBag = [];
    this.exoticCooldown = 0;
    this.lastExoticId = null;
    this.debutExotic = null;
    this.debutExoticDrawsRemaining = 0;
  }

  /**
   * Called when a new exotic piece is unlocked on level-up so it gets a debut
   * weight boost across the next 3 exotic draws (or until it appears once).
   */
  notifyUnlock(pieceId: ExoticPieceId): void {
    this.debutExotic = pieceId;
    this.debutExoticDrawsRemaining = 3;
  }

  private nextClassic(): PieceId {
    if (this.classicBag.length === 0) {
      const fresh: PieceId[] = [...CLASSIC_PIECE_IDS];
      for (let i = fresh.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
      }
      this.classicBag = fresh;
    }
    return this.classicBag.pop()!;
  }

  private pickExotic(unlocked: readonly ExoticPieceId[]): ExoticPieceId {
    if (unlocked.length === 1) {
      const chosen = unlocked[0];
      this.lastExoticId = chosen;
      if (this.debutExoticDrawsRemaining > 0) {
        this.debutExoticDrawsRemaining -= 1;
        if (chosen === this.debutExotic) this.debutExoticDrawsRemaining = 0;
      }
      return chosen;
    }

    // Prevent back-to-back repeats of the exact same exotic piece when 2+ are unlocked
    const candidates = unlocked.filter((id) => id !== this.lastExoticId);
    const pool = candidates.length > 0 ? candidates : unlocked;

    const weights = pool.map((id) =>
      this.debutExotic === id && this.debutExoticDrawsRemaining > 0 ? 2.6 : 1.0,
    );
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rng() * total;
    let chosen = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        chosen = pool[i];
        break;
      }
    }

    this.lastExoticId = chosen;
    if (this.debutExoticDrawsRemaining > 0) {
      if (chosen === this.debutExotic) {
        this.debutExoticDrawsRemaining = 0;
      } else {
        this.debutExoticDrawsRemaining -= 1;
      }
    }
    return chosen;
  }

  draw(level: number, exoticEnabled: boolean): PieceId {
    const chance = getExoticSpawnChance(level, exoticEnabled);
    if (chance > 0 && this.exoticCooldown === 0) {
      const unlocked = getUnlockedExotics(level);
      if (unlocked.length > 0 && this.rng() < chance) {
        // Guarantee at least 2 classic pieces before another exotic can appear
        this.exoticCooldown = 2;
        return this.pickExotic(unlocked);
      }
    } else if (this.exoticCooldown > 0) {
      this.exoticCooldown -= 1;
    }

    return this.nextClassic();
  }
}
