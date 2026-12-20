import { describe, it, expect } from 'vitest';
import * as S from '../src/audio/synth.js';
import { MODES, midiToHz, degreeToMidi, triad, PIECES, makePhrase, drumPattern, easeIntensity } from '../src/audio/theory.js';
import { distanceGain, panFor, distanceCutoff, selectEvents, RateLimiter } from '../src/audio/mix.js';
import { AUDIO_DEFAULTS, sanitizeAudio, loadAudioSettings, saveAudioSettings, isMuted, busGains } from '../src/audio/settings.js';
import { audioPanelHTML } from '../src/ui/audioPanel.js';

const SR = 22050;

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

function sane(d) {
  let peak = 0, nan = false;
  for (const v of d) { if (!Number.isFinite(v)) nan = true; peak = Math.max(peak, Math.abs(v)); }
  return { peak, nan };
}

describe('synth', () => {
  const cases = {
    clash: () => S.clash(SR, 1),
    flesh: () => S.flesh(SR, 1),
    shieldBlock: () => S.shieldBlock(SR, 1),
    pluck: () => S.pluck(SR, 220, 1, 1),
    bowShot: () => S.bowShot(SR, 1),
    volley: () => S.volley(SR, 1),
    crossbowShot: () => S.crossbowShot(SR, 1),
    cannonShot: () => S.cannonShot(SR, 1),
    earthImpact: () => S.earthImpact(SR, 1, true),
    deathCry: () => S.deathCry(SR, 1),
    warCry: () => S.warCry(SR, 1, 4),
    meleeDin: () => S.meleeDin(SR, 1, 2),
    hooves: () => S.hooves(SR, 1, 2, 4),
    march: () => S.march(SR, 1, 2, 6),
    hornNote: () => S.hornNote(SR, 110, 1, 1),
    taiko: () => S.drumHit(SR, 'taiko', 1),
    tom: () => S.drumHit(SR, 'tom', 1),
    frame: () => S.drumHit(SR, 'frame', 1),
    rim: () => S.drumHit(SR, 'rim', 1)
  };
  for (const [name, make] of Object.entries(cases)) {
    it(`${name} renders audible, finite samples that never clip`, () => {
      const d = make();
      expect(d).toBeInstanceOf(Float32Array);
      expect(d.length).toBeGreaterThan(SR * 0.05);
      const { peak, nan } = sane(d);
      expect(nan).toBe(false);
      expect(peak).toBeLessThanOrEqual(1);
      expect(peak).toBeGreaterThan(0.05);
    });
  }

  it('is deterministic for a seed and varies between seeds', () => {
    const a = S.clash(SR, 5), b = S.clash(SR, 5), c = S.clash(SR, 6);
    expect(Array.from(a.slice(0, 500))).toEqual(Array.from(b.slice(0, 500)));
    expect(Array.from(a.slice(0, 500))).not.toEqual(Array.from(c.slice(0, 500)));
  });

  it('loops have the requested length', () => {
    expect(S.meleeDin(SR, 1, 2).length).toBe(SR * 2);
    expect(S.hooves(SR, 1, 3, 4).length).toBe(SR * 3);
  });

  it('pluck rings at the asked pitch', () => {
    const d = S.pluck(SR, 220, 1, 3, { bright: 0.1 });
    // autocorrelation peak between 150 and 400 Hz gives the period
    const from = (SR * 0.1) | 0, n = 4000;
    let best = 0, bestLag = 0;
    for (let lag = Math.floor(SR / 400); lag <= Math.ceil(SR / 150); lag++) {
      let c = 0;
      for (let i = from; i < from + n; i++) c += d[i] * d[i + lag];
      if (c > best) { best = c; bestLag = lag; }
    }
    expect(SR / bestLag).toBeGreaterThan(205);
    expect(SR / bestLag).toBeLessThan(235);
  });

  it('hall impulse is stereo and decays', () => {
    const [L, R] = S.hallImpulse(SR, 1, 2);
    expect(L.length).toBe(R.length);
    const e = (d, a, b) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return s; };
    expect(e(L, 0, SR / 10)).toBeGreaterThan(e(L, L.length - SR / 10, L.length) * 10);
  });

  it('normalize scales to the peak', () => {
    const d = new Float32Array([0, 0.2, -0.5]);
    S.normalize(d, 0.9);
    expect(Math.max(...d.map(Math.abs))).toBeCloseTo(0.9, 5);
  });
});

