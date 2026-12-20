import { describe, it, expect } from 'vitest';
import { createBattle, tick, runHeadless, mulberry32, ALIVE, DEAD } from '../src/game/sim.js';
import { makeHeight, makeHeightSampler } from '../src/game/terrain.js';
import { BATTLEFIELDS } from '../src/data/maps.js';

const flat = () => 0;
const army = (civId, regiments) => ({ civId, regiments });

describe('random numbers', () => {
  it('repeats for the same seed and stays in [0, 1)', () => {
    const a = mulberry32(42), b = mulberry32(42);
    for (let i = 0; i < 100; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('createBattle', () => {
  it('spawns every soldier on its own side', () => {
    const B = createBattle({ seed: 1, armies: [
      army('romans', [{ type: 'swordsman', count: 120 }, { type: 'archer', count: 40 }]),
      army('celts', [{ type: 'spearman', count: 100 }])
    ] }, flat);
    expect(B.N).toBe(260);
    expect(B.stats[0].start).toBe(160);
    expect(B.stats[1].start).toBe(100);
    for (let i = 0; i < B.N; i++) {
      expect(B.state[i]).toBe(ALIVE);
      expect(Math.sign(B.z[i])).not.toBe(0);
    }
    const side = t => { let s = 0, n = 0; for (let i = 0; i < B.N; i++) if (B.team[i] === t) { s += B.z[i]; n++; } return s / n; };
    expect(Math.sign(side(0))).toBe(-Math.sign(side(1)));
  });
});

describe('a battle', () => {
  it('ends with a winner and consistent casualty counts', () => {
    const B = createBattle({ seed: 3, morale: true, armies: [
      army('romans', [{ type: 'swordsman', count: 300 }, { type: 'archer', count: 80 }]),
      army('celts', [{ type: 'swordsman', count: 150 }])
    ] }, flat);
    runHeadless(B, 600);
    expect(B.over).toBe(true);
    expect(B.winner).toBe(0);
    for (const s of B.stats) {
      expect(s.alive + s.dead + s.routed).toBeLessThanOrEqual(s.start);
      expect(s.dead).toBeGreaterThanOrEqual(0);
    }
    expect(B.stats[0].kills).toBe(B.stats[1].dead);
    let dead = 0; for (let i = 0; i < B.N; i++) if (B.state[i] === DEAD) dead++;
    expect(dead).toBe(B.stats[0].dead + B.stats[1].dead);
  });

  it('gives the same result for the same seed', () => {
    const run = () => {
      const B = createBattle({ seed: 9, armies: [
        army('french', [{ type: 'knight', count: 60 }, { type: 'crossbowman', count: 80 }, { type: 'cannon', count: 4 }]),
        army('mongols', [{ type: 'horseArcher', count: 100 }, { type: 'lancer', count: 60 }])
      ] }, flat);
      runHeadless(B, 300);
      return [B.winner, B.time, B.stats[0].dead, B.stats[1].dead];
    };
    expect(run()).toEqual(run());
  });

  it('lets spearmen beat an equal number of horsemen', () => {
    const B = createBattle({ seed: 5, armies: [
      army('celts', [{ type: 'spearman', count: 120 }]),
      army('mongols', [{ type: 'horseman', count: 120 }])
    ] }, flat);
    runHeadless(B, 600);
    expect(B.winner).toBe(0);
  });

  it('pushes ranged events and fires every unit type without errors on hilly terrain', () => {
    const heightAt = makeHeightSampler(makeHeight(BATTLEFIELDS[Object.keys(BATTLEFIELDS)[0]], 12));
    const types = ['spearman', 'swordsman', 'archer', 'crossbowman', 'horseman', 'horseArcher', 'lancer', 'knight', 'cannon'];
    const B = createBattle({ seed: 2, armies: [
      army('french', types.map(type => ({ type, count: type === 'cannon' ? 3 : 30 }))),
      army('crusaders', types.map(type => ({ type, count: type === 'cannon' ? 3 : 30 })))
    ] }, heightAt);
    const seen = new Set();
    for (let k = 0; k < 30 * 90 && !B.over; k++) {
      tick(B);
      for (const e of B.events) seen.add(e.type ?? e.t ?? e[0]);
      B.events.length = 0;
    }
    expect(seen.size).toBeGreaterThan(1);
    for (let i = 0; i < B.N; i++) expect(Number.isFinite(B.x[i]) && Number.isFinite(B.z[i]) && Number.isFinite(B.y[i])).toBe(true);
  });
});
