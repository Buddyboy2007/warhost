// Offline sound synthesis: every battle sound and instrument hit is rendered
// here into plain Float32Arrays from noise, oscillators and filters, so the
// game ships no audio files. Pure functions (sample rate + seeded random in,
// samples out), which keeps them testable outside the browser.

import { mulberry32 } from '../game/sim.js';

export const rngFor = (seed) => mulberry32((seed * 2654435761) >>> 0);

const TAU = Math.PI * 2;

/** Scale so the loudest sample sits at `peak`. */
export function normalize(d, peak = 0.9) {
  let m = 0;
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  if (m > 0) { const k = peak / m; for (let i = 0; i < d.length; i++) d[i] *= k; }
  return d;
}

/** Short fades at both ends so a one-shot never clicks. */
function declick(d, sr, ms = 3) {
  const n = Math.min(d.length >> 1, Math.round(sr * ms / 1000));
  for (let i = 0; i < n; i++) { const g = i / n; d[i] *= g; d[d.length - 1 - i] *= g; }
  return d;
}

/**
 * Chamberlin state-variable filter over a buffer, in place.
 * fc: Hz or a function of the sample index; mode: 'lp' | 'bp' | 'hp'.
 */
export function svf(d, sr, fc, q = 0.7, mode = 'lp') {
  let lp = 0, bp = 0;
  const damp = 1 / Math.max(0.5, q);
  const fixed = typeof fc === 'number' ? 2 * Math.sin(Math.PI * Math.min(fc, sr / 6) / sr) : 0;
  for (let i = 0; i < d.length; i++) {
    const f = fixed || 2 * Math.sin(Math.PI * Math.min(fc(i), sr / 6) / sr);
    const hp = d[i] - lp - damp * bp;
    bp += f * hp; lp += f * bp;
    d[i] = mode === 'lp' ? lp : mode === 'bp' ? bp : hp;
  }
  return d;
}

function noise(n, r) {
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
  return d;
}

function brownNoise(n, r) {
  const d = new Float32Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) { last = (last + 0.02 * (r() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  return d;
}

/** Mix src into dst at offset, wrapping round the end (for seamless loops). */
function mixWrap(dst, src, at, gain = 1) {
  const n = dst.length;
  for (let i = 0; i < src.length; i++) dst[(at + i) % n] += src[i] * gain;
}

function mixAt(dst, src, at, gain = 1) {
  for (let i = 0; i < src.length && at + i < dst.length; i++) if (at + i >= 0) dst[at + i] += src[i] * gain;
}

// ------------------------------------------------------------------ weapons

/** Sword on sword or mail: inharmonic metal partials ringing out after a bright tick. */
export function clash(sr, seed) {
  const r = rngFor(seed);
  const dur = 0.55 + r() * 0.4, n = Math.round(sr * dur);
  const d = new Float32Array(n);
  const base = 1500 + r() * 1300;
  const ratios = [1, 1.43 + r() * 0.1, 2.11 + r() * 0.15, 2.76, 3.52 + r() * 0.2, 4.6, 5.9];
  ratios.forEach((ra, k) => {
    const f = base * ra * (1 + (r() - 0.5) * 0.02), beat = 1 + r() * 6;
    const amp = (0.9 / (1 + k * 0.6)) * (0.6 + r() * 0.6);
    const tau = (0.06 + r() * 0.28) / (1 + k * 0.25);
    const ph = r() * TAU;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] += amp * Math.exp(-t / tau) * Math.sin(TAU * f * t + ph) * (0.8 + 0.2 * Math.cos(TAU * beat * t));
    }
  });
  // the hit itself: a few ms of bright noise
  const click = svf(noise(Math.round(sr * 0.012), r), sr, 2500, 0.7, 'hp');
  for (let i = 0; i < click.length; i++) d[i] += click[i] * (1 - i / click.length) * 1.4;
  return declick(normalize(d, 0.85), sr);
}

