import { describe, it, expect } from 'vitest';
import { presetRegiments, defaultSetup, MAX_PER_ARMY, opts } from '../src/ui/menu.js';
import { WEATHERS } from '../src/game/weather.js';
import { CIVS, availableUnits } from '../src/data/civs.js';
import { buildModel } from '../src/render/models.js';
import { UNIT_TYPES, UNIT_ORDER } from '../src/data/units.js';

describe('army presets', () => {
  for (const preset of ['balanced', 'infantry', 'cavalry', 'ranged', 'random']) {
    it(`${preset} stays within the empire's historical roster and the size cap`, () => {
      for (const civ of CIVS) {
        const regs = presetRegiments(civ, preset, 2000, 'historical');
        const allowed = availableUnits(civ, 'historical');
        expect(regs.length).toBeGreaterThan(0);
        for (const r of regs) {
          expect(allowed).toContain(r.type);
          expect(r.count).toBeGreaterThan(0);
        }
        const total = regs.reduce((s, r) => s + r.count, 0);
        expect(total).toBeLessThanOrEqual(MAX_PER_ARMY);
      }
    });
  }

  it('builds a valid default setup', () => {
    const s = defaultSetup();
    expect(s.armies).toHaveLength(2);
    for (const a of s.armies) expect(a.regiments.length).toBeGreaterThan(0);
  });
});

describe('3D models', () => {
  it('builds a mesh for every empire and unit type, in full and low detail', () => {
    for (const civ of CIVS) {
      for (const type of UNIT_ORDER) {
        for (const lo of [false, true]) {
          const m = buildModel(civ, type, UNIT_TYPES[type], lo);
          const geo = m.geometry ?? m;
          const pos = geo.attributes?.position ?? geo.getAttribute?.('position');
          expect(pos.count).toBeGreaterThan(30);
        }
      }
    }
  });
});

describe('weather picker', () => {
  it('defaults new battles to clear weather', () => {
    expect(defaultSetup().weather).toBe('clear');
  });

  it('lists every weather with readable labels and marks the current one selected', () => {
    const html = opts(WEATHERS, 'storm');
    for (const [k, w] of Object.entries(WEATHERS)) {
      expect(html).toContain(`value="${k}"`);
      expect(html).toContain(`>${w.name}</option>`);
    }
    expect(html.match(/selected/g)).toHaveLength(1);
    expect(html).toMatch(/value="storm" selected/);
  });

  it('selects nothing when the saved weather is unknown', () => {
    expect(opts(WEATHERS, 'blizzard')).not.toContain('selected');
  });
});
