import { logger } from '@/utils/logger.js';

const SCALES = {
  minorPent: [0, 3, 5, 7, 10],
  majorPent: [0, 2, 4, 7, 9],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10]
};

/** Adaptive beds: pad chords / arp walk / bass pulse / bell accents. */
const BEDS = Object.freeze({
  title:  { root: 146.83, scale: SCALES.minorPent, bpm: 60,  pad: true,  arp: 0.25, pulse: false, bell: 0.35 },
  haven:  { root: 196.00, scale: SCALES.majorPent, bpm: 84,  pad: true,  arp: 0.55, pulse: false, bell: 0.10 },
  battle: { root: 110.00, scale: SCALES.minor,     bpm: 112, pad: false, arp: 0.70, pulse: true,  bell: 0 },
  tower:  { root: 123.47, scale: SCALES.minor,     bpm: 120, pad: false, arp: 0.80, pulse: true,  bell: 0 },
  dark:   { root: 98.00,  scale: SCALES.phrygian,  bpm: 55,  pad: true,  arp: 0.15, pulse: false, bell: 0 }
});

/**
 * MusicEngine — 100% procedural adaptive music (zero assets).
 * Lookahead scheduler plays pad chords, random-walk arps, bass pulses
 * and bell accents per bed profile. Crossfades between beds.
 */
export class MusicEngine {
  constructor(ctx, busNode) {
    this.ctx = ctx;
    this.bus = busNode;
    this.bedGain = null;
    this.currentBed = null;
    this.timer = null;
    this.step = 0;
    this.nextStepTime = 0;
    this.walkIdx = 2;
  }

  startBed(id) {
    const cfg = BEDS[id];
    if (!cfg || !this.ctx || this.ctx.state !== 'running') return;
    if (this.currentBed === id) return;
    this.stopBed();
    this.currentBed = id;
    this.bedGain = this.ctx.createGain();
    this.bedGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    this.bedGain.gain.linearRampToValueAtTime(1, this.ctx.currentTime + 2);
    this.bedGain.connect(this.bus);
    this.step = 0;
    this.nextStepTime = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this._schedule(), 400);
    logger.info(`MusicEngine: adaptive bed [${id}] started.`);
  }

  stopBed(fadeSec = 1.5) {
    if (!this.currentBed) return;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    const g = this.bedGain;
    if (g && this.ctx) {
      g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, fadeSec / 3);
      setTimeout(() => { try { g.disconnect(); } catch (e) {} }, fadeSec * 1000 + 200);
    }
    this.currentBed = null;
    this.bedGain = null;
  }

  /** Temporary dip for stingers (victory, mythic cascade...). */
  duck(db = -6, ms = 1500) {
    if (!this.bedGain || !this.ctx) return;
    const g = this.bedGain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(Math.pow(10, db / 20), now, 0.05);
    g.setTargetAtTime(1, now + ms / 1000, 0.4);
  }

  _schedule() {
    const cfg = BEDS[this.currentBed];
    if (!cfg || !this.ctx) return;
    const stepDur = (60 / cfg.bpm) / 2; // 8th notes
    while (this.nextStepTime < this.ctx.currentTime + 0.8) {
      this._playStep(cfg, this.nextStepTime, this.step, stepDur);
      this.nextStepTime += stepDur;
      this.step++;
    }
  }

  _note(freq, t, dur, type, gain) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.bedGain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _freq(cfg, semis, oct = 0) {
    return cfg.root * Math.pow(2, semis / 12) * Math.pow(2, oct);
  }

  _playStep(cfg, t, step, stepDur) {
    const rnd = Math.random;
    if (cfg.pad && step % 8 === 0) {
      [0, cfg.scale[2], cfg.scale[4] ?? 7].forEach(s =>
        this._note(this._freq(cfg, s, 0), t, stepDur * 8, 'triangle', 0.045));
    }
    if (cfg.pulse && step % 2 === 0) {
      this._note(cfg.root / 2, t, 0.18, 'sine', step % 8 === 0 ? 0.16 : 0.10);
    }
    if (cfg.arp && rnd() < cfg.arp) {
      this.walkIdx = Math.max(0, Math.min(6, this.walkIdx + (rnd() < 0.5 ? -1 : 1)));
      const semi = cfg.scale[this.walkIdx % cfg.scale.length] + (this.walkIdx >= cfg.scale.length ? 12 : 0);
      this._note(this._freq(cfg, semi, 1), t, 0.35, 'sine', 0.05);
    }
    if (cfg.bell && step % 8 === 4 && rnd() < cfg.bell) {
      this._note(this._freq(cfg, cfg.scale[4] ?? 7, 2), t, 1.6, 'sine', 0.04);
    }
  }

  dispose() { this.stopBed(0.2); }
}
