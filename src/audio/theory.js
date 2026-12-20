// Music theory for the procedural score: church modes, chord progressions,
// melody writing and drum patterns. Pure and seeded, so every phrase can be
// regenerated and tested.

import { rngFor } from './synth.js';

export const MODES = {
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  ionian: [0, 2, 4, 5, 7, 9, 11]
};

export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** MIDI note of scale degree `deg` (0-based, may be negative or past the octave). */
export function degreeToMidi(root, mode, deg) {
  const s = MODES[mode] || MODES.aeolian;
  const o = Math.floor(deg / 7), i = ((deg % 7) + 7) % 7;
  return root + 12 * o + s[i];
}

/** Triad on scale degree `deg`: root, third and fifth inside the mode. */
export function triad(root, mode, deg) {
  return [deg, deg + 2, deg + 4].map(d => degreeToMidi(root, mode, d));
}

/**
 * Each piece of the score. Progressions are chord degrees, one chord per bar.
 * Root 50 = D3, so everything sits in D: the warm, old sound of many period tunes.
 */
export const PIECES = {
  title: { root: 50, mode: 'dorian', bpm: 66, progression: [0, 6, 3, 0, 5, 6, 4, 0] },
  battle: { root: 50, mode: 'aeolian', bpm: 88, progression: [0, 5, 2, 6, 0, 5, 3, 4] },
  victory: { root: 50, mode: 'mixolydian', bpm: 72, progression: [0, 3, 6, 0] }
};

/**
 * One melodic phrase over a chord progression, as notes on a 16th-note grid.
 * Strong beats land on chord tones; the line moves mostly by step and resolves
 * to the tonic. Returns [{ step, len, deg }] with step counted from the phrase start.
 */
export function makePhrase(seed, progression, { stepsPerBar = 16, density = 0.5, low = -1, high = 9 } = {}) {
  const r = rngFor(seed);
  const notes = [];
  let deg = 4 + ((r() * 3) | 0);
  const bars = progression.length;
  for (let b = 0; b < bars; b++) {
    const chord = progression[b];
    const tones = [chord, chord + 2, chord + 4, chord + 7, chord - 3].filter(d => d >= low && d <= high);
    let s = 0;
    while (s < stepsPerBar) {
      const strong = s % 8 === 0;
      // note lengths: long on strong beats, shorter as density rises
      const lens = strong ? [8, 6, 4] : density > 0.6 ? [2, 2, 4, 3] : [4, 4, 2, 6];
      let len = lens[(r() * lens.length) | 0];
      len = Math.min(len, stepsPerBar - s);
      if (!strong && r() > 0.35 + density * 0.6) { s += len; continue; } // breathe
      if (strong) {
        // nearest chord tone to where the line is
        deg = tones.reduce((best, t) => Math.abs(t - deg) < Math.abs(best - deg) ? t : best, tones[0]);
      } else {
        const stepBy = r() < 0.75 ? (r() < 0.5 ? -1 : 1) : (r() < 0.5 ? -2 : 2);
        deg = Math.max(low, Math.min(high, deg + stepBy));
      }
      notes.push({ step: b * stepsPerBar + s, len, deg });
      s += len;
    }
  }
  // land on the tonic (or its octave) at the end of the phrase
  if (notes.length) {
    const last = notes[notes.length - 1];
    last.deg = Math.abs(last.deg - 7) < Math.abs(last.deg) ? 7 : 0;
  }
  return notes;
}

/**
 * War drum pattern for one bar on a 16-step grid, by intensity 0..1.
 * Returns [{ step, kind, vel }]. Quiet battles get a heartbeat; full melee a pounding ostinato.
 */
export function drumPattern(intensity, seed = 1) {
  const r = rngFor(seed);
  const hits = [];
  const add = (step, kind, vel) => hits.push({ step, kind, vel });
  add(0, 'taiko', 1);
  if (intensity > 0.12) add(8, 'taiko', 0.8);
  if (intensity > 0.3) { add(6, 'tom', 0.6); add(14, 'tom', 0.7); }
  if (intensity > 0.45) { add(10, 'taiko', 0.7); add(11, 'tom', 0.5); }
  if (intensity > 0.6) for (let s = 2; s < 16; s += 4) add(s, 'frame', 0.45 + r() * 0.2);
  if (intensity > 0.78) { add(12, 'taiko', 0.9); add(13, 'tom', 0.6); add(15, 'tom', 0.7); for (let s = 1; s < 16; s += 2) add(s, 'rim', 0.25 + r() * 0.15); }
  return hits.sort((a, b) => a.step - b.step);
}

/**
 * Smoothed battle intensity 0..1 from the rate of blows and deaths.
 * Rises fast when fighting starts, falls away slowly so the music does not pump.
 */
export function easeIntensity(current, eventsPerSec, dt) {
  const target = 1 - Math.exp(-Math.max(0, eventsPerSec) / 35);
  const tau = target > current ? 2 : 9;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / tau));
}
