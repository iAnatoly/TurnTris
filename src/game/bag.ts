import { CLASSIC_PIECE_IDS, getUnlockedExotics } from './pieces';
import type { ExoticPieceId, PieceId } from './types';

/**
 * Returns the probability [0..0.24] that a newly generated piece is an exotic polyomino
 * at the given level. Level 1 is always 0% (pure classic warmup).
 */
export function getExoticSpawnChance(level: number, enabled: boolean): number {
  if (!enabled || level < 2) return 0;
  // Level 2: 6%, Level 3: 9%, Level 4: 11%, ... capped at 24%
  const unlockedCount = getUnlockedExotics(level).length;
  if (unlockedCount === 0) return 0;
  return Math.min(0.24, 0.04 + unlockedCount * 0.022);
}

export class PieceBag {
  private classicBag: PieceId[] = [];
  private exoticCooldown = 0;
  private rng: () => number;
  private debutExotic: ExoticPieceId | null = null;
  private debutBoostRemaining = 0;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  reset(): void {
    this.classicBag = [];
    this.exoticCooldown = 0;
    this.debutExotic = null;
    this.debutBoostRemaining = 0;
  }

  /**
   * Called when a new exotic piece is unlocked on level-up so it gets a gentle
   * debut weight boost within the exotic pool for the next few draws.
   */
  notifyUnlock(pieceId: ExoticPieceId): void {
    this.debutExotic = pieceId;
    this.debutBoostRemaining = 12;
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
    if (unlocked.length === 1) return unlocked[0];
    const weights = unlocked.map((id) =>
      this.debutExotic === id && this.debutBoostRemaining > 0 ? 2.4 : 1.0,
    );
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rng() * total;
    for (let i = 0; i < unlocked.length; i++) {
      r -= weights[i];
      if (r <= 0) return unlocked[i];
    }
    return unlocked[unlocked.length - 1];
  }

  draw(level: number, exoticEnabled: boolean): PieceId {
    if (this.debutBoostRemaining > 0) {
      this.debutBoostRemaining -= 1;
    }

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
