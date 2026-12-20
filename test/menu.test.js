import { describe, it, expect } from 'vitest';
import { presetRegiments, defaultSetup, MAX_PER_ARMY } from '../src/ui/menu.js';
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
