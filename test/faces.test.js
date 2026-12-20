import { describe, it, expect } from 'vitest';
import { CIVS } from '../src/data/civs.js';
import { UNIT_TYPES } from '../src/data/units.js';
import { buildModel } from '../src/render/models.js';
import { faceLook, FACE_BITS } from '../src/render/faces.js';

const HEX = /^#[0-9a-f]{6}$/i;
const STYLES = ['cropped', 'bowl', 'long', 'braids', 'bob', 'wrapped'];

describe('empire face tables', () => {
  for (const civ of CIVS) {
    it(`${civ.id} has a valid face table`, () => {
      const F = civ.face;
      expect(F).toBeTruthy();
      expect(F.hair.length).toBeGreaterThan(0);
      for (const h of F.hair) expect(h).toMatch(HEX);
      expect(STYLES).toContain(F.hairStyle);
      for (const k of ['moustacheP', 'beardP', 'paintP']) {
        expect(F[k]).toBeGreaterThanOrEqual(0);
        expect(F[k]).toBeLessThanOrEqual(1);
      }
      if (F.paintP > 0) expect(F.paint.color).toMatch(HEX);
      expect(civ.colors.skin.length).toBeGreaterThanOrEqual(3);
    });
  }

  it('matches the historical record where it is clear', () => {
    const by = Object.fromEntries(CIVS.map(c => [c.id, c.face]));
    expect(by.incas.beardP).toBe(0);            // Inca men were clean-shaven
    expect(by.celts.moustache).toBe('droop');  // the Gaulish moustache
    expect(by.celts.paint.pattern).toBe('woad');
    expect(by.mongols.hairStyle).toBe('braids');
    expect(by.crusaders.beardP).toBeGreaterThan(by.romans.beardP);
  });
});

describe('faceLook', () => {
  const sample = (civ) => {
    const looks = [];
    for (let i = 0; i < 400; i++) looks.push(faceLook(civ, ((i * 0.618) % 1), ((i * 0.414 + 0.1) % 1), ((i * 0.732 + 0.3) % 1)));
    return looks;
  };

  it('picks hair from the empire palette and a valid mask', () => {
    for (const civ of CIVS) for (const l of sample(civ)) {
      expect(civ.face.hair).toContain(l.hair);
      expect(l.mask).toBeGreaterThanOrEqual(0);
      expect(l.mask).toBeLessThanOrEqual(7);
    }
  });

  it('never gives a beard or paint where the empire has none', () => {
    const incas = CIVS.find(c => c.id === 'incas');
    for (const l of sample(incas)) expect(l.mask).toBe(0);
    const romans = CIVS.find(c => c.id === 'romans');
    for (const l of sample(romans)) expect(l.mask & FACE_BITS.paint).toBe(0);
  });

  it('varies between soldiers of one empire', () => {
    const celts = CIVS.find(c => c.id === 'celts');
    const looks = sample(celts);
    expect(new Set(looks.map(l => l.mask)).size).toBeGreaterThan(2);
    expect(new Set(looks.map(l => l.hair)).size).toBeGreaterThan(2);
    // a beard always comes with a moustache
    for (const l of looks) if (l.mask & FACE_BITS.beard) expect(l.mask & FACE_BITS.moustache).toBeTruthy();
  });

  it('falls back safely for an empire without a face table', () => {
    expect(faceLook({}, 0.5, 0.5, 0.5)).toEqual({ hair: '#2b2018', mask: 0 });
  });
});

describe('face geometry', () => {
  const flags = (geo) => {
    const m = geo.attributes.aMat.array, s = new Set();
    for (let i = 2; i < m.length; i += 3) s.add(Math.round(m[i]));
    return s;
  };

  it('every empire model carries hair, moustache and beard parts', () => {
    for (const civ of CIVS) for (const lo of [false, true]) {
      const { geometry } = buildModel(civ, 'swordsman', UNIT_TYPES.swordsman, lo);
      const f = flags(geometry);
      expect(f.has(2)).toBe(true);
      // a head wrap (Mali) covers the hair; only the brows show, at high detail
      expect(f.has(4)).toBe(civ.face.hairStyle !== 'wrapped' || !lo);
      expect(f.has(6)).toBe(true);
      if (!lo) expect(f.has(5)).toBe(true);
    }
  });

  it('only painted empires get face paint, at high detail', () => {
    for (const civ of CIVS) {
      const hi = flags(buildModel(civ, 'spearman', UNIT_TYPES.spearman, false).geometry);
      const lo = flags(buildModel(civ, 'spearman', UNIT_TYPES.spearman, true).geometry);
      expect(hi.has(7)).toBe(!!civ.face.paint);
      expect(lo.has(7)).toBe(false);
    }
  });

  it('the high-detail head has more vertices than the low one', () => {
    const civ = CIVS[0];
    const hi = buildModel(civ, 'archer', UNIT_TYPES.archer, false).geometry.attributes.position.count;
    const lo = buildModel(civ, 'archer', UNIT_TYPES.archer, true).geometry.attributes.position.count;
    expect(hi).toBeGreaterThan(lo);
  });
});
