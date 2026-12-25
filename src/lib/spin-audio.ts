"use client";

/**
 * Lightweight Web Audio synthesizer for the Spin & Win wheel.
 * Uses one shared AudioContext (unlocked inside the user's click gesture)
 * so rapid peg ticks never leak contexts or stutter on mobile browsers.
 */
class SpinAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastTickAtMs = 0;

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioCtx();
      this.noiseBuffer = null;
    }
    return this.ctx;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.03));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        // Exponentially decaying noise spike for a crisp wooden/plastic flap click
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.22));
      }
      this.noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  /**
   * Call synchronously inside a click/tap handler so Safari & Chrome allow audio.
   */
  unlock(): void {
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => undefined);
      }
      this.ensureNoiseBuffer(ctx);
    } catch {
      // Ignore audio permission/hardware errors
    }
  }

  /**
   * Subtle rising chime/launch cue when the wheel starts spinning.
   */
  playSpinStart(): void {
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    } catch {
      // Ignore
    }
  }

  /**
   * Crisp peg-clack synchronized with each wheel divider crossing the pointer.
   * @param speedNorm 0 (nearly stopped) to 1 (peak launch speed)
   */
  playPegTick(speedNorm: number): void {
    try {
      const nowMs = performance.now();
      if (nowMs - this.lastTickAtMs < 30) return;
      this.lastTickAtMs = nowMs;

      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;
      const clamped = Math.max(0, Math.min(1, speedNorm));
      const now = ctx.currentTime;

      // 1) Crisp plastic/wood snap body
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      const baseFreq = 680 + clamped * 360;
      osc.type = "triangle";
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.028);
      const peakGain = 0.075 + (1 - clamped) * 0.055; // slightly firmer final slow clicks
      oscGain.gain.setValueAtTime(peakGain, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.036);

      // 2) Short filtered click transient
      const noiseBuf = this.ensureNoiseBuffer(ctx);
      if (noiseBuf) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(1900 + clamped * 900, now);
        filter.Q.setValueAtTime(2.6, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.065 + (1 - clamped) * 0.035, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(ctx.destination);
        src.start(now);
        src.stop(now + 0.028);
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Bright celebratory candy fanfare on winning a prize.
   */
  playWinFanfare(): void {
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      notes.forEach((freq, i) => {
        const t = now + i * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === notes.length - 1 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(i === notes.length - 1 ? 0.13 : 0.095, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + (i === notes.length - 1 ? 0.55 : 0.24));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.6);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Warm gentle cue for a no-prize ("Better Luck Next Time") slice.
   */
  playNoPrizeTone(): void {
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      [392, 329.63].forEach((freq, i) => {
        const t = now + i * 0.14;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.08, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Juicy rising jelly bloop/pop scaled by current combo streak.
   */
  playJellyPop(combo = 1): void {
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const pitchBoost = 1 + Math.min(combo - 1, 10) * 0.065;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(260 * pitchBoost, now);
      osc.frequency.exponentialRampToValueAtTime(640 * pitchBoost, now + 0.065);
      osc.frequency.exponentialRampToValueAtTime(340 * pitchBoost, now + 0.12);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch {
      // Ignore
    }
  }

  /**
   * Sparkling double-chime for popping a Golden Star Jelly (+3 pts).
   */
  playGoldenJellyPop(): void {
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      [659.25, 987.77, 1318.5].forEach((freq, i) => {
        const t = now + i * 0.045;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.1, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.25);
      });
    } catch {
      // Ignore
    }
  }

  /**
   * Gentle countdown beep for final 3 seconds of the arcade round.
   */
  playCountdownTick(finalZero = false): void {
    try {
      const ctx = this.getContext();
      if (!ctx || ctx.state !== "running") return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(finalZero ? 880 : 520, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (finalZero ? 0.2 : 0.09));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {
      // Ignore
    }
  }
}

export const spinAudio = new SpinAudioEngine();