/** Blade into a body: dull, wet low thud with no ring. */
export function flesh(sr, seed) {
  const r = rngFor(seed);
  const n = Math.round(sr * (0.18 + r() * 0.08));
  const d = svf(noise(n, r), sr, 380 + r() * 300, 1.2, 'lp');
  const f0 = 90 + r() * 40;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    d[i] = d[i] * Math.exp(-t / 0.05) * 3 + Math.sin(TAU * f0 * t * (1 - t)) * Math.exp(-t / 0.04) * 0.6;
  }
  return declick(normalize(d, 0.8), sr);
}

/** Blow on a wooden shield: woody knock plus a low body thump. */
export function shieldBlock(sr, seed) {
  const r = rngFor(seed);
  const n = Math.round(sr * 0.3);
  const d = svf(noise(n, r), sr, 700 + r() * 500, 2.5, 'bp');
  const f0 = 110 + r() * 50, body = 320 + r() * 180;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    d[i] = d[i] * Math.exp(-t / 0.045) * 2.2
      + Math.sin(TAU * f0 * t * (1 - t * 0.8)) * Math.exp(-t / 0.07)
      + Math.sin(TAU * body * t) * Math.exp(-t / 0.03) * 0.5;
  }
  if (r() < 0.4) { // iron boss or rim: a little ring on top
    const ring = clash(sr, seed + 7);
    for (let i = 0; i < Math.min(n, ring.length); i++) d[i] += ring[i] * 0.18;
  }
  return declick(normalize(d, 0.85), sr);
}

/** Plucked string (Karplus-Strong). Also the bowstring and the lute. */
export function pluck(sr, hz, dur, seed, { bright = 0.5, decay = 0.996 } = {}) {
  const r = rngFor(seed);
  const n = Math.round(sr * dur), p = Math.max(2, Math.round(sr / hz));
  const line = svf(noise(p, r), sr, 800 + bright * 6000, 0.6, 'lp');
  const d = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const j = i % p, v = line[j];
    d[i] = v;
    line[j] = decay * (0.5 * (v + prev));
    prev = v;
  }
  return declick(normalize(d, 0.8), sr, 2);
}

/** A bow loosing: twang of the string and the arrow's air rush. */
export function bowShot(sr, seed) {
  const r = rngFor(seed);
  const n = Math.round(sr * 0.5);
  const d = new Float32Array(n);
  const tw = pluck(sr, 95 + r() * 60, 0.22, seed, { bright: 0.8, decay: 0.985 });
  mixAt(d, tw, 0, 0.7);
  const w = noise(n, r);
  svf(w, sr, (i) => 2500 - 1500 * (i / n), 1.5, 'bp');
  for (let i = 0; i < n; i++) { const t = i / n; d[i] += w[i] * Math.sin(Math.PI * Math.min(1, t * 1.4)) * 0.9; }
  return declick(normalize(d, 0.75), sr);
}

/** Many bows at once: a wide whoosh with a scatter of twangs. */
export function volley(sr, seed) {
  const r = rngFor(seed);
  const n = Math.round(sr * 1.6);
  const d = noise(n, r);
  svf(d, sr, (i) => 900 + 2600 * Math.sin(Math.PI * Math.min(1, i / n * 1.1)), 0.9, 'bp');
  for (let i = 0; i < n; i++) { const t = i / n; d[i] *= Math.pow(Math.sin(Math.PI * t), 1.6) * 1.2; }
  for (let k = 0; k < 14; k++) mixAt(d, pluck(sr, 85 + r() * 90, 0.18, seed + k * 31, { bright: 0.8, decay: 0.98 }), Math.round(r() * sr * 0.35), 0.25);
  return declick(normalize(d, 0.8), sr, 10);
}

