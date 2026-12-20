import { describe, it, expect } from 'vitest';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { CIVS, civById, availableUnits, displayCountry } from '../src/data/civs.js';
import { UNIT_TYPES, UNIT_ORDER, COUNTER, computeDamage } from '../src/data/units.js';
import { BATTLEFIELDS, TIMES, GRAPHICS } from '../src/data/maps.js';

const atlasNames = new Set(feature(world, world.objects.countries).features.map(f => f.properties.name));

describe('empires', () => {
  it('has the requested empires plus the Mapuche', () => {
    const ids = CIVS.map(c => c.id);
    for (const id of ['incas', 'mali', 'french', 'celts', 'romans', 'mongols', 'crusaders', 'mapuche']) {
      expect(ids).toContain(id);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const civ of CIVS) {
    describe(civ.name, () => {
      it('lists only modern countries that exist on the world map', () => {
        const missing = civ.countries.filter(n => !atlasNames.has(n));
        expect(missing).toEqual([]);
        expect(civ.countries.length).toBeGreaterThan(0);
      });

      it('keeps small states off the map list', () => {
        for (const n of civ.smallStates || []) expect(civ.countries).not.toContain(n);
      });

      it('has a capital with valid coordinates', () => {
        expect(Math.abs(civ.capital.lon)).toBeLessThanOrEqual(180);
        expect(Math.abs(civ.capital.lat)).toBeLessThanOrEqual(90);
      });

      it('only uses known unit types and fields at least three historical ones', () => {
        for (const type of Object.keys(civ.roster)) expect(UNIT_TYPES).toHaveProperty(type);
        expect(availableUnits(civ, 'historical').length).toBeGreaterThanOrEqual(3);
        expect(availableUnits(civ, 'sandbox').length).toBe(Object.keys(civ.roster).length);
      });
    });
  }

  it('looks up empires by id and gives display names', () => {
    expect(civById('romans').name).toMatch(/Rom/);
    expect(civById('nope')).toBeUndefined();
    expect(displayCountry('France')).toBe('France');
  });
});

describe('unit types and counters', () => {
  it('defines every unit in UNIT_ORDER with a counter class', () => {
    expect(Object.keys(UNIT_TYPES).sort()).toEqual([...UNIT_ORDER].sort());
    for (const t of UNIT_ORDER) expect(COUNTER).toHaveProperty(UNIT_TYPES[t].cls);
  });

  it('makes spears strong against cavalry and cavalry weak against spears', () => {
    const cav = { cls: 'cav', armor: 0 };
    const spear = { cls: 'spear', armor: 0 };
    expect(computeDamage(10, 0, 'spear', cav)).toBeGreaterThan(computeDamage(10, 0, 'spear', spear));
    expect(computeDamage(10, 0, 'cav', spear)).toBeLessThan(computeDamage(10, 0, 'cav', cav));
  });

  it('reduces damage with armour, restores it with armour piercing, and never drops below a floor', () => {
    const light = { cls: 'sword', armor: 0 };
    const heavy = { cls: 'sword', armor: 5 };
    expect(computeDamage(10, 0, 'sword', heavy)).toBeLessThan(computeDamage(10, 0, 'sword', light));
    expect(computeDamage(10, 1, 'sword', heavy)).toBeCloseTo(computeDamage(10, 0, 'sword', light));
    expect(computeDamage(10, 0, 'sword', { cls: 'sword', armor: 1000 })).toBeCloseTo(1.5);
  });

  it('scales with the random roll between 0.8x and 1.2x', () => {
    const d = { cls: 'sword', armor: 0 };
    expect(computeDamage(10, 0, 'sword', d, 0)).toBeCloseTo(8);
    expect(computeDamage(10, 0, 'sword', d, 1)).toBeCloseTo(12);
  });
});

describe('maps and presets', () => {
  it('has battlefields, times of day and graphics presets with a level of detail', () => {
    expect(Object.keys(BATTLEFIELDS).length).toBeGreaterThan(0);
    expect(Object.keys(TIMES).length).toBeGreaterThan(0);
    for (const g of Object.values(GRAPHICS)) expect(g.lod).toBeGreaterThan(0);
  });
});
