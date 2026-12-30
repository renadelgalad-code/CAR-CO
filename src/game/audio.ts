/**
 * Realistic Porsche boxer-inspired Web Audio engine synthesizer.
 * Uses warm low-frequency sine/triangle harmonics + gentle brown-noise exhaust air
 * + realistic 6-speed PDK upshift rev sweep (zero harsh sawtooth buzz!).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Boxer engine voice
  private oscFund: OscillatorNode | null = null;
  private oscHalf: OscillatorNode | null = null;
  private oscFifth: OscillatorNode | null = null;
  private oscOct: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Soft exhaust/air rumble & subtle rubber brake friction
  private exhaustFilter: BiquadFilterNode | null = null;
  private exhaustGain: GainNode | null = null;
  private brakeFilter: BiquadFilterNode | null = null;
  private brakeGain: GainNode | null = null;

  private muted = false;
  private initialized = false;
  private smoothRpm = 0.14;
  private lastGear = 1;

  get isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.36;
      master.connect(ctx.destination);

      // Gentle master soft-clipper compressor so sound is rich and warm
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 3;
      comp.connect(master);

      // Boxer low-end engine filter (warm & throaty, NEVER raspy or buzzing!)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 210;
      engineFilter.Q.value = 1.1;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;

      // Fundamental + sub-octave rumble + subtle 1.5x boxer interval + warm 2x harmonic
      const oscFund = ctx.createOscillator();
      oscFund.type = 'triangle';
      oscFund.frequency.value = 58;

      const oscHalf = ctx.createOscillator();
      oscHalf.type = 'sine';
      oscHalf.frequency.value = 29;

      const oscFifth = ctx.createOscillator();
      oscFifth.type = 'sine';
      oscFifth.frequency.value = 87;

      const oscOct = ctx.createOscillator();
      oscOct.type = 'triangle';
      oscOct.frequency.value = 116;

      const gFund = ctx.createGain();
      gFund.gain.value = 0.48;
      const gHalf = ctx.createGain();
      gHalf.gain.value = 0.36;
      const gFifth = ctx.createGain();
      gFifth.gain.value = 0.14;
      const gOct = ctx.createGain();
      gOct.gain.value = 0.10;

      oscFund.connect(gFund).connect(engineFilter);
      oscHalf.connect(gHalf).connect(engineFilter);
      oscFifth.connect(gFifth).connect(engineFilter);
      oscOct.connect(gOct).connect(engineFilter);
      engineFilter.connect(engineGain).connect(comp);

      oscFund.start();
      oscHalf.start();
      oscFifth.start();
      oscOct.start();

      // Warm brown-noise buffer for real exhaust airflow & soft tire road friction
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
        data[i] *= 2.8;
      }

      const exhaustSrc = ctx.createBufferSource();
      exhaustSrc.buffer = noiseBuf;
      exhaustSrc.loop = true;

      const exhaustFilter = ctx.createBiquadFilter();
      exhaustFilter.type = 'bandpass';
      exhaustFilter.frequency.value = 160;
      exhaustFilter.Q.value = 0.9;

      const exhaustGain = ctx.createGain();
      exhaustGain.gain.value = 0;
      exhaustSrc.connect(exhaustFilter).connect(exhaustGain).connect(comp);
      exhaustSrc.start();

      const brakeSrc = ctx.createBufferSource();
      brakeSrc.buffer = noiseBuf;
      brakeSrc.loop = true;

      const brakeFilter = ctx.createBiquadFilter();
      brakeFilter.type = 'bandpass';
      brakeFilter.frequency.value = 420;
      brakeFilter.Q.value = 1.4;

      const brakeGain = ctx.createGain();
      brakeGain.gain.value = 0;
      brakeSrc.connect(brakeFilter).connect(brakeGain).connect(comp);
      brakeSrc.start();

      this.ctx = ctx;
      this.masterGain = master;
      this.oscFund = oscFund;
      this.oscHalf = oscHalf;
      this.oscFifth = oscFifth;
      this.oscOct = oscOct;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;
      this.exhaustFilter = exhaustFilter;
      this.exhaustGain = exhaustGain;
      this.brakeFilter = brakeFilter;
      this.brakeGain = brakeGain;
      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.36, this.ctx.currentTime, 0.04);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  updateDrive(speedKmh: number, braking: boolean, active: boolean): void {
    if (
      !this.ctx ||
      !this.oscFund ||
      !this.oscHalf ||
      !this.oscFifth ||
      !this.oscOct ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.exhaustFilter ||
      !this.exhaustGain ||
      !this.brakeFilter ||
      !this.brakeGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const clampedSpeed = Math.max(0, Math.min(180, speedKmh));

    // Realistic 6-speed PDK gear ratios (shifts cleanly around 28, 54, 82, 114, 146 km/h)
    const thresholds = [0, 28, 54, 82, 114, 146, 200];
    let gear = 1;
    for (let g = 1; g <= 6; g++) {
      if (clampedSpeed >= thresholds[g - 1]) gear = g;
    }
    const low = thresholds[gear - 1];
    const high = thresholds[gear];
    const gearPos = Math.max(0, Math.min(1, (clampedSpeed - low) / Math.max(1, high - low)));

    // Crisp smooth RPM rise across gear (idle ~0.16, upshift drop to ~0.46)
    const targetRpm = clampedSpeed < 3 ? 0.14 : 0.34 + gearPos * 0.62 - (braking ? 0.12 : 0);
    const rate = gear !== this.lastGear ? 0.18 : 0.09;
    this.lastGear = gear;
    this.smoothRpm += (targetRpm - this.smoothRpm) * rate;

    // Warm Porsche boxer firing frequency (~42 Hz idle -> ~148 Hz near redline)
    const baseFreq = 42 + this.smoothRpm * 106;
    this.oscFund.frequency.setTargetAtTime(baseFreq, now, 0.045);
    this.oscHalf.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.045);
    this.oscFifth.frequency.setTargetAtTime(baseFreq * 1.498, now, 0.045);
    this.oscOct.frequency.setTargetAtTime(baseFreq * 2.0, now, 0.045);

    const openCutoff = active ? 155 + this.smoothRpm * 340 : 120;
    this.engineFilter.frequency.setTargetAtTime(openCutoff, now, 0.06);

    const vol = active ? 0.08 + this.smoothRpm * 0.11 : 0.025;
    this.engineGain.gain.setTargetAtTime(vol, now, 0.08);

    // Exhaust/road air rumble swells naturally with speed
    const speedNorm = clampedSpeed / 160;
    this.exhaustFilter.frequency.setTargetAtTime(110 + speedNorm * 280, now, 0.08);
    this.exhaustGain.gain.setTargetAtTime(active ? 0.04 + speedNorm * 0.12 : 0.01, now, 0.1);

    // Subtle soft rubber-on-tarmac brake friction (NO ear-piercing screech!)
    const brakeAmt = active && braking && clampedSpeed > 18 ? Math.min(0.11, clampedSpeed / 900) : 0;
    this.brakeFilter.frequency.setTargetAtTime(340 + speedNorm * 260, now, 0.06);
    this.brakeGain.gain.setTargetAtTime(brakeAmt, now, 0.05);
  }

  playCorrect(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + i * 0.06;
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playWrong(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [220, 165].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.14;
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.85, t + 0.22);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  playDoorLatch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.09);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playBump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.13);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