/** Crossbow: sharp latch click, a hard string slap and a short thunk. */
export function crossbowShot(sr, seed) {
  const r = rngFor(seed);
  const n = Math.round(sr * 0.35);
  const d = new Float32Array(n);
  const click = svf(noise(Math.round(sr * 0.006), r), sr, 3000, 0.7, 'hp');
  mixAt(d, click, 0, 1.4);
  const f0 = 170 + r() * 40;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    d[i] += Math.sin(TAU * f0 * t * (1 - t * 1.2)) * Math.exp(-t / 0.05);
  }
  mixAt(d, pluck(sr, 140 + r() * 40, 0.14, seed, { bright: 0.9, decay: 0.97 }), 0, 0.6);
  return declick(normalize(d, 0.8), sr);
}

/** Cannon: crack, deep sub boom and a long rolling tail. */
export function cannonShot(sr, seed) {
  const r = rngFor(seed);
  const dur = 3.2, n = Math.round(sr * dur);
  const d = brownNoise(n, r);
  svf(d, sr, (i) => 1500 * Math.exp(-i / sr / 0.25) + 110, 0.8, 'lp');
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const sub = Math.sin(TAU * (32 + 45 * Math.exp(-t / 0.12)) * t) * Math.exp(-t / 0.7);
    d[i] = d[i] * Math.exp(-t / 0.9) * 2.4 + sub * 1.3;
  }
  const crack = svf(noise(Math.round(sr * 0.03), r), sr, 1800, 0.7, 'hp');
  mixAt(d, crack, 0, 2.5);
  return declick(normalize(d, 0.95), sr, 1);
}

/** Round shot landing: earth thrown up, thump, debris patter. */
export function earthImpact(sr, seed, big = true) {
  const r = rngFor(seed);
  const n = Math.round(sr * (big ? 1.4 : 0.22));
  const d = brownNoise(n, r);
  svf(d, sr, big ? 700 : 900, 0.8, 'lp');
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    d[i] = d[i] * Math.exp(-t / (big ? 0.35 : 0.04)) * 2 + Math.sin(TAU * (big ? 55 : 130) * t) * Math.exp(-t / (big ? 0.18 : 0.025));
  }
  if (big) for (let k = 0; k < 18; k++) {
    const g = svf(noise(Math.round(sr * 0.02), r), sr, 1500 + r() * 2000, 1, 'bp');
    mixAt(d, g, Math.round(sr * (0.15 + r() * 0.9)), 0.25 * r());
  }
  return declick(normalize(d, big ? 0.9 : 0.6), sr);
}

// ------------------------------------------------------------------ voices

// vowel formants (F1, F2, F3) for a male voice
const VOWELS = { a: [730, 1090, 2440], o: [570, 840, 2410], u: [440, 1020, 2240], e: [530, 1840, 2480] };

/** Glottal buzz through vowel formants. f0 may be a function of time in seconds. */
function voice(sr, n, f0, vowel, r, breath = 0.15) {
  const buzz = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f = typeof f0 === 'number' ? f0 : f0(i / sr);
    ph += f / sr; if (ph >= 1) ph -= 1;
    // a soft glottal pulse: rising saw with a rounded top, plus breath
    buzz[i] = (ph < 0.6 ? Math.sin(Math.PI * ph / 0.6) : 0) - 0.4 + (r() * 2 - 1) * breath;
  }
  const out = new Float32Array(n);
  const F = VOWELS[vowel] || VOWELS.a, amps = [1, 0.5, 0.25];
  F.forEach((fc, k) => {
    const b = svf(Float32Array.from(buzz), sr, fc * (0.95 + r() * 0.1), 6 + k * 2, 'bp');
    for (let i = 0; i < n; i++) out[i] += b[i] * amps[k];
  });
  return out;
}

/** A soldier struck down: a short pained cry that falls away. */
export function deathCry(sr, seed) {
  const r = rngFor(seed);
  const dur = 0.35 + r() * 0.45, n = Math.round(sr * dur);
  const f0 = 120 + r() * 90, vowel = ['a', 'o', 'u', 'e'][(r() * 4) | 0];
  const d = voice(sr, n, (t) => f0 * (1.15 - 0.55 * t / dur) * (1 + 0.03 * Math.sin(TAU * 7 * t)), vowel, r, 0.35);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    d[i] *= Math.min(1, t * 25) * Math.pow(1 - t, 1.4);
  }
  return declick(normalize(d, 0.7), sr);
}

