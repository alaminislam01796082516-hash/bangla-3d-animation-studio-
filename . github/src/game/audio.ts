/**
 * Procedural Web Audio synthesizer for rural Bangladeshi bus experience:
 * diesel idle/RPM engine, authentic multi-tone air-horn ("প্যাঁ-পোঁ"),
 * pneumatic door slide, suspension pothole thuds, gravel roll, and conductor bell.
 */
export class BusAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private initialized = false;
  private hornActive = false;
  private hornTimer = 0;
  private hornStopFns: Array<() => void> = [];

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.04);
    }
  }

  public unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);

      // Shared white noise buffer
      const bufLen = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Vintage diesel engine oscillators
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 180;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 34;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 68;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Gravel / kacha dirt road rolling noise
      const gravelSrc = this.ctx.createBufferSource();
      gravelSrc.buffer = this.noiseBuffer;
      gravelSrc.loop = true;
      const gravelFilter = this.ctx.createBiquadFilter();
      gravelFilter.type = 'bandpass';
      gravelFilter.frequency.value = 360;
      gravelFilter.Q.value = 0.9;
      this.gravelGain = this.ctx.createGain();
      this.gravelGain.gain.value = 0;
      gravelSrc.connect(gravelFilter);
      gravelFilter.connect(this.gravelGain);
      this.gravelGain.connect(this.masterGain);
      gravelSrc.start();

      this.initialized = true;
    } catch {
      // Gracefully disable audio if unsupported
    }
  }

  public updateEngine(speedKmh: number, throttle: number, active: boolean, dt: number) {
    if (!this.initialized || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.engineFilter || !this.gravelGain) {
      return;
    }
    const t = this.ctx.currentTime;
    const targetVol = active ? 0.14 + throttle * 0.09 + Math.min(0.08, speedKmh * 0.0014) : 0.0;
    this.engineGain.gain.setTargetAtTime(targetVol, t, 0.08);

    // Classic gear-stepped diesel RPM curve
    const absSpeed = Math.abs(speedKmh);
    const gearMod = absSpeed < 18 ? absSpeed / 18 : absSpeed < 38 ? (absSpeed - 14) / 26 : absSpeed < 60 ? (absSpeed - 32) / 30 : (absSpeed - 52) / 38;
    const chug = Math.sin(t * 24) * (active && absSpeed < 4 ? 2.4 : 0.7);
    const baseHz = 32 + Math.max(0, Math.min(1.2, gearMod)) * 38 + throttle * 14 + chug;
    this.engineOsc1.frequency.setTargetAtTime(baseHz, t, 0.07);
    this.engineOsc2.frequency.setTargetAtTime(baseHz * 2.02, t, 0.07);
    this.engineFilter.frequency.setTargetAtTime(140 + throttle * 210 + absSpeed * 2.6, t, 0.08);

    const gravelVol = active ? Math.min(0.14, absSpeed * 0.0022) : 0;
    this.gravelGain.gain.setTargetAtTime(gravelVol, t, 0.1);

    // Handle sustained multi-tone Bangladeshi horn pattern while held
    if (this.hornActive) {
      this.hornTimer += dt;
      if (this.hornTimer > 0.72) {
        this.hornTimer = 0;
        this.triggerAirHornBurst(0.28, 392, 494);
      }
    }
  }

  public setHorn(active: boolean) {
    if (active === this.hornActive) return;
    this.hornActive = active;
    if (active) {
      this.unlock();
      this.hornTimer = 0;
      this.triggerAirHornBurst(0.26, 370, 466);
      window.setTimeout(() => {
        if (this.hornActive) this.triggerAirHornBurst(0.32, 415, 523);
      }, 210);
    } else {
      for (const fn of this.hornStopFns) fn();
      this.hornStopFns = [];
    }
  }

  /** Classic bright dual-tone brassy Bangladeshi bus air horn ("প্যাঁ-পোঁ!") */
  private triggerAirHornBurst(duration: number, f1: number, f2: number) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 920;
    filter.Q.value = 2.0;

    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const oscC = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscC.type = 'square';

    oscA.frequency.setValueAtTime(f1 * 0.96, t);
    oscA.frequency.exponentialRampToValueAtTime(f1, t + 0.04);
    oscB.frequency.setValueAtTime(f2 * 0.97, t);
    oscB.frequency.exponentialRampToValueAtTime(f2, t + 0.04);
    oscC.frequency.setValueAtTime(f1 * 0.5, t);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.24, t + 0.025);
    gain.gain.setValueAtTime(0.21, t + duration * 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    oscA.connect(filter);
    oscB.connect(filter);
    oscC.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    oscA.start(t);
    oscB.start(t);
    oscC.start(t);
    oscA.stop(t + duration + 0.03);
    oscB.stop(t + duration + 0.03);
    oscC.stop(t + duration + 0.03);

    const stopNow = () => {
      try {
        gain.gain.cancelScheduledValues(this.ctx!.currentTime);
        gain.gain.setTargetAtTime(0.0001, this.ctx!.currentTime, 0.02);
      } catch {
        // Ignore already stopped
      }
    };
    this.hornStopFns.push(stopNow);
  }

  public playSuspensionThud(severity: number) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const s = Math.max(0.15, Math.min(1, severity));
    const t = this.ctx.currentTime;

    // Deep chassis thump
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92 + s * 28, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.14);
    g.gain.setValueAtTime(0.28 * s, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);

    // Metallic body rattle burst
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 1150;
      filt.Q.value = 3.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.09 * s, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(filt);
      filt.connect(ng);
      ng.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.13);
    }
  }

  public playCollisionImpact(severity: number) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const s = Math.max(0.25, Math.min(1, severity));
    const t = this.ctx.currentTime;

    // Heavy low-end impact thud
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115 + s * 35, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.22);
    g.gain.setValueAtTime(0.36 * s, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);

    // Metallic crunch noise
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 820;
      filt.Q.value = 1.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.24 * s, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      src.connect(filt);
      filt.connect(ng);
      ng.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.21);
    }

    // Brief startled traffic horn toot
    if (s > 0.35) {
      this.triggerAirHornBurst(0.16, 440, 554);
    }
  }

  public playDoorToggle(opening: boolean) {
    if (!this.ctx || !this.masterGain || this.muted || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(opening ? 620 : 940, t);
    filt.frequency.exponentialRampToValueAtTime(opening ? 1320 : 480, t + 0.34);
    filt.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.42);
  }

  public playBellChime() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    for (const [offset, freq] of [
      [0, 1860],
      [0.11, 2090],
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + offset);
      g.gain.setValueAtTime(0.08, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + offset);
      osc.stop(t + offset + 0.24);
    }
  }

  public dispose() {
    this.hornActive = false;
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
  }
}