describe('theory', () => {
  it('maps scale degrees to notes', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(degreeToMidi(50, 'dorian', 0)).toBe(50);
    expect(degreeToMidi(50, 'dorian', 7)).toBe(62);
    expect(degreeToMidi(50, 'aeolian', 2)).toBe(53); // minor third
    expect(degreeToMidi(50, 'dorian', -1)).toBe(48);
    expect(triad(50, 'aeolian', 0)).toEqual([50, 53, 57]);
    for (const m of Object.values(MODES)) expect(m).toHaveLength(7);
  });

  it('pieces use known modes and valid progressions', () => {
    for (const p of Object.values(PIECES)) {
      expect(MODES[p.mode]).toBeTruthy();
      expect(p.bpm).toBeGreaterThan(40);
      expect(p.progression.length).toBeGreaterThan(0);
    }
  });

  it('phrases are deterministic, in range, ordered and end on the tonic', () => {
    const prog = PIECES.battle.progression;
    const a = makePhrase(11, prog), b = makePhrase(11, prog);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(4);
    let lastStep = -1;
    for (const n of a) {
      expect(n.step).toBeGreaterThan(lastStep);
      expect(n.step + n.len).toBeLessThanOrEqual(16 * prog.length);
      expect(n.deg).toBeGreaterThanOrEqual(-1);
      expect(n.deg).toBeLessThanOrEqual(9);
      lastStep = n.step;
    }
    expect([0, 7]).toContain(a[a.length - 1].deg);
  });

  it('war drums get denser and louder with intensity', () => {
    const calm = drumPattern(0.05, 3), fierce = drumPattern(1, 3);
    expect(fierce.length).toBeGreaterThan(calm.length);
    for (const h of fierce) { expect(h.step).toBeGreaterThanOrEqual(0); expect(h.step).toBeLessThan(16); }
    expect(fierce.some(h => h.kind === 'taiko')).toBe(true);
  });

  it('intensity rises fast with fighting and falls slowly', () => {
    let v = 0;
    for (let i = 0; i < 90; i++) v = easeIntensity(v, 200, 1 / 30);
    expect(v).toBeGreaterThan(0.6);
    expect(v).toBeLessThanOrEqual(1);
    const peak = v;
    for (let i = 0; i < 90; i++) v = easeIntensity(v, 0, 1 / 30);
    expect(v).toBeLessThan(peak);
    expect(v).toBeGreaterThan(peak * 0.6); // still decaying after 3 s
  });
});

