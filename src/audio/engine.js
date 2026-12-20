// One shared AudioContext for the whole app, with three buses (music,
// effects, ambience) under a master gain, and a hall reverb send.
// Browsers start audio suspended until the user interacts, so the engine
// resumes on the first click or key press.

import { loadAudioSettings, saveAudioSettings, busGains } from './settings.js';
import { hallImpulse } from './synth.js';

let engine = null;

export function getAudio() {
  if (!engine) engine = new AudioEngine();
  return engine;
}

export class AudioEngine {
  constructor() {
    this.settings = loadAudioSettings();
    this.buffers = new Map();
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    this.ok = !!AC;
    if (!this.ok) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });

    this.master = ctx.createGain();
    // a gentle bus compressor keeps cannon and charge peaks from clipping
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.knee.value = 12; this.comp.ratio.value = 4;
    this.comp.attack.value = 0.004; this.comp.release.value = 0.25;
    this.master.connect(this.comp).connect(ctx.destination);

    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.amb = ctx.createGain();
    this.music.connect(this.master);
    this.sfx.connect(this.master);
    this.amb.connect(this.sfx);

    // hall reverb: one per bus so each volume slider also scales its own echo
    const ir = hallImpulse(ctx.sampleRate, 3.2, 7);
    const irb = ctx.createBuffer(2, ir[0].length, ctx.sampleRate);
    irb.copyToChannel(ir[0], 0); irb.copyToChannel(ir[1], 1);
    const verb = (bus, level) => {
      const send = ctx.createGain(), conv = ctx.createConvolver(), ret = ctx.createGain();
      conv.buffer = irb; ret.gain.value = level;
      send.connect(conv).connect(ret).connect(bus);
      return send;
    };
    this.musicVerb = verb(this.music, 0.6);
    this.sfxVerb = verb(this.sfx, 0.35);

    this.apply(true);

    const resume = () => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) globalThis.addEventListener?.(ev, resume, { capture: true });
  }

  get running() { return this.ok && this.ctx.state === 'running'; }
  get now() { return this.ok ? this.ctx.currentTime : 0; }

  /** Push the current settings to the bus gains (smoothly unless `instant`). */
  apply(instant = false) {
    if (!this.ok) return;
    const g = busGains(this.settings), t = this.ctx.currentTime;
    const set = (p, v) => (instant ? (p.value = v) : p.setTargetAtTime(v, t, 0.06));
    set(this.master.gain, g.master);
    set(this.music.gain, g.music);
    set(this.sfx.gain, g.sfx);
  }

  update(patch) {
    this.settings = saveAudioSettings({ ...this.settings, ...patch });
    this.apply();
    return this.settings;
  }

  toggleMute() { return this.update({ muted: !this.settings.muted }).muted; }

  /** Render (once) and cache a sound as an AudioBuffer. make(sampleRate) -> Float32Array. */
  buffer(key, make) {
    if (!this.ok) return null;
    let b = this.buffers.get(key);
    if (!b) {
      const data = make(this.ctx.sampleRate);
      b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      b.copyToChannel(data, 0);
      this.buffers.set(key, b);
    }
    return b;
  }

  /**
   * Play a buffer once. opts: { at, gain, pan, rate, cutoff, bus, verb }.
   * Returns the source node, or null when audio is not available.
   */
  play(buf, { at = 0, gain = 1, pan = 0, rate = 1, cutoff = 0, bus = this.sfx, verb = 0 } = {}) {
    if (!this.running || !buf || gain <= 0.0005) return null;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.playbackRate.value = rate;
    let node = src;
    if (cutoff > 0 && cutoff < 16000) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
      node = node.connect(f);
    }
    const g = ctx.createGain(); g.gain.value = gain;
    node = node.connect(g);
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
    node.connect(bus);
    if (verb > 0) { const v = ctx.createGain(); v.gain.value = verb; node.connect(v).connect(bus === this.sfx || bus === this.amb ? this.sfxVerb : this.musicVerb); }
    src.start(Math.max(ctx.currentTime, at || 0));
    return src;
  }
}
