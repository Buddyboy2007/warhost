// Headless benchmark: node scripts/bench.js [perArmy]
import { createBattle, tick, DT } from '../src/game/sim.js';
import { makeHeight, makeHeightSampler } from '../src/game/terrain.js';
import { BATTLEFIELDS } from '../src/data/maps.js';
const per = +(process.argv[2] || 2000);
const mix = (n) => [
  { type: 'spearman', count: n * 0.25 | 0 }, { type: 'swordsman', count: n * 0.25 | 0 },
  { type: 'archer', count: n * 0.15 | 0 }, { type: 'crossbowman', count: n * 0.08 | 0 },
  { type: 'horseman', count: n * 0.08 | 0 }, { type: 'lancer', count: n * 0.08 | 0 },
  { type: 'knight', count: n * 0.06 | 0 }, { type: 'horseArcher', count: n * 0.04 | 0 }, { type: 'cannon', count: Math.max(2, n * 0.01 | 0) }];
const h = makeHeightSampler(makeHeight(BATTLEFIELDS.plains));
const B = createBattle({ seed: 3, armies: [{ name: 'A', regiments: mix(per) }, { name: 'B', regiments: mix(per) }] }, h);
const t0 = performance.now(); let ticks = 0, worst = 0;
while (!B.over && B.time < 400) { const s = performance.now(); tick(B, DT); B.events.length = 0; worst = Math.max(worst, performance.now() - s); ticks++;
  if (ticks % 600 === 0) console.log(`t=${B.time.toFixed(0)}s alive ${B.stats[0].alive}/${B.stats[1].alive} routed ${B.stats[0].routed}/${B.stats[1].routed} proj ${B.proj.n}`); }
const ms = (performance.now() - t0) / ticks;
console.log(`N=${B.N} over=${B.over} winner=${B.winner} time=${B.time.toFixed(1)}s avgTick=${ms.toFixed(2)}ms worst=${worst.toFixed(1)}ms`);
for (const s of B.stats) console.log(s.name, JSON.stringify(s.byType));
