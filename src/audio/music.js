// Procedural medieval score. A look-ahead sequencer plays three pieces:
//  title   - D dorian: drone, lute arpeggios, a wandering flute, soft choir
//  battle  - D aeolian: war drums, string ostinato, choir and horn melody,
//            layered by how fierce the fighting is
//  victory - D mixolydian: horn fanfare over a swelling choir
// Instruments are synthesized live (oscillators) or rendered once (plucks,
// horns, drums) and pitched from cache.

import * as S from './synth.js';
import { PIECES, degreeToMidi, triad, midiToHz, makePhrase, drumPattern } from './theory.js';

const LOOKAHEAD = 0.35;

export class MusicDirector {
  constructor(engine) {
    this.e = engine;
    this.piece = null; this.name = null;
    this.intensity = 0;
    this.seed = 1 + ((Math.random() * 1000) | 0);
    if (!engine.ok) return;
    this.out = engine.ctx.createGain();
    this.out.connect(engine.music);
    this.timer = setInterval(() => this.tick(), 40);
  }

  /** Switch piece: 'title' | 'battle' | 'victory' | null (silence). */
  play(name) {
    if (!this.e.ok || name === this.name) return;
    this.name = name;
    const ctx = this.e.ctx, t = ctx.currentTime;
    // fade the old piece out on its own gain, start the new one on a fresh gain
    const old = this.out;
    old.gain.setTargetAtTime(0, t, 0.8);
    setTimeout(() => old.disconnect(), 4000);
    this.out = ctx.createGain();
    this.out.gain.value = 1;
    this.out.connect(this.e.music);
    this.piece = name ? PIECES[name] : null;
    this.step = 0;
    this.nextTime = t + 0.15;
    this.phraseNo = -1;
    if (name === 'victory') this.fanfare(this.nextTime + 0.1);
  }

  setIntensity(v) { this.intensity = Math.max(0, Math.min(1, v)); }

