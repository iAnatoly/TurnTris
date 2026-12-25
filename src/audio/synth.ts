export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private volume = 0.45;
  private failed = false;

  configure(enabled: boolean, volume: number): void {
    this.enabled = Boolean(enabled);
    this.volume =
      typeof volume === 'number' && Number.isFinite(volume)
        ? Math.max(0, Math.min(1, volume))
        : 0.45;

    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      try {
        const target = this.enabled ? this.volume : 0;
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(target, now, 0.015);
      } catch {
        // Ignore audio scheduling errors
      }
    }
  }

  /**
   * Call from user gesture handlers (keydown/pointerdown/click) to lazily create
   * and unlock the Web Audio context without unhandled promise rejections.
   */
  unlock(): void {
    if (this.failed || !this.enabled || typeof window === 'undefined') return;
    try {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      this.failed = true;
    }
  }

  dispose(): void {
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.masterGain = null;
  }

  private ensureContext(): AudioContext | null {
    if (this.failed || typeof window === 'undefined') return null;
    if (this.ctx && this.ctx.state === 'closed') {
      this.ctx = null;
      this.masterGain = null;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        this.failed = true;
        return null;
      }
      try {
        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = this.enabled ? this.volume : 0;

        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.12;

        master.connect(comp);
        comp.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = master;
      } catch {
        this.failed = true;
        return null;
      }
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0,
  ): void {
    if (!this.enabled || this.volume <= 0.001 || this.failed) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
      return; // Never pile up suspended tones at currentTime=0
    }
    if (ctx.state !== 'running') return;

    try {
      const now = ctx.currentTime + Math.max(0, delaySec);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
      }

      const peak = Math.max(0.0001, Math.min(0.6, gainPeak));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.012, durationSec * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore transient Web Audio errors so the game loop is never disrupted
    }
  }

  playMove(): void {
    this.tone(240, 290, 0.032, 'triangle', 0.12);
  }

  playRotate(isTSpinSetup: boolean): void {
    if (isTSpinSetup) {
      this.tone(420, 740, 0.08, 'sine', 0.18);
      this.tone(660, 990, 0.09, 'triangle', 0.14, 0.03);
    } else {
      this.tone(360, 520, 0.045, 'triangle', 0.14);
    }
  }

  playSoftDrop(): void {
    this.tone(170, 140, 0.025, 'sine', 0.07);
  }

  playHardDrop(distance: number): void {
    const punch = Math.min(1, 0.45 + distance * 0.04);
    this.tone(145, 42, 0.12, 'sine', 0.28 * punch);
    this.tone(520, 160, 0.06, 'triangle', 0.12 * punch);
  }

  playLock(isExotic: boolean): void {
    this.tone(190, 110, 0.06, 'square', 0.07);
    if (isExotic) {
      this.tone(680, 1020, 0.12, 'sine', 0.12, 0.02);
    }
  }

  playHold(): void {
    this.tone(330, 440, 0.06, 'sine', 0.13);
    this.tone(440, 587, 0.07, 'triangle', 0.11, 0.045);
  }

  playExoticSpawn(): void {
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.02, 0.15, 'sine', 0.11, idx * 0.045);
    });
  }

  playLineClear(count: number, combo: number, allClear: boolean): void {
    const baseScale = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5];
    const pitchBoost = Math.pow(1.06, Math.min(10, Math.max(0, combo)));
    const chordLen = Math.min(baseScale.length, Math.max(2, count + 1));

    for (let i = 0; i < chordLen; i++) {
      const freq = baseScale[i] * pitchBoost;
      this.tone(
        freq,
        freq * 1.01,
        0.18 + count * 0.03,
        i % 2 === 0 ? 'triangle' : 'sine',
        0.15,
        i * 0.045,
      );
    }

    if (count >= 4 || allClear) {
      this.tone(1046.5 * pitchBoost, 1318.5 * pitchBoost, 0.3, 'sine', 0.16, chordLen * 0.045);
    }
  }

  playLevelUp(deltaDeg: number, hasExotic: boolean): void {
    const startFreq = deltaDeg === 180 ? 180 : deltaDeg > 0 ? 220 : 340;
    const endFreq = deltaDeg === 180 ? 680 : deltaDeg > 0 ? 560 : 180;
    this.tone(startFreq, endFreq, 0.34, 'sawtooth', 0.1);
    this.tone(startFreq * 1.5, endFreq * 1.5, 0.3, 'sine', 0.13, 0.04);

    const chord = hasExotic ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    chord.forEach((f, idx) => {
      this.tone(f, f, 0.26, 'triangle', 0.13, 0.22 + idx * 0.06);
    });
  }

  playGameOver(): void {
    const notes = [392, 349.23, 311.13, 261.63, 196];
    notes.forEach((f, idx) => {
      this.tone(f, f * 0.94, 0.22, 'sawtooth', 0.11, idx * 0.09);
    });
  }
}
