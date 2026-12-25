export class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.45;

  configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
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
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
    }
    const peak = Math.max(0.0001, gainPeak * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.012, durationSec * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playMove(): void {
    this.tone(240, 290, 0.032, 'triangle', 0.14);
  }

  playRotate(isTSpinSetup: boolean): void {
    if (isTSpinSetup) {
      this.tone(420, 740, 0.08, 'sine', 0.22);
      this.tone(660, 990, 0.09, 'triangle', 0.16, 0.03);
    } else {
      this.tone(360, 520, 0.045, 'triangle', 0.16);
    }
  }

  playSoftDrop(): void {
    this.tone(170, 140, 0.025, 'sine', 0.08);
  }

  playHardDrop(distance: number): void {
    const punch = Math.min(1, 0.45 + distance * 0.04);
    this.tone(145, 42, 0.12, 'sine', 0.38 * punch);
    this.tone(520, 160, 0.06, 'triangle', 0.16 * punch);
  }

  playLock(isExotic: boolean): void {
    this.tone(190, 110, 0.06, 'square', 0.09);
    if (isExotic) {
      this.tone(680, 1020, 0.12, 'sine', 0.15, 0.02);
    }
  }

  playHold(): void {
    this.tone(330, 440, 0.06, 'sine', 0.16);
    this.tone(440, 587, 0.07, 'triangle', 0.14, 0.045);
  }

  playExoticSpawn(): void {
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((n, idx) => {
      this.tone(n, n * 1.02, 0.15, 'sine', 0.14, idx * 0.045);
    });
  }

  playLineClear(count: number, combo: number, allClear: boolean): void {
    const baseScale = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99, 1046.5];
    const pitchBoost = Math.pow(1.06, Math.min(10, Math.max(0, combo)));
    const chordLen = Math.min(baseScale.length, Math.max(2, count + 1));

    for (let i = 0; i < chordLen; i++) {
      const freq = baseScale[i] * pitchBoost;
      this.tone(freq, freq * 1.01, 0.18 + count * 0.03, i % 2 === 0 ? 'triangle' : 'sine', 0.22, i * 0.045);
    }

    if (count >= 4 || allClear) {
      this.tone(1046.5 * pitchBoost, 1318.5 * pitchBoost, 0.32, 'sine', 0.24, chordLen * 0.045);
    }
  }

  playLevelUp(deltaDeg: number, hasExotic: boolean): void {
    // Sci-fi gravity rotation sweep
    const startFreq = deltaDeg === 180 ? 180 : deltaDeg > 0 ? 220 : 340;
    const endFreq = deltaDeg === 180 ? 680 : deltaDeg > 0 ? 560 : 180;
    this.tone(startFreq, endFreq, 0.36, 'sawtooth', 0.14);
    this.tone(startFreq * 1.5, endFreq * 1.5, 0.32, 'sine', 0.18, 0.04);

    // Chime lock-in
    const chord = hasExotic ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    chord.forEach((f, idx) => {
      this.tone(f, f, 0.28, 'triangle', 0.18, 0.22 + idx * 0.06);
    });
  }

  playGameOver(): void {
    const notes = [392, 349.23, 311.13, 261.63, 196];
    notes.forEach((f, idx) => {
      this.tone(f, f * 0.94, 0.22, 'sawtooth', 0.14, idx * 0.09);
    });
  }
}