/** A whole line roaring as it charges: many voices, staggered and wavering. */
export function warCry(sr, seed, voices = 14) {
  const r = rngFor(seed);
  const dur = 2.6, n = Math.round(sr * dur);
  const d = new Float32Array(n);
  for (let v = 0; v < voices; v++) {
    const len = Math.round(sr * (1.3 + r() * 1.0)), at = Math.round(r() * sr * 0.5);
    const f0 = 105 + r() * 95, vib = 4.5 + r() * 2, vowel = r() < 0.6 ? 'a' : 'o';
    const one = voice(sr, len, (t) => f0 * (1 + 0.08 * t) * (1 + 0.025 * Math.sin(TAU * vib * t)), vowel, r, 0.3);
    for (let i = 0; i < len; i++) { const t = i / len; one[i] *= Math.min(1, t * 8) * Math.pow(1 - t, 0.8); }
    mixAt(d, one, at, 0.6 + r() * 0.5);
  }
  return declick(normalize(d, 0.8), sr, 20);
}

// ------------------------------------------------------------------ loops

/** Seamless loop of distant melee: a crowd of small clashes, knocks and shouts. */
export function meleeDin(sr, seed, seconds = 6) {
  const r = rngFor(seed);
  const n = Math.round(sr * seconds);
  const d = brownNoise(n, r);
  svf(d, sr, 500, 0.7, 'lp');
  for (let i = 0; i < n; i++) d[i] *= 0.6;
  const clashes = [0, 1, 2, 3, 4].map(k => clash(sr, seed * 10 + k));
  const knocks = [0, 1, 2].map(k => shieldBlock(sr, seed * 10 + 50 + k));
  const shouts = [0, 1, 2].map(k => deathCry(sr, seed * 10 + 80 + k));
  for (let k = 0; k < seconds * 22; k++) {
    const pick = r();
    const s = pick < 0.55 ? clashes[(r() * clashes.length) | 0] : pick < 0.9 ? knocks[(r() * knocks.length) | 0] : shouts[(r() * shouts.length) | 0];
    mixWrap(d, s, (r() * n) | 0, 0.08 + r() * 0.22);
  }
  return normalize(svf(d, sr, 5200, 0.7, 'lp'), 0.7);
}

/** Seamless loop of a mass of horses at the gallop. */
export function hooves(sr, seed, seconds = 4, horses = 14) {
  const r = rngFor(seed);
  const n = Math.round(sr * seconds);
  const d = new Float32Array(n);
  const thumps = [0, 1, 2, 3].map(k => {
    const m = Math.round(sr * 0.09), t = svf(noise(m, rngFor(seed + k)), sr, 600, 1, 'lp'), f = 70 + k * 12;
    for (let i = 0; i < m; i++) { const s = i / sr; t[i] = t[i] * Math.exp(-s / 0.02) * 2 + Math.sin(TAU * f * s) * Math.exp(-s / 0.03); }
    return t;
  });
  for (let h = 0; h < horses; h++) {
    // a gallop stride: three quick beats then a gap; stride lengths stay whole within the loop
    const strides = Math.max(1, Math.round(seconds * (2 + r() * 0.5)));
    const stride = n / strides, off = r() * stride, g = 0.4 + r() * 0.6;
    for (let s = 0; s < strides; s++) {
      for (const beat of [0, 0.13, 0.26]) mixWrap(d, thumps[(r() * 4) | 0], Math.round(off + s * stride + beat * stride + r() * 200), g);
    }
  }
  return normalize(d, 0.75);
}

