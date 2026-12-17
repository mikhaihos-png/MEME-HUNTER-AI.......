export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastPlayed = new Map<string, number>();

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      // Pre-generate 1s white noise buffer for gunfire/explosions
      const length = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    } catch {
      this.ctx = null;
    }
  }

  private canPlay(key: string, minGapMs: number): boolean {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    const prev = this.lastPlayed.get(key) ?? 0;
    if (now - prev < minGapMs) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  private tone(freq: number, endFreq: number, duration: number, type: OscillatorType, gainPeak: number, delay = 0): void {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private noise(duration: number, filterType: BiquadFilterType, freq: number, endFreq: number, gainPeak: number): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
    }
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  playSelect(): void {
    if (!this.canPlay('select', 70)) return;
    this.tone(540, 720, 0.07, 'triangle', 0.055);
  }

  playOrder(isAttack = false): void {
    if (!this.canPlay('order', 80)) return;
    if (isAttack) {
      this.tone(420, 290, 0.09, 'sawtooth', 0.045);
      this.tone(520, 360, 0.09, 'triangle', 0.04, 0.05);
    } else {
      this.tone(620, 880, 0.08, 'sine', 0.05);
    }
  }

  playError(): void {
    if (!this.canPlay('error', 200)) return;
    this.tone(210, 150, 0.16, 'sawtooth', 0.05);
  }

  playBuildPlace(): void {
    if (!this.canPlay('place', 120)) return;
    this.tone(240, 180, 0.12, 'triangle', 0.08);
    this.tone(360, 440, 0.09, 'sine', 0.05, 0.06);
  }

  playComplete(): void {
    if (!this.canPlay('complete', 260)) return;
    this.tone(523.25, 523.25, 0.14, 'triangle', 0.06, 0);
    this.tone(659.25, 659.25, 0.18, 'triangle', 0.06, 0.08);
  }

  playEraUp(): void {
    if (!this.canPlay('era', 500)) return;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((n, i) => {
      this.tone(n, n, 0.42, 'triangle', 0.075, i * 0.09);
      this.tone(n * 1.004, n * 1.004, 0.42, 'sawtooth', 0.02, i * 0.09);
    });
  }

  playShot(kind: 'bullet' | 'shell' | 'rocket', volumeScale = 1): void {
    const v = Math.max(0.12, Math.min(1, volumeScale));
    if (kind === 'bullet') {
      if (!this.canPlay('bullet', 65)) return;
      this.noise(0.055, 'bandpass', 1900, 700, 0.045 * v);
    } else if (kind === 'shell') {
      if (!this.canPlay('shell', 110)) return;
      this.tone(150, 38, 0.24, 'sine', 0.12 * v);
      this.noise(0.22, 'lowpass', 950, 180, 0.09 * v);
    } else {
      if (!this.canPlay('rocket', 120)) return;
      this.noise(0.28, 'bandpass', 1200, 420, 0.075 * v);
      this.tone(280, 120, 0.18, 'triangle', 0.04 * v);
    }
  }

  playExplosion(big = false, volumeScale = 1): void {
    if (!this.canPlay(big ? 'expBig' : 'exp', big ? 130 : 95)) return;
    const v = Math.max(0.15, Math.min(1, volumeScale));
    this.tone(big ? 95 : 130, 26, big ? 0.48 : 0.26, 'sine', (big ? 0.16 : 0.09) * v);
    this.noise(big ? 0.46 : 0.24, 'lowpass', big ? 680 : 900, 110, (big ? 0.14 : 0.08) * v);
  }

  playHeal(): void {
    if (!this.canPlay('heal', 420)) return;
    this.tone(587.33, 783.99, 0.14, 'sine', 0.032, 0);
    this.tone(880, 1046.5, 0.12, 'sine', 0.025, 0.06);
  }

  playFanfare(victory: boolean): void {
    if (!this.canPlay('fanfare', 800)) return;
    const notes = victory ? [392, 493.88, 587.33, 783.99] : [311.13, 277.18, 246.94, 196];
    notes.forEach((n, i) => {
      this.tone(n, n, 0.48, 'triangle', 0.085, i * 0.14);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