  tick() {
    if (!this.piece || !this.e.running) return;
    const now = this.e.now;
    if (this.nextTime < now - 0.5) this.nextTime = now + 0.05; // tab was asleep; do not burst
    const stepDur = 60 / this.piece.bpm / 4;
    while (this.nextTime < now + LOOKAHEAD) {
      this.schedule(this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
  }

  // ------------------------------------------------------------ sequencing

  schedule(step, t, sd) {
    const P = this.piece, prog = P.progression;
    const barLen = 16, phraseLen = barLen * prog.length;
    const inPhrase = step % phraseLen, bar = (inPhrase / barLen) | 0, s = inPhrase % barLen;
    const phraseNo = Math.floor(step / phraseLen);
    if (phraseNo !== this.phraseNo) {
      this.phraseNo = phraseNo;
      const dens = this.name === 'battle' ? 0.45 + this.intensity * 0.4 : 0.4;
      this.melody = new Map(makePhrase(this.seed + phraseNo * 7, prog, { density: dens }).map(n => [n.step, n]));
    }
    const chord = prog[bar];
    const I = this.intensity;
    const barDur = sd * barLen;

    if (this.name === 'title') {
      if (s === 0) {
        this.drone(P, t, barDur, 0.11);
        this.choir(triad(P.root + 12, P.mode, chord), t, barDur, 0.05);
      }
      // lute: rising then falling broken chord in eighths
      if (s % 2 === 0) {
        const pat = [0, 2, 4, 7, 9, 7, 4, 2];
        const deg = chord + pat[(s / 2) | 0];
        this.lute(degreeToMidi(P.root + 12, P.mode, deg), t, 0.15);
      }
      const n = this.melody.get(inPhrase);
      if (n && phraseNo % 2 === 1) this.flute(degreeToMidi(P.root + 24, P.mode, n.deg), t, n.len * sd, 0.07);
    } else if (this.name === 'battle') {
      if (s === 0) {
        this.drone(P, t, barDur, 0.09 + I * 0.05);
        this.choir(triad(P.root + 12, P.mode, chord), t, barDur, 0.035 + I * 0.05);
        const pat = drumPattern(Math.max(0.1, I), this.seed + bar);
        for (const h of pat) this.drum(h.kind, t + h.step * sd, h.vel * (0.18 + I * 0.17));
      }
      // low strings: driving ostinato, faster as the fight heats up
      const every = I > 0.6 ? 1 : I > 0.25 ? 2 : 4;
      if (s % every === 0) {
        const pat = [0, 0, 4, 0, 7, 0, 4, 3];
        const deg = chord + pat[(s / every) % pat.length | 0];
        this.strings(degreeToMidi(P.root - 12, P.mode, deg), t, sd * every * 0.8, 0.05 + I * 0.06);
      }
      // horns take the tune once the lines meet
      const n = this.melody.get(inPhrase);
      if (n && I > 0.35) this.horn(degreeToMidi(P.root, P.mode, n.deg), t, n.len * sd, 0.07 + I * 0.07);
      else if (n && I <= 0.35 && phraseNo % 2 === 0) this.flute(degreeToMidi(P.root + 12, P.mode, n.deg), t, n.len * sd, 0.045);
    } else if (this.name === 'victory') {
      if (s === 0) {
        this.drone(P, t, barDur, 0.1);
        this.choir(triad(P.root + 12, P.mode, chord), t, barDur, 0.07);
      }
      if (s % 4 === 0) this.lute(degreeToMidi(P.root + 12, P.mode, chord + [0, 4, 7, 4][s / 4]), t, 0.12);
    }
  }

  fanfare(t) {
    const P = PIECES.victory;
    // a rising call, then the tonic chord held
    const call = [[0, 0.3], [4, 0.3], [7, 0.6], [4, 0.3], [7, 1.6]];
    let at = t;
    for (const [deg, len] of call) { this.horn(degreeToMidi(P.root + 12, P.mode, deg), at, len * 0.95, 0.16); at += len; }
    for (const m of triad(P.root, P.mode, 0)) this.horn(m, at, 2.4, 0.09);
    this.drum('taiko', t, 0.35); this.drum('taiko', at, 0.4);
  }

  // ------------------------------------------------------------ instruments

  env(g, t, dur, peak, attack, release) {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setValueAtTime(peak, t + Math.max(attack, dur));
    g.gain.setTargetAtTime(0, t + Math.max(attack, dur), release / 3);
  }

  osc(type, hz, t, stop, detune = 0) {
    const o = this.e.ctx.createOscillator();
    o.type = type; o.frequency.value = hz; o.detune.value = detune;
    o.start(t); o.stop(stop);
    return o;
  }

  send(node, amount) {
    const v = this.e.ctx.createGain(); v.gain.value = amount;
    node.connect(v).connect(this.e.musicVerb);
  }

  /** Low bowed drone on the tonic and fifth, like a hurdy-gurdy or organum. */
  drone(P, t, dur, gain) {
    const ctx = this.e.ctx, stop = t + dur + 2;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.8;
    const g = ctx.createGain();
    for (const m of [P.root - 12, P.root - 5]) for (const det of [-6, 6]) this.osc('sawtooth', midiToHz(m), t, stop, det).connect(lp);
    lp.connect(g).connect(this.out);
    this.send(g, 0.3);
    this.env(g, t, dur, gain, 0.9, 1.6);
  }

  /** Choir "aah": detuned saws through vowel formants, slow swell. */
  choir(midis, t, dur, gain) {
    const ctx = this.e.ctx, stop = t + dur + 3;
    const mix = ctx.createGain(); mix.gain.value = 0.5;
    for (const m of midis) for (const det of [-9, 0, 9]) this.osc('sawtooth', midiToHz(m), t, stop, det + (Math.random() - 0.5) * 6).connect(mix);
    const g = ctx.createGain();
    [[730, 1, 9], [1090, 0.55, 10], [2440, 0.3, 12]].forEach(([f, a, q]) => {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const ga = ctx.createGain(); ga.gain.value = a * 3;
      mix.connect(bp).connect(ga).connect(g);
    });
    g.connect(this.out);
    this.send(g, 0.9);
    this.env(g, t, dur, gain, 1.1, 2.2);
  }

  /** Low strings, short and accented. */
  strings(midi, t, dur, gain) {
    const ctx = this.e.ctx, stop = t + dur + 0.4;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(2200, t); lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = ctx.createGain();
    for (const det of [-8, 8]) this.osc('sawtooth', midiToHz(midi), t, stop, det).connect(lp);
    lp.connect(g).connect(this.out);
    this.send(g, 0.25);
    this.env(g, t, dur, gain, 0.012, 0.15);
  }

  /** Wooden flute: soft sine with a breathy edge and delayed vibrato. */
  flute(midi, t, dur, gain) {
    const ctx = this.e.ctx, stop = t + dur + 0.6, hz = midiToHz(midi);
    const o = this.osc('triangle', hz, t, stop);
    const o2 = this.osc('sine', hz * 2, t, stop);
    const lfo = this.osc('sine', 5.2, t, stop);
    const lg = ctx.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(hz * 0.006, t + Math.min(0.6, dur));
    lfo.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
    const g = ctx.createGain();
    const h = ctx.createGain(); h.gain.value = 0.18;
    o.connect(g); o2.connect(h).connect(g);
    g.connect(this.out);
    this.send(g, 0.7);
    this.env(g, t, dur * 0.92, gain, 0.07, 0.25);
  }

  lute(midi, t, gain) {
    const b = this.e.buffer(`lute${midi}`, (sr) => S.pluck(sr, midiToHz(midi), 2.2, midi, { bright: 0.4, decay: 0.997 }));
    this.e.play(b, { at: t, gain, bus: this.out, verb: 0.5, pan: (Math.random() - 0.5) * 0.4 });
  }

  horn(midi, t, dur, gain) {
    const len = Math.max(0.3, Math.round(dur * 4) / 4);
    const b = this.e.buffer(`horn${midi}_${len}`, (sr) => S.hornNote(sr, midiToHz(midi), len + 0.2, midi));
    this.e.play(b, { at: t, gain, bus: this.out, verb: 0.6 });
  }

  drum(kind, t, gain) {
    const b = this.e.buffer(`drum_${kind}`, (sr) => S.drumHit(sr, kind, 3));
    this.e.play(b, { at: t, gain, bus: this.out, verb: kind === 'taiko' ? 0.5 : 0.3, rate: 0.97 + Math.random() * 0.06 });
  }

  dispose() {
    clearInterval(this.timer);
    this.play(null);
  }
}
