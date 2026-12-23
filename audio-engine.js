/**
 * Matt-Xyl Studio Audio Engine (Web Audio API, zero external MP3 bloat).
 * Fm9 dark-luxury atmospheric chord drone matching ZARA W/END + scroll/orbit
 * reactive filter & volume + subtle glass/ceramic foley + automatic modal ducking.
 */
export class StudioAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.droneGain = null;
    this.filter = null;
    this.lfo = null;
    this.oscs = [];
    this.active = false;
    this.ducked = false;
    this.volume = 0.55;
    this.energy = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  _init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Warm dark resonant lowpass sculpting the Fm9 drone
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.6;
    filter.connect(master);
    this.filter = filter;

    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.22;
    droneGain.connect(filter);
    this.droneGain = droneGain;

    // Fm9 voicing anchored on F1 (43.65 Hz — exact ZARA landing fundamental!)
    // F1 (43.65), F2 (87.31), C3 (130.81), Ab3 (207.65), Eb4 (311.13), G4 (392.00)
    const voices = [
      { freq: 43.65, type: 'sine', gain: 0.42, detune: 0 },
      { freq: 87.31, type: 'triangle', gain: 0.26, detune: -3 },
      { freq: 130.81, type: 'sine', gain: 0.17, detune: 4 },
      { freq: 207.65, type: 'triangle', gain: 0.11, detune: -5 },
      { freq: 311.13, type: 'sine', gain: 0.06, detune: 6 },
      { freq: 392.00, type: 'sine', gain: 0.04, detune: -4 }
    ];

    for (const v of voices) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = v.type;
      osc.frequency.value = v.freq;
      osc.detune.value = v.detune;
      g.gain.value = v.gain;
      osc.connect(g);
      g.connect(droneGain);
      osc.start();
      this.oscs.push(osc);
    }

    // Slow organic breathing LFO on filter cutoff
    if (!this.reducedMotion) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.11;
      lfoGain.gain.value = 45;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.lfo = lfo;
    }
  }

  _targetGain() {
    if (!this.active) return 0.0001;
    const base = Math.max(0.0001, this.volume * 0.48);
    return this.ducked ? base * 0.08 : base;
  }

  async setEnabled(enabled) {
    if (enabled) {
      this._init();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          return false;
        }
      }
      this.active = true;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this._targetGain(), now, 0.22);
      this.playTick(520, 0.06);
      return true;
    } else {
      this.active = false;
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.16);
      }
      return false;
    }
  }

  async toggle() {
    return this.setEnabled(!this.active);
  }

  setVolume(norm) {
    this.volume = Math.max(0, Math.min(1, Number(norm) || 0));
    if (this.active && this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this._targetGain(), now, 0.08);
    }
  }

  setDucked(isDucked) {
    this.ducked = Boolean(isDucked);
    if (this.active && this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this._targetGain(), now, 0.18);
    }
  }

  /** Modulate filter shimmer & gentle swell from scroll velocity + 3D orbit speed */
  modulate(scrollVel, orbitVel) {
    if (!this.active || !this.ctx || !this.filter || !this.droneGain || this.ducked) return;
    const targetEnergy = Math.min(1, Math.abs(scrollVel) * 0.015 + Math.abs(orbitVel) * 0.9);
    this.energy += (targetEnergy - this.energy) * 0.08;
    const now = this.ctx.currentTime;
    const cutoff = 230 + this.energy * 640;
    this.filter.frequency.setTargetAtTime(cutoff, now, 0.12);
    this.droneGain.gain.setTargetAtTime(0.20 + this.energy * 0.14, now, 0.14);
  }

  /** Subtle ceramic/glass micro-click for hover & shader mode switches */
  playTick(freq = 840, duration = 0.045) {
    if (!this.active || !this.ctx || !this.masterGain || this.ducked) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.42, now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.12 * this.volume, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /** Deep restrained obsidian whoosh on cinema lightbox open or cap explode */
  playWhoosh(rising = true) {
    if (!this.active || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const dur = 0.34;
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.8;
    bp.frequency.setValueAtTime(rising ? 160 : 620, now);
    bp.frequency.exponentialRampToValueAtTime(rising ? 680 : 140, now + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16 * this.volume, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + dur + 0.02);
  }
}