describe('mix', () => {
  it('distance gain falls off and reaches silence', () => {
    expect(distanceGain(0)).toBe(1);
    expect(distanceGain(10)).toBe(1);
    expect(distanceGain(100)).toBeLessThan(distanceGain(50));
    expect(distanceGain(700)).toBe(0);
    expect(distanceGain(NaN)).toBe(0);
  });

  it('pans by the listener right vector', () => {
    expect(panFor(0, 0, 1, 0, 50, 0)).toBeGreaterThan(0.5);
    expect(panFor(0, 0, 1, 0, -50, 0)).toBeLessThan(-0.5);
    expect(Math.abs(panFor(0, 0, 1, 0, 0, 50))).toBeLessThan(0.01);
    expect(panFor(0, 0, 1, 0, 0, 0)).toBe(0);
  });

  it('far sounds are muffled', () => {
    expect(distanceCutoff(0)).toBeGreaterThan(distanceCutoff(300));
    expect(distanceCutoff(5000)).toBe(700);
  });

  it('selects the nearest events within per-type and total limits', () => {
    const ev = [];
    for (let i = 0; i < 50; i++) ev.push({ t: 'clash', x: i * 5, y: 0, z: 0 });
    for (let i = 0; i < 20; i++) ev.push({ t: 'death', x: i * 3, y: 0, z: 0 });
    ev.push({ t: 'rout' });
    ev.push({ t: 'clash', x: 5000, y: 0, z: 0 });
    const { picks, counts } = selectEvents(ev, 0, 0, 0, { clash: 3, death: 2 }, 4);
    expect(picks.length).toBe(4);
    expect(picks.filter(p => p.e.t === 'clash').length).toBeLessThanOrEqual(3);
    expect(picks.filter(p => p.e.t === 'death').length).toBeLessThanOrEqual(2);
    expect(picks[0].e.x).toBe(0);
    expect(counts).toEqual({ clash: 51, death: 20, rout: 1 });
    expect(picks.every(p => p.e.x < 5000)).toBe(true);
  });

  it('counts height: a high camera hears less', () => {
    const ev = [{ t: 'clash', x: 0, y: 0, z: 0 }];
    const low = selectEvents(ev, 0, 2, 0, { clash: 1 }).picks[0].g;
    const high = selectEvents(ev, 0, 300, 0, { clash: 1 }).picks[0].g;
    expect(high).toBeLessThan(low);
  });

  it('rate limiter spaces repeats per type', () => {
    const r = new RateLimiter({ a: 0.1 });
    expect(r.allow('a', 1)).toBe(true);
    expect(r.allow('a', 1.05)).toBe(false);
    expect(r.allow('b', 1.05)).toBe(true);
    expect(r.allow('a', 1.2)).toBe(true);
  });
});

describe('audio settings', () => {
  it('clamps and fills in values', () => {
    expect(sanitizeAudio()).toEqual(AUDIO_DEFAULTS);
    expect(sanitizeAudio({ master: 3, music: -1, sfx: 'x', muted: 'yes' })).toEqual({ master: 1, music: 0, sfx: AUDIO_DEFAULTS.sfx, muted: false });
    expect(sanitizeAudio(null)).toEqual(AUDIO_DEFAULTS);
  });

  it('saves and loads', () => {
    const st = fakeStorage();
    saveAudioSettings({ master: 0.3, music: 0.2, sfx: 0.9, muted: true }, st);
    expect(loadAudioSettings(st)).toEqual({ master: 0.3, music: 0.2, sfx: 0.9, muted: true });
    expect(isMuted(st)).toBe(true);
  });

  it('migrates the old weather mute and survives bad JSON', () => {
    expect(loadAudioSettings(fakeStorage({ 'warhost.muted': '1' })).muted).toBe(true);
    expect(loadAudioSettings(fakeStorage({ 'warhost.audio': '{bad' }))).toEqual(AUDIO_DEFAULTS);
    expect(loadAudioSettings(null)).toEqual(AUDIO_DEFAULTS);
  });

  it('mute silences the master bus only', () => {
    expect(busGains({ ...AUDIO_DEFAULTS, muted: true }).master).toBe(0);
    expect(busGains(AUDIO_DEFAULTS)).toEqual({ master: 0.8, music: 0.55, sfx: 0.85 });
  });
});

describe('sound panel', () => {
  it('renders three labelled sliders with current values', () => {
    const html = audioPanelHTML({ master: 0.8, music: 0.55, sfx: 0.85, muted: false });
    expect(html.match(/type="range"/g)).toHaveLength(3);
    for (const k of ['master', 'music', 'sfx']) expect(html).toContain(`data-k="${k}"`);
    expect(html).toContain('aria-label="Music volume"');
    expect(html).toContain('value="55"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).not.toContain('disabled');
  });

  it('shows the muted state and disables the sliders', () => {
    const html = audioPanelHTML({ master: 0, music: 1, sfx: 0, muted: true });
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('>Muted<');
    expect(html.match(/disabled/g)).toHaveLength(3);
    expect(html).toContain('value="0"');
    expect(html).toContain('value="100"');
  });
});