/** Seamless loop of infantry on the move: footfalls and rattling kit. */
export function march(sr, seed, seconds = 4, men = 24) {
  const r = rngFor(seed);
  const n = Math.round(sr * seconds);
  const d = new Float32Array(n);
  const step = () => { const m = Math.round(sr * 0.07), t = svf(noise(m, r), sr, 450, 0.8, 'lp'); for (let i = 0; i < m; i++) t[i] *= Math.exp(-i / sr / 0.018); return t; };
  const steps = [step(), step(), step()];
  for (let k = 0; k < men; k++) {
    const pace = Math.max(1, Math.round(seconds * (1.7 + r() * 0.2))), off = r() * n, g = 0.3 + r() * 0.5;
    for (let s = 0; s < pace * 2; s++) mixWrap(d, steps[(r() * 3) | 0], Math.round(off + s * n / (pace * 2)), g);
  }
  // jingle of mail and buckles
  const j = noise(n, r); svf(j, sr, 6000, 3, 'bp');
  for (let i = 0; i < n; i++) d[i] += j[i] * 0.05 * (0.6 + 0.4 * Math.sin(TAU * i / n * Math.round(seconds * 3.6)));
  return normalize(d, 0.6);
}

// ------------------------------------------------------------------ music instruments

/** Additive brass horn note. Brighter as it swells, like a real horn. */
export function hornNote(sr, hz, dur, seed, { attack = 0.12 } = {}) {
  const r = rngFor(seed);
  const n = Math.round(sr * dur);
  const d = new Float32Array(n);
  const phs = Array.from({ length: 14 }, () => r() * TAU);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / attack) * Math.min(1, (dur - t) / 0.25);
    const vib = 1 + 0.004 * Math.sin(TAU * 5.2 * t) * Math.min(1, t / 0.5);
    ph += hz * vib / sr;
    const bright = 0.35 + 0.5 * env;
    let s = 0, a = 1;
    for (let k = 1; k <= 14; k++) { s += a * Math.sin(TAU * ph * k + phs[k - 1]) / k; a *= bright; }
    d[i] = s * env;
  }
  return declick(normalize(d, 0.8), sr, 5);
}

/** Frame drum and war drum hits: pitched membrane plus noise slap. */
export function drumHit(sr, kind, seed) {
  const r = rngFor(seed);
  const P = {
    taiko: { dur: 1.3, f0: 62, f1: 44, tau: 0.42, nf: 300, nAmt: 0.4, ntau: 0.03 },
    tom: { dur: 0.6, f0: 120, f1: 88, tau: 0.18, nf: 700, nAmt: 0.5, ntau: 0.02 },
    frame: { dur: 0.35, f0: 190, f1: 160, tau: 0.08, nf: 2400, nAmt: 0.9, ntau: 0.03 },
    rim: { dur: 0.12, f0: 900, f1: 820, tau: 0.015, nf: 4000, nAmt: 0.8, ntau: 0.01 }
  }[kind] || {};
  const n = Math.round(sr * P.dur);
  const d = svf(noise(n, r), sr, P.nf, 0.8, kind === 'rim' ? 'hp' : 'lp');
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    ph += (P.f1 + (P.f0 - P.f1) * Math.exp(-t / 0.05)) / sr;
    d[i] = d[i] * P.nAmt * Math.exp(-t / P.ntau) * 2 + Math.sin(TAU * ph) * Math.exp(-t / P.tau);
  }
  return declick(normalize(d, 0.9), sr, 1);
}

/** Stereo hall impulse response: decaying noise that darkens as it fades. */
export function hallImpulse(sr, seconds = 3, seed = 1) {
  const r = rngFor(seed);
  const n = Math.round(sr * seconds);
  return [0, 1].map(() => {
    const d = noise(n, r);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = 0.9 - 0.85 * t; // one-pole gets darker over time
      lp = lp + a * (d[i] - lp);
      d[i] = lp * Math.pow(1 - t, 3) * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
    }
    return normalize(d, 0.5);
  });
}
