import { describe, it, expect } from 'vitest';
import { WEATHERS, FIXED_WEATHERS, weatherSchedule, weatherKindAt, weatherParams, easeWeather } from '../src/game/weather.js';

describe('weather presets', () => {
  it('every fixed weather has valid 0..1 parameters and a name', () => {
    for (const k of FIXED_WEATHERS) {
      const w = WEATHERS[k];
      expect(w.name).toBeTruthy();
      for (const f of ['cloud', 'rain', 'storm', 'wind', 'clarity']) {
        expect(w[f]).toBeGreaterThanOrEqual(0);
        expect(w[f]).toBeLessThanOrEqual(1);
      }
    }
  });

  it('gets steadily worse from clear to storm', () => {
    const ws = FIXED_WEATHERS.map(k => WEATHERS[k]);
    for (let i = 1; i < ws.length; i++) {
      expect(ws[i].cloud).toBeGreaterThanOrEqual(ws[i - 1].cloud);
      expect(ws[i].rain).toBeGreaterThanOrEqual(ws[i - 1].rain);
      expect(ws[i].clarity).toBeLessThanOrEqual(ws[i - 1].clarity);
    }
    expect(WEATHERS.clear.rain).toBe(0);
    expect(WEATHERS.clear.clarity).toBe(1);
    expect(WEATHERS.storm.storm).toBe(1);
    expect(WEATHERS.rain.storm).toBe(0); // only storms have lightning
  });

  it('offers changing weather in the picker', () => {
    expect(WEATHERS.changing.name).toBe('Changing');
  });
});

describe('weatherKindAt', () => {
  it('returns the fixed choice at any time', () => {
    for (const k of FIXED_WEATHERS) for (const t of [0, 30, 500, 99999]) expect(weatherKindAt(k, t)).toBe(k);
  });

  it('falls back to clear for unknown choices', () => {
    expect(weatherKindAt('blizzard', 10)).toBe('clear');
    expect(weatherKindAt(undefined, 10)).toBe('clear');
    expect(weatherParams('nope')).toEqual(weatherParams('clear'));
  });

  it('changing weather actually changes during a battle', () => {
    const seen = new Set();
    for (let t = 0; t < 900; t += 5) seen.add(weatherKindAt('changing', t, 7));
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('starts fair (clear or cloudy) so battles do not open in a storm', () => {
    for (let seed = 1; seed < 40; seed++) expect(['clear', 'cloudy']).toContain(weatherKindAt('changing', 0, seed));
  });
});

describe('weatherSchedule', () => {
  it('is deterministic per seed', () => {
    expect(weatherSchedule(42)).toEqual(weatherSchedule(42));
    const a = weatherSchedule(1).map(s => s.kind).join(), b = weatherSchedule(2).map(s => s.kind).join();
    expect(a).not.toBe(b);
  });

  it('is contiguous and only steps to neighbouring weather', () => {
    for (const seed of [1, 5, 99]) {
      const list = weatherSchedule(seed);
      expect(list[0].start).toBe(0);
      for (let i = 1; i < list.length; i++) {
        expect(list[i].start).toBeCloseTo(list[i - 1].end);
        const d = Math.abs(FIXED_WEATHERS.indexOf(list[i].kind) - FIXED_WEATHERS.indexOf(list[i - 1].kind));
        expect(d).toBe(1);
        expect(list[i].end - list[i].start).toBeGreaterThanOrEqual(35);
      }
    }
  });

  it('reaches a thunderstorm in a long enough battle', () => {
    const kinds = new Set(weatherSchedule(3).map(s => s.kind));
    expect(kinds.has('storm')).toBe(true);
    expect(kinds.has('clear')).toBe(true);
  });
});

describe('easeWeather', () => {
  it('moves towards the target without overshooting and converges', () => {
    const s = weatherParams('clear'), target = weatherParams('storm');
    easeWeather(s, target, 1, 10);
    expect(s.rain).toBeGreaterThan(0);
    expect(s.rain).toBeLessThan(target.rain);
    for (let i = 0; i < 200; i++) easeWeather(s, target, 1, 10);
    for (const k of Object.keys(target)) expect(s[k]).toBeCloseTo(target[k], 5);
  });

  it('is frame-rate independent', () => {
    const a = weatherParams('clear'), b = weatherParams('clear'), t = weatherParams('rain');
    easeWeather(a, t, 1, 10);
    for (let i = 0; i < 60; i++) easeWeather(b, t, 1 / 60, 10);
    expect(a.cloud).toBeCloseTo(b.cloud, 6);
  });

  it('does nothing while paused', () => {
    const s = weatherParams('clear');
    easeWeather(s, weatherParams('storm'), 0);
    expect(s).toEqual(weatherParams('clear'));
  });
});
