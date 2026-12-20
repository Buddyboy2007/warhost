// Battle simulation. Pure JavaScript with no rendering dependencies, so it can
// run headless in tests. Soldiers live in typed arrays (struct of arrays) and
// a uniform spatial grid answers "who is near me" queries.
//
// Three layers of AI, as in the design plan:
//   commander  -> picks targets for each regiment (updateRegiment)
//   regiment   -> formation anchor, facing and mode
//   soldier    -> movement, melee, shooting, charging, fleeing (tick)

import { UNIT_TYPES, UNIT_ORDER, COUNTER, computeDamage } from '../data/units.js';
import { FIELD } from './terrain.js';

export const DT = 1 / 30;
const G = 9.81;
const CELL = 4;
const GRID_HALF = FIELD + 120;
const GRID_N = Math.ceil((GRID_HALF * 2) / CELL);
const MAX_PROJ = 12000;
// duel-style melee
export const WIND = 0.18;      // seconds from swing start to the blow landing
export const STAGGER = 0.45;   // seconds a hit soldier needs to recover
const PAIR_W = 0.9;            // how strongly soldiers avoid a foe someone else is already fighting

// soldier states
export const ALIVE = 0, DEAD = 1, ROUT = 2, GONE = 3;
// projectile kinds
export const ARROW = 0, BOLT = 1, BALL = 2;

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const TYPE_INDEX = Object.fromEntries(UNIT_ORDER.map((t, i) => [t, i]));
const DEFS = UNIT_ORDER.map(t => UNIT_TYPES[t]);
const CLS = DEFS.map(d => d.cls);

const MAX_REG = { inf: 240, ranged: 160, cav: 90, siege: 10 };
function regCap(def) {
  if (def.cls === 'siege') return MAX_REG.siege;
  if (def.mounted) return MAX_REG.cav;
  if (def.cls === 'ranged') return MAX_REG.ranged;
  return MAX_REG.inf;
}
function spacingOf(def) {
  if (def.cls === 'siege') return 7;
  if (def.mounted) return 2.6;
  if (def.cls === 'ranged') return 1.5;
  return 1.15;
}
function colsOf(def, n) {
  if (def.cls === 'siege') return Math.max(1, n);
  if (def.mounted) return Math.max(6, Math.min(30, Math.round(Math.sqrt(n * 2.5))));
  if (def.cls === 'ranged') return Math.max(10, Math.min(60, Math.round(Math.sqrt(n * 6))));
  return Math.max(10, Math.min(48, Math.round(Math.sqrt(n * 3.2))));
}

/**
 * setup = { armies: [{ civId, name, regiments: [{ type, count }] }, ...2],
 *           morale: true, seed: 1, distance: 1 }
 * heightAt(x, z) -> metres
 */
export function createBattle(setup, heightAt) {
  const rand = mulberry32(setup.seed ?? 1);
  let N = 0;
  for (const a of setup.armies) for (const r of a.regiments) N += Math.max(0, r.count | 0);

  const B = {
    N, time: 0, tickNo: 0, rand, heightAt, morale: setup.morale !== false,
    winner: -1, over: false,
    x: new Float32Array(N), z: new Float32Array(N), y: new Float32Array(N),
    px: new Float32Array(N), pz: new Float32Array(N), py: new Float32Array(N),
    vx: new Float32Array(N), vz: new Float32Array(N), face: new Float32Array(N),
    hp: new Float32Array(N), team: new Uint8Array(N), type: new Uint8Array(N),
    reg: new Int32Array(N), slot: new Int32Array(N), target: new Int32Array(N).fill(-1),
    cd: new Float32Array(N), rcd: new Float32Array(N), ammo: new Int16Array(N),
    state: new Uint8Array(N), deathT: new Float32Array(N), phase: new Float32Array(N),
    atkT: new Float32Array(N).fill(1), speed: new Float32Array(N), chargeReady: new Uint8Array(N),
    kills: new Uint16Array(N), vari: new Float32Array(N), deathDir: new Float32Array(N),
    hitT: new Float32Array(N).fill(1), wind: new Float32Array(N), pend: new Int32Array(N).fill(-1),
    foes: new Uint8Array(N), // how many enemies currently target this soldier
    regs: [],
    // spatial grid
    cellStart: new Int32Array(GRID_N * GRID_N + 1), cellItems: new Int32Array(N), cellOf: new Int32Array(N),
    // projectiles
    proj: {
      n: 0, x: new Float32Array(MAX_PROJ), y: new Float32Array(MAX_PROJ), z: new Float32Array(MAX_PROJ),
      vx: new Float32Array(MAX_PROJ), vy: new Float32Array(MAX_PROJ), vz: new Float32Array(MAX_PROJ),
      kind: new Uint8Array(MAX_PROJ), team: new Uint8Array(MAX_PROJ), dmg: new Float32Array(MAX_PROJ),
      ap: new Float32Array(MAX_PROJ), owner: new Int32Array(MAX_PROJ), life: new Float32Array(MAX_PROJ),
      stuck: new Uint8Array(MAX_PROJ), bounces: new Uint8Array(MAX_PROJ), hits: new Uint8Array(MAX_PROJ)
    },
    events: [],
    stats: setup.armies.map(a => ({
      name: a.name, start: 0, alive: 0, dead: 0, routed: 0, kills: 0,
      byType: {} // type -> { start, lost, kills }
    })),
    armies: setup.armies
  };

  let idx = 0;
  setup.armies.forEach((army, team) => {
    const side = team === 0 ? -1 : 1;
    const facing = team === 0 ? 0 : Math.PI;
    const groups = { front: [], ranged: [], cav: [], rear: [] };
    for (const r of army.regiments) {
      const def = UNIT_TYPES[r.type];
      if (!def || !(r.count > 0)) continue;
      let left = r.count | 0;
      const cap = regCap(def);
      const chunks = Math.ceil(left / cap);
      const per = Math.ceil(left / chunks);
      while (left > 0) {
        const n = Math.min(per, left); left -= n;
        const reg = makeRegiment(B, team, r.type, n, facing);
        const g = def.cls === 'siege' ? 'rear' : def.mounted ? 'cav' : def.cls === 'ranged' ? 'ranged' : 'front';
        groups[g].push(reg);
      }
    }
    const total = army.regiments.reduce((s, r) => s + (r.count | 0), 0);
    const D = (70 + Math.min(70, total / 300)) * (setup.distance ?? 1);
    let z = side * D;
    const frontDepth = layoutRows(groups.front, z, side, FIELD * 1.5);
    const rangedZ = groups.front.length ? z - side * 0 + side * (frontDepth + 10) : z;
    const rangedDepth = layoutRows(groups.ranged, rangedZ, side, FIELD * 1.6);
    // cavalry wings
    const frontHalf = rowHalfWidth(groups.front.length ? groups.front : groups.ranged);
    let wingL = -frontHalf - 14, wingR = frontHalf + 14;
    groups.cav.forEach((reg, i) => {
      const w = reg.cols * reg.spacing;
      if (i % 2 === 0) { reg.cx = Math.max(-FIELD + w / 2, wingL - w / 2); wingL -= w + 8; }
      else { reg.cx = Math.min(FIELD - w / 2, wingR + w / 2); wingR += w + 8; }
      reg.cz = z + side * (Math.floor(i / 2) * 16);
    });
    layoutRows(groups.rear, z + side * (frontDepth + rangedDepth + 34), side, FIELD * 1.6);

    for (const reg of [...groups.front, ...groups.ranged, ...groups.cav, ...groups.rear]) {
      reg.id = B.regs.length; B.regs.push(reg);
      reg.goalX = reg.cx; reg.goalZ = reg.cz;
      for (let s = 0; s < reg.count; s++) {
        const i = idx++;
        reg.members.push(i);
        const def = reg.def;
        B.team[i] = team; B.type[i] = TYPE_INDEX[reg.type]; B.reg[i] = reg.id; B.slot[i] = s;
        const p = slotPos(reg, s);
        const jx = (rand() - 0.5) * reg.spacing * 0.25, jz = (rand() - 0.5) * reg.spacing * 0.25;
        B.x[i] = B.px[i] = p.x + jx; B.z[i] = B.pz[i] = p.z + jz;
        B.y[i] = B.py[i] = heightAt(B.x[i], B.z[i]);
        B.face[i] = reg.dir;
        B.hp[i] = def.hp * (0.92 + rand() * 0.16);
        B.ammo[i] = def.ranged ? def.ranged.ammo : 0;
        B.rcd[i] = def.ranged ? rand() * def.ranged.cooldown : 0;
        B.cd[i] = rand() * def.cooldown;
        B.phase[i] = rand() * 6.283;
        B.chargeReady[i] = def.charge ? 1 : 0;
        B.vari[i] = rand();
        B.speed[i] = 1;
      }
      const st = B.stats[team];
      st.start += reg.count;
      const bt = st.byType[reg.type] ||= { start: 0, lost: 0, kills: 0 };
      bt.start += reg.count;
    }
  });
  B.N = idx;
  for (const s of B.stats) s.alive = s.start;
  return B;
}

function makeRegiment(B, team, type, count, facing) {
  const def = UNIT_TYPES[type];
  return {
    id: -1, team, type, def, count, members: [], cols: Math.min(count, colsOf(def, count)),
    spacing: spacingOf(def), cx: 0, cz: 0, dir: facing, goalX: 0, goalZ: 0,
    mode: 'form', target: -1, morale: def.morale + 20, shock: 0, alive: count,
    centX: 0, centZ: 0, dead: false, routing: false, engagedT: 0, withdraws: 0, run: false,
    holdUntil: def.mounted ? 5 + B.rand() * 4 : def.cls === 'siege' ? 0 : B.rand() * 2
  };
}

function rowHalfWidth(regs) {
  let minX = 0, maxX = 0;
  for (const r of regs) { const w = r.cols * r.spacing / 2; minX = Math.min(minX, r.cx - w); maxX = Math.max(maxX, r.cx + w); }
  return Math.max(-minX, maxX, 20);
}

// Lay regiments left-to-right, wrapping into extra rows when too wide.
// Returns the total depth used.
function layoutRows(regs, z, side, maxW) {
  if (!regs.length) return 0;
  const rows = [[]]; let w = 0;
  for (const r of regs) {
    const rw = r.cols * r.spacing + 6;
    if (w + rw > maxW && rows[rows.length - 1].length) { rows.push([]); w = 0; }
    rows[rows.length - 1].push(r); w += rw;
  }
  let depth = 0;
  for (const row of rows) {
    const total = row.reduce((s, r) => s + r.cols * r.spacing + 6, -6);
    let x = -total / 2;
    let rowDepth = 0;
    for (const r of row) {
      const rw = r.cols * r.spacing;
      r.cx = x + rw / 2; r.cz = z + side * depth;
      x += rw + 6;
      rowDepth = Math.max(rowDepth, Math.ceil(r.count / r.cols) * r.spacing);
    }
    depth += rowDepth + 8;
  }
  return depth;
}

function slotPos(reg, s) {
  const col = s % reg.cols, row = Math.floor(s / reg.cols);
  const lx = (col - (reg.cols - 1) / 2) * reg.spacing + (row % 2 ? reg.spacing * 0.25 : 0);
  const lz = -row * reg.spacing;
  const sn = Math.sin(reg.dir), cs = Math.cos(reg.dir);
  // forward = (sin, cos); right = (cos, -sin)
  return { x: reg.cx + lx * cs + lz * sn, z: reg.cz - lx * sn + lz * cs };
}

// ---------------------------------------------------------------- grid
function cellIndex(x, z) {
  let cx = Math.floor((x + GRID_HALF) / CELL), cz = Math.floor((z + GRID_HALF) / CELL);
  if (cx < 0) cx = 0; else if (cx >= GRID_N) cx = GRID_N - 1;
  if (cz < 0) cz = 0; else if (cz >= GRID_N) cz = GRID_N - 1;
  return cz * GRID_N + cx;
}

function buildGrid(B) {
  const { cellStart, cellItems, cellOf, state, x, z, N } = B;
  cellStart.fill(0);
  for (let i = 0; i < N; i++) {
    if (state[i] === DEAD || state[i] === GONE) { cellOf[i] = -1; continue; }
    const c = cellIndex(x[i], z[i]); cellOf[i] = c; cellStart[c + 1]++;
  }
  for (let c = 0; c < GRID_N * GRID_N; c++) cellStart[c + 1] += cellStart[c];
  const fill = B._fill || (B._fill = new Int32Array(GRID_N * GRID_N));
  fill.fill(0);
  for (let i = 0; i < N; i++) {
    const c = cellOf[i]; if (c < 0) continue;
    cellItems[cellStart[c] + fill[c]++] = i;
  }
}

/**
 * Nearest enemy (not gone) within r of soldier i, or -1. With pair set, an
 * enemy someone else is already fighting counts as farther away, so a melee
 * breaks up into one-on-one fights instead of mobs.
 */
function nearestEnemy(B, i, r, pair = false) {
  const { x, z, team, state, cellStart, cellItems } = B;
  const xi = x[i], zi = z[i], ti = team[i];
  const c0x = Math.max(0, Math.floor((xi - r + GRID_HALF) / CELL)), c1x = Math.min(GRID_N - 1, Math.floor((xi + r + GRID_HALF) / CELL));
  const c0z = Math.max(0, Math.floor((zi - r + GRID_HALF) / CELL)), c1z = Math.min(GRID_N - 1, Math.floor((zi + r + GRID_HALF) / CELL));
  let best = -1, bd = r * r;
  for (let cz = c0z; cz <= c1z; cz++) {
    for (let cx = c0x; cx <= c1x; cx++) {
      const c = cz * GRID_N + cx;
      for (let k = cellStart[c], e = cellStart[c + 1]; k < e; k++) {
        const j = cellItems[k];
        if (team[j] === ti || state[j] !== ALIVE && state[j] !== ROUT) continue;
        const dx = x[j] - xi, dz = z[j] - zi;
        let d = dx * dx + dz * dz;
        if (pair) {
          const others = B.foes[j] - (B.target[i] === j ? 1 : 0);
          if (others > 0) d *= (1 + PAIR_W * others) ** 2;
        }
        if (d < bd) { bd = d; best = j; }
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- combat
function kill(B, victim, attacker, dirX, dirZ) {
  if (B.state[victim] === DEAD || B.state[victim] === GONE) return;
  B.state[victim] = DEAD; B.hp[victim] = 0; B.deathT[victim] = 0;
  B.deathDir[victim] = Math.atan2(dirX, dirZ);
  // thrown back along the blow; the body slides to a stop and stays where it falls
  const throwV = DEFS[B.type[victim]].mounted ? 1.4 : 2.6;
  B.vx[victim] = dirX * throwV; B.vz[victim] = dirZ * throwV;
  B.pend[victim] = -1;
  const tv = B.team[victim];
  const sv = B.stats[tv]; sv.alive--; sv.dead++;
  sv.byType[UNIT_ORDER[B.type[victim]]].lost++;
  if (attacker >= 0) {
    B.kills[attacker]++;
    const sa = B.stats[B.team[attacker]]; sa.kills++;
    sa.byType[UNIT_ORDER[B.type[attacker]]].kills++;
  }
  B.regs[B.reg[victim]].alive--;
  B.events.push({ t: 'death', i: victim });
}

function damage(B, victim, attacker, amount, dirX, dirZ) {
  if (B.state[victim] === DEAD || B.state[victim] === GONE) return;
  B.hp[victim] -= amount;
  if (amount > 6) {
    const dv = DEFS[B.type[victim]];
    B.events.push({ t: 'hit', i: victim, x: B.x[victim], y: B.y[victim] + (dv.mounted ? 2.2 : 1.3), z: B.z[victim], big: amount > 40 });
    // flinch: knocked back a step and unable to swing until recovered
    B.hitT[victim] = 0;
    const push = Math.min(3, 0.8 + amount / 12) / dv.mass;
    B.vx[victim] += dirX * push; B.vz[victim] += dirZ * push;
  }
  if (B.hp[victim] <= 0) kill(B, victim, attacker, dirX, dirZ);
}

function meleeStrike(B, i, j) {
  const di = DEFS[B.type[i]], dj = DEFS[B.type[j]];
  const dx = B.x[i] - B.x[j], dz = B.z[i] - B.z[j];
  const len = Math.hypot(dx, dz) || 1;
  // is the attacker in front of the defender?
  const front = (Math.sin(B.face[j]) * dx + Math.cos(B.face[j]) * dz) / len;
  let chance = 0.5 + (di.skill - dj.skill * 0.6) * 0.6;
  if (front < -0.2) chance += 0.25; // flank/rear
  if (B.state[j] === ROUT) chance += 0.3;
  chance = Math.min(0.92, Math.max(0.15, chance));
  if (B.rand() > chance) return;
  let dmg = computeDamage(di.damage, di.ap, di.cls, dj, B.rand());
  if (front > 0.3 && dj.shield > 0 && B.state[j] === ALIVE && B.rand() < dj.shield * 0.8) {
    dmg *= 0.25;
    B.events.push({ t: 'block', x: B.x[j], y: B.y[j] + 1.3, z: B.z[j] });
  }
  damage(B, j, i, dmg, -dx / len, -dz / len);
}

function chargeImpact(B, i, rad) {
  const di = DEFS[B.type[i]];
  const sn = Math.sin(B.face[i]), cs = Math.cos(B.face[i]);
  const { x, z, team, state, cellStart, cellItems } = B;
  const xi = x[i] + sn * 1.2, zi = z[i] + cs * 1.2;
  const r = rad + 1.2;
  const c0x = Math.max(0, Math.floor((xi - r + GRID_HALF) / CELL)), c1x = Math.min(GRID_N - 1, Math.floor((xi + r + GRID_HALF) / CELL));
  const c0z = Math.max(0, Math.floor((zi - r + GRID_HALF) / CELL)), c1z = Math.min(GRID_N - 1, Math.floor((zi + r + GRID_HALF) / CELL));
  let hits = 0;
  for (let cz = c0z; cz <= c1z && hits < 4; cz++) for (let cx = c0x; cx <= c1x && hits < 4; cx++) {
    const c = cz * GRID_N + cx;
    for (let k = cellStart[c], e = cellStart[c + 1]; k < e && hits < 4; k++) {
      const j = cellItems[k];
      if (team[j] === team[i] || (state[j] !== ALIVE && state[j] !== ROUT)) continue;
      const dx = x[j] - xi, dz = z[j] - zi;
      if (dx * dx + dz * dz > r * r) continue;
      hits++;
      const dj = DEFS[B.type[j]];
      // braced spears facing the charge punish it
      const facing = Math.sin(B.face[j]) * sn + Math.cos(B.face[j]) * cs; // -1 = face to face
      if (dj.brace && facing < -0.4 && state[j] === ALIVE) {
        damage(B, i, j, dj.damage * dj.brace * (0.8 + B.rand() * 0.4), sn, cs);
        if (B.rand() < 0.5) continue; // the horse balks
      }
      // horse meets charging horse face to face: both lines take the shock
      if (dj.mounted && dj.charge && B.chargeReady[j] && B.speed[j] > 0.55 && facing < -0.4 && state[j] === ALIVE) {
        B.chargeReady[j] = 0;
        damage(B, i, j, computeDamage(dj.charge, 0.3, 'cav', di, B.rand()), -sn, -cs);
        B.vx[j] *= 0.45; B.vz[j] *= 0.45;
      }
      const mass = dj.mass;
      damage(B, j, i, computeDamage(di.charge, 0.3, 'cav', dj, B.rand()), sn, cs);
      B.vx[j] += sn * 9 / mass; B.vz[j] += cs * 9 / mass;
      const rj = B.regs[B.reg[j]]; rj.shock = Math.min(40, rj.shock + (facing > -0.2 ? 3 : 1));
    }
  }
  if (hits) {
    B.chargeReady[i] = 0;
    B.vx[i] *= 0.45; B.vz[i] *= 0.45;
    B.events.push({ t: 'charge', x: B.x[i], y: B.y[i], z: B.z[i] });
  }
}

function fire(B, i, j) {
  const d = DEFS[B.type[i]], rd = d.ranged, P = B.proj;
  if (P.n >= MAX_PROJ) compactProjectiles(B);
  if (P.n >= MAX_PROJ) return;
  const k = P.n++;
  const sx = B.x[i], sz = B.z[i], sy = B.y[i] + (d.mounted ? 2.4 : rd.projectile === 'ball' ? 1.0 : 1.5);
  let tx = B.x[j], tz = B.z[j];
  const ty = B.y[j] + (DEFS[B.type[j]].mounted ? 1.6 : 1.0);
  let dx = tx - sx, dz = tz - sz;
  const dist = Math.hypot(dx, dz);
  const vh = rd.arc === 'high' ? rd.speed * 0.72 : rd.speed * 0.97;
  let T = dist / vh;
  // lead the target
  tx += B.vx[j] * T * 0.8; tz += B.vz[j] * T * 0.8;
  dx = tx - sx; dz = tz - sz;
  const d2 = Math.hypot(dx, dz) || 1;
  const spread = rd.spread * (1 + dist / 60);
  const g1 = (B.rand() + B.rand() + B.rand() - 1.5) * 1.3, g2 = (B.rand() + B.rand() + B.rand() - 1.5) * 1.3;
  const ang = Math.atan2(dx, dz) + g1 * spread;
  const rng = d2 * (1 + g2 * spread * 2.2);
  T = rng / vh;
  let aimY = ty;
  if (rd.projectile === 'ball') aimY = B.heightAt(tx, tz) + 0.6; // skim in to bounce through ranks
  P.x[k] = sx; P.y[k] = sy; P.z[k] = sz;
  P.vx[k] = Math.sin(ang) * vh; P.vz[k] = Math.cos(ang) * vh;
  P.vy[k] = (aimY - sy + 0.5 * G * T * T) / T;
  P.kind[k] = rd.projectile === 'arrow' ? ARROW : rd.projectile === 'bolt' ? BOLT : BALL;
  P.team[k] = B.team[i]; P.dmg[k] = rd.damage; P.ap[k] = rd.ap; P.owner[k] = i;
  P.life[k] = rd.projectile === 'ball' ? 12 : 10; P.stuck[k] = 0; P.bounces[k] = 0; P.hits[k] = 0;
  B.ammo[i]--;
  B.atkT[i] = 0;
  B.events.push({ t: 'fire', kind: P.kind[k], x: sx, y: sy, z: sz, dir: ang, i });
}

function compactProjectiles(B) {
  // drop the oldest stuck arrows first
  const P = B.proj; let w = 0;
  for (let r = 0; r < P.n; r++) {
    if (P.stuck[r] && P.life[r] < 6) continue;
    if (r !== w) for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'kind', 'team', 'dmg', 'ap', 'owner', 'life', 'stuck', 'bounces', 'hits']) P[key][w] = P[key][r];
    w++;
  }
  P.n = w;
}

function projectileHits(B, k) {
  const P = B.proj;
  const px = P.x[k], pz = P.z[k], py = P.y[k];
  const { x, z, y, team, state, cellStart, cellItems } = B;
  const r = P.kind[k] === BALL ? 1.0 : 1.2;
  const c0x = Math.max(0, Math.floor((px - r + GRID_HALF) / CELL)), c1x = Math.min(GRID_N - 1, Math.floor((px + r + GRID_HALF) / CELL));
  const c0z = Math.max(0, Math.floor((pz - r + GRID_HALF) / CELL)), c1z = Math.min(GRID_N - 1, Math.floor((pz + r + GRID_HALF) / CELL));
  for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
    const c = cz * GRID_N + cx;
    for (let q = cellStart[c], e = cellStart[c + 1]; q < e; q++) {
      const j = cellItems[q];
      if (team[j] === P.team[k] || (state[j] !== ALIVE && state[j] !== ROUT)) continue;
      const dj = DEFS[B.type[j]];
      const hr = P.kind[k] === BALL ? dj.radius + 0.35 : dj.mounted ? 0.9 : 0.42;
      const dx = x[j] - px, dz = z[j] - pz;
      if (dx * dx + dz * dz > hr * hr) continue;
      const top = y[j] + (dj.mounted ? 2.8 : 1.85);
      if (py < y[j] - 0.2 || py > top) continue;
      const vl = Math.hypot(P.vx[k], P.vz[k]) || 1;
      const dirX = P.vx[k] / vl, dirZ = P.vz[k] / vl;
      if (P.kind[k] === BALL) {
        // each soldier hit once per ball: cheap filter by kill credit
        damage(B, j, P.owner[k], computeDamage(P.dmg[k], P.ap[k], 'siege', dj, B.rand()), dirX, dirZ);
        P.dmg[k] *= 0.7; P.vx[k] *= 0.9; P.vz[k] *= 0.9;
        P.hits[k]++;
        if (P.hits[k] > 7 || P.dmg[k] < 25) { P.life[k] = 0; return; }
        continue;
      }
      // arrows/bolts: shield block from the front
      const front = -(Math.sin(B.face[j]) * dirX + Math.cos(B.face[j]) * dirZ);
      if (front > 0.3 && dj.shield > 0 && state[j] === ALIVE && B.rand() < dj.shield * 1.4) {
        B.events.push({ t: 'block', x: px, y: py, z: pz });
      } else {
        damage(B, j, P.owner[k], computeDamage(P.dmg[k], P.ap[k], 'ranged', dj, B.rand()), dirX, dirZ);
      }
      P.life[k] = 0; // consumed
      return;
    }
  }
}

function stepProjectiles(B, dt) {
  const P = B.proj;
  for (let k = 0; k < P.n; k++) {
    if (P.life[k] <= 0) continue;
    P.life[k] -= dt;
    if (P.stuck[k]) continue;
    const kind = P.kind[k];
    P.vy[k] -= G * dt;
    const steps = kind === BALL ? 3 : 2; // sub-steps so fast shot does not tunnel
    for (let s = 0; s < steps && P.life[k] > 0; s++) {
      P.x[k] += P.vx[k] * dt / steps; P.y[k] += P.vy[k] * dt / steps; P.z[k] += P.vz[k] * dt / steps;
      const gy = B.heightAt(P.x[k], P.z[k]);
      if (P.y[k] - gy < 3) projectileHits(B, k);
      if (P.life[k] <= 0) break;
      if (P.y[k] <= gy) {
        if (kind === BALL) {
          P.y[k] = gy;
          const sp = Math.hypot(P.vx[k], P.vz[k]);
          if (P.bounces[k] < 3 && Math.abs(P.vy[k]) > 4) {
            P.vy[k] = -P.vy[k] * 0.38; P.vx[k] *= 0.72; P.vz[k] *= 0.72; P.bounces[k]++;
            B.events.push({ t: 'impact', x: P.x[k], y: gy, z: P.z[k], big: true });
          } else {
            P.vy[k] = 0; P.vx[k] *= 0.96; P.vz[k] *= 0.96;
            if (sp < 4) { P.stuck[k] = 1; P.life[k] = Math.min(P.life[k], 5); }
          }
        } else {
          P.y[k] = gy + 0.05; P.stuck[k] = 1; P.life[k] = 14;
          if (B.rand() < 0.15) B.events.push({ t: 'impact', x: P.x[k], y: gy, z: P.z[k], big: false });
        }
        break;
      }
    }
  }
  // occasional compaction of dead entries
  if ((B.tickNo & 63) === 0) {
    let w = 0;
    for (let r = 0; r < P.n; r++) {
      if (P.life[r] <= 0) continue;
      if (r !== w) for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'kind', 'team', 'dmg', 'ap', 'owner', 'life', 'stuck', 'bounces', 'hits']) P[key][w] = P[key][r];
      w++;
    }
    P.n = w;
  }
}

// ---------------------------------------------------------------- regiment AI
function regDist(a, b) { return Math.hypot(a.centX - b.centX, a.centZ - b.centZ); }

function updateRegiment(B, r) {
  if (r.dead) return;
  let n = 0, sx = 0, sz = 0;
  for (const i of r.members) if (B.state[i] === ALIVE) { n++; sx += B.x[i]; sz += B.z[i]; }
  if (!n) { if (!r.routing) r.dead = true; return; }
  r.centX = sx / n; r.centZ = sz / n;
  if (r.routing) return;
  const def = r.def;

  // morale
  const loss = 1 - r.alive / r.count;
  r.shock = Math.max(0, r.shock - 1);
  const armyLoss = 1 - B.stats[r.team].alive / B.stats[r.team].start;
  r.morale = def.morale + 20 - loss * 110 - r.shock - (armyLoss > 0.55 ? 25 : 0);
  if (B.morale && r.morale < 0 && loss > 0.3) {
    r.routing = true; r.mode = 'rout';
    for (const i of r.members) if (B.state[i] === ALIVE) B.state[i] = ROUT;
    B.events.push({ t: 'rout', reg: r.id });
    return;
  }

  const enemies = B.regs.filter(e => e.team !== r.team && !e.dead && !e.routing && e.alive > 0);
  if (!enemies.length) { r.mode = 'form'; r.goalX = r.cx; r.goalZ = r.cz; return; }
  let near = enemies[0], nd = Infinity;
  for (const e of enemies) { const d = regDist(r, e); if (d < nd) { nd = d; near = e; } }

  if (B.time < r.holdUntil) { r.mode = 'form'; return; }

  const cls = def.cls;
  const ranged = def.ranged && B.ammo[r.members.find(i => B.state[i] === ALIVE)] > 0;
  r.run = false;

  if (cls === 'siege') {
    let best = null, bs = -1;
    for (const e of enemies) {
      const d = regDist(r, e);
      if (d > def.ranged.range) continue;
      const s = e.alive * (e.def.mounted ? 0.6 : 1) / (1 + d / 200);
      if (s > bs) { bs = s; best = e; }
    }
    if (nd < 14) { r.mode = 'engage'; r.target = near.id; }
    else if (best) { r.mode = 'fire'; r.target = best.id; aimAt(r, best); r.goalX = r.cx; r.goalZ = r.cz; }
    else { r.mode = 'advance'; r.target = near.id; setGoalToward(r, near, def.ranged.range * 0.8); }
    return;
  }

  if (def.skirmish && ranged) {
    // horse archers: keep 35-60m away, shoot on the move
    r.target = near.id; r.mode = 'fire'; r.run = true;
    const dx = r.centX - near.centX, dz = r.centZ - near.centZ, d = Math.hypot(dx, dz) || 1;
    if (d < 38) { r.goalX = clampF(r.centX + dx / d * 40 + dz / d * 20); r.goalZ = clampF(r.centZ + dz / d * 40 - dx / d * 20); }
    else if (d > 58) { r.goalX = near.centX + dx / d * 48; r.goalZ = near.centZ + dz / d * 48; }
    else { r.goalX = r.cx + dz / d * 6; r.goalZ = r.cz - dx / d * 6; r.run = false; }
    r.dir = Math.atan2(near.centX - r.cx, near.centZ - r.cz);
    return;
  }

  if (def.mounted) {
    // pick: ranged/siege first, avoid spear walls
    let tgt = near, ts = -Infinity;
    for (const e of enemies) {
      const d = regDist(r, e);
      let s = -d;
      if (e.def.cls === 'ranged' || e.def.cls === 'siege') s += 90;
      if (e.def.cls === 'spear' && e.mode !== 'rout') s -= 60;
      if (e.def.mounted) s += 20;
      if (s > ts) { ts = s; tgt = e; }
    }
    r.target = tgt.id;
    const d = regDist(r, tgt);
    if (r.mode === 'withdraw') {
      if (Math.hypot(r.cx - r.goalX, r.cz - r.goalZ) < 6 || B.time > r.withdrawUntil) {
        r.mode = 'charge';
        for (const i of r.members) B.chargeReady[i] = 1;
      }
      r.run = true; return;
    }
    if (r.mode === 'charge' || d < 70) {
      r.mode = 'charge'; r.run = true;
      r.goalX = tgt.centX; r.goalZ = tgt.centZ;
      r.dir = Math.atan2(tgt.centX - r.cx, tgt.centZ - r.cz);
      // count members locked in melee
      let engaged = 0;
      for (const i of r.members) if (B.state[i] === ALIVE && B.target[i] >= 0 && B.speed[i] < 0.35) engaged++;
      if (engaged > n * 0.4) r.engagedT += 0.5; else r.engagedT = Math.max(0, r.engagedT - 0.5);
      if (def.cycle && r.engagedT > 6 && r.withdraws < 4) {
        r.withdraws++; r.engagedT = 0; r.mode = 'withdraw';
        const dx = r.centX - tgt.centX, dz = r.centZ - tgt.centZ, dl = Math.hypot(dx, dz) || 1;
        r.cx = r.centX; r.cz = r.centZ;
        r.goalX = clampF(r.centX + dx / dl * 55); r.goalZ = clampF(r.centZ + dz / dl * 55);
        r.dir = Math.atan2(r.goalX - r.cx, r.goalZ - r.cz);
        r.withdrawUntil = B.time + 8;
      }
    } else {
      // swing wide around the flank
      r.mode = 'flank'; r.run = true;
      const ownSide = r.team === 0 ? -1 : 1;
      const side = Math.sign(r.cx - tgt.centX) || 1;
      r.goalX = clampF(tgt.centX + side * 45);
      r.goalZ = clampF(tgt.centZ + ownSide * 20);
      r.dir = Math.atan2(r.goalX - r.cx, r.goalZ - r.cz);
    }
    return;
  }

  if (ranged) {
    // foot archers / crossbows
    let tgt = null, td = Infinity;
    for (const e of enemies) { const d = regDist(r, e); if (d < def.ranged.range && d < td) { td = d; tgt = e; } }
    const threat = enemies.some(e => e.def.cls !== 'ranged' && e.def.cls !== 'siege' && regDist(r, e) < 24 && e.mode !== 'form');
    if (nd < 9) { r.mode = 'engage'; r.target = near.id; setGoalToward(r, near, 0); return; }
    if (threat && r.withdraws < 2 && def.cls === 'ranged') {
      r.withdraws++; r.mode = 'withdraw'; r.run = true;
      const ownSide = r.team === 0 ? -1 : 1;
      r.goalX = r.cx; r.goalZ = clampF(r.cz + ownSide * 30);
      r.withdrawUntil = B.time + 6;
      return;
    }
    if (r.mode === 'withdraw' && B.time < r.withdrawUntil) { r.run = true; return; }
    if (tgt) { r.mode = 'fire'; r.target = tgt.id; aimAt(r, tgt); r.goalX = r.cx; r.goalZ = r.cz; }
    else { r.mode = 'advance'; r.target = near.id; setGoalToward(r, near, def.ranged.range * 0.75); }
    return;
  }

  // melee infantry
  r.target = near.id;
  if (nd < 30) { r.mode = 'engage'; r.run = nd < 22; setGoalToward(r, near, 0); }
  else { r.mode = 'advance'; setGoalToward(r, near, 0); }
}

function clampF(v) { return Math.max(-FIELD, Math.min(FIELD, v)); }

function aimAt(r, e) { r.dir = turnToward(r.dir, Math.atan2(e.centX - r.cx, e.centZ - r.cz), 0.6); }

function setGoalToward(r, e, stopAt) {
  const dx = e.centX - r.cx, dz = e.centZ - r.cz, d = Math.hypot(dx, dz) || 1;
  const go = Math.max(0, d - stopAt);
  r.goalX = r.cx + dx / d * go; r.goalZ = r.cz + dz / d * go;
  r.dir = turnToward(r.dir, Math.atan2(dx, dz), 0.5);
}

function turnToward(a, b, max) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + Math.max(-max, Math.min(max, d));
}

function moveAnchors(B, dt) {
  for (const r of B.regs) {
    if (r.dead || r.routing) continue;
    const def = r.def;
    const dx = r.goalX - r.cx, dz = r.goalZ - r.cz, d = Math.hypot(dx, dz);
    if (d < 0.1) continue;
    // slow the anchor if the soldiers are lagging behind it
    const lag = Math.hypot(r.centX - r.cx, r.centZ - r.cz);
    const spacingLag = Math.ceil(r.alive / r.cols) * r.spacing * 0.5;
    let sp = (r.run ? def.run * 0.92 : def.walk);
    if (lag > spacingLag + 6 && r.mode !== 'charge') sp *= 0.4;
    const step = Math.min(d, sp * dt);
    r.cx += dx / d * step; r.cz += dz / d * step;
  }
}

// ---------------------------------------------------------------- tick
export function tick(B, dt = DT) {
  if (B.over && B.time > B.overAt + 20) return;
  B.tickNo++; B.time += dt;
  buildGrid(B);

  // stagger regiment updates: each every ~0.5s
  const R = B.regs.length;
  for (let k = 0; k < R; k++) if ((k + B.tickNo) % 15 === 0) updateRegiment(B, B.regs[k]);
  moveAnchors(B, dt);

  const { N, x, z, vx, vz, face, state, team, type, reg, target } = B;
  const foes = B.foes;
  foes.fill(0);
  for (let i = 0; i < N; i++) {
    const t = target[i];
    if (t >= 0 && state[i] === ALIVE && foes[t] < 255) foes[t]++;
  }
  for (let i = 0; i < N; i++) {
    B.px[i] = x[i]; B.pz[i] = z[i]; B.py[i] = B.y[i];
    const st = state[i];
    if (st === GONE) continue;
    if (st === DEAD) {
      if (B.deathT[i] < 1) {
        B.deathT[i] = Math.min(1, B.deathT[i] + dt / 1.1);
        x[i] += vx[i] * dt; z[i] += vz[i] * dt;
        const fr = Math.max(0, 1 - 5 * dt);
        vx[i] *= fr; vz[i] *= fr;
      }
      continue;
    }
    const def = DEFS[type[i]];
    const r = B.regs[reg[i]];
    B.cd[i] -= dt; B.rcd[i] -= dt;
    if (B.atkT[i] < 1) B.atkT[i] = Math.min(1, B.atkT[i] + dt / (def.ranged && def.cls !== 'cav' ? 0.6 : 0.45));
    if (B.hitT[i] < 1) B.hitT[i] = Math.min(1, B.hitT[i] + dt / STAGGER);
    // a swing in progress lands once the wind-up is over, if the foe is still in reach
    if (B.pend[i] >= 0) {
      B.wind[i] -= dt;
      if (B.wind[i] <= 0) {
        const j = B.pend[i]; B.pend[i] = -1;
        if (st === ALIVE && (state[j] === ALIVE || state[j] === ROUT)) {
          const reach = def.reach + def.radius + DEFS[type[j]].radius + 0.6;
          if (Math.hypot(x[j] - x[i], z[j] - z[i]) <= reach) meleeStrike(B, i, j);
        }
      }
    }

    let gx, gz, spd = def.walk, wantFace = null;

    if (st === ROUT) {
      const away = team[i] === 0 ? -1 : 1;
      gx = x[i] + (B.vari[i] - 0.5) * 6; gz = z[i] + away * 20; spd = def.run * 0.95;
      if (Math.abs(z[i]) > FIELD + 40) { state[i] = GONE; const s = B.stats[team[i]]; s.alive--; s.routed++; r.alive--; continue; }
    } else {
      // target acquisition (staggered)
      const engaging = r.mode === 'engage' || r.mode === 'charge';
      if ((i + B.tickNo) % 6 === 0 || (target[i] >= 0 && state[target[i]] !== ALIVE && state[target[i]] !== ROUT)) {
        const rad = engaging ? (def.mounted ? 18 : 12) : def.cls === 'siege' ? 6 : 3.2;
        target[i] = nearestEnemy(B, i, rad, engaging && !def.ranged);
      }
      const t = target[i];
      let fighting = false;
      if (t >= 0) {
        const dj = DEFS[type[t]];
        const dx = x[t] - x[i], dz = z[t] - z[i], d = Math.hypot(dx, dz);
        const reach = def.reach + def.radius + dj.radius;
        // ranged soldiers in fire mode stay put unless something is right on them
        if (!(r.mode === 'fire' && d > 4)) {
          fighting = true;
          wantFace = Math.atan2(dx, dz);
          if (d > reach * 0.9) { gx = x[t]; gz = z[t]; spd = (engaging || d < 6) ? def.run : def.walk; }
          else { gx = x[i]; gz = z[i]; spd = 0; }
          if (def.charge && B.chargeReady[i] && B.speed[i] > 0.55 && d < reach + 1.5) chargeImpact(B, i, def.radius);
          if (d <= reach && B.cd[i] <= 0 && B.pend[i] < 0 && B.hitT[i] >= 0.6) {
            B.cd[i] = def.cooldown * (0.85 + B.rand() * 0.3);
            B.atkT[i] = 0;
            B.pend[i] = t; B.wind[i] = WIND;
          }
        }
      }
      if (!fighting) {
        const p = slotPos(r, B.slot[i]);
        gx = p.x; gz = p.z;
        const d = Math.hypot(gx - x[i], gz - z[i]);
        spd = r.run || d > 6 ? def.run : def.walk;
        if (d < 1.2) spd = Math.min(spd, d * 1.5);
        wantFace = d < 1.5 ? r.dir : null;
        // shooting
        if (def.ranged && B.ammo[i] > 0 && r.mode === 'fire' && B.rcd[i] <= 0 && (!def.mounted || def.skirmish)) {
          const tr = B.regs[r.target];
          if (tr && !tr.dead) {
            let j = -1;
            for (let tries = 0; tries < 4 && j < 0; tries++) {
              const c = tr.members[(B.rand() * tr.members.length) | 0];
              if (state[c] === ALIVE || state[c] === ROUT) j = c;
            }
            if (j >= 0) {
              const dd = Math.hypot(x[j] - x[i], z[j] - z[i]);
              if (dd < def.ranged.range) {
                fire(B, i, j);
                B.rcd[i] = def.ranged.cooldown * (0.85 + B.rand() * 0.35);
                if (!def.mounted) wantFace = Math.atan2(x[j] - x[i], z[j] - z[i]);
              } else B.rcd[i] = 0.5;
            }
          }
        }
      }
    }

    // steering
    let dx = gx - x[i], dz = gz - z[i];
    const d = Math.hypot(dx, dz);
    let tvx = 0, tvz = 0;
    if (d > 0.05 && spd > 0) { tvx = dx / d * spd; tvz = dz / d * spd; }
    const accel = def.mounted ? 1.6 : 5;
    const a = Math.min(1, accel * dt);
    vx[i] += (tvx - vx[i]) * a; vz[i] += (tvz - vz[i]) * a;
    x[i] += vx[i] * dt; z[i] += vz[i] * dt;
    const v = Math.hypot(vx[i], vz[i]);
    B.speed[i] = v / def.run;
    if (v > 0.6 && (wantFace === null || def.mounted)) wantFace = Math.atan2(vx[i], vz[i]);
    if (wantFace !== null) face[i] = turnToward(face[i], wantFace, (def.mounted ? 2.2 : 6) * dt);
    B.phase[i] += v * dt * (def.mounted ? 1.15 : 3.6);
  }

  separate(B);
  for (let i = 0; i < N; i++) {
    if (state[i] === GONE) continue;
    if (state[i] !== DEAD) {
      x[i] = Math.max(-FIELD - 60, Math.min(FIELD + 60, x[i]));
      z[i] = Math.max(-FIELD - 60, Math.min(FIELD + 60, z[i]));
    }
    B.y[i] = B.heightAt(x[i], z[i]);
  }
  stepProjectiles(B, dt);

  if (!B.over) {
    const fighting = B.stats.map((s, t) => {
      let n = 0; for (let i = 0; i < N; i++) if (team[i] === t && state[i] === ALIVE) { n++; break; }
      return n;
    });
    if (!fighting[0] || !fighting[1]) {
      B.over = true; B.overAt = B.time;
      B.winner = fighting[0] ? 0 : fighting[1] ? 1 : -1;
      B.events.push({ t: 'over', winner: B.winner });
    }
  }
}

function separate(B) {
  const { N, x, z, state, type, cellStart, cellItems, cellOf } = B;
  for (let i = 0; i < N; i++) {
    const st = state[i];
    if (st === DEAD || st === GONE) continue;
    const ri = DEFS[type[i]].radius, mi = DEFS[type[i]].mass;
    const c = cellOf[i]; if (c < 0) continue;
    const cx = c % GRID_N, cz = (c / GRID_N) | 0;
    let pushes = 0;
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
      const nx = cx + ox, nz = cz + oz;
      if (nx < 0 || nz < 0 || nx >= GRID_N || nz >= GRID_N) continue;
      const cc = nz * GRID_N + nx;
      for (let k = cellStart[cc], e = cellStart[cc + 1]; k < e; k++) {
        const j = cellItems[k];
        if (j <= i) continue;
        const sj = state[j]; if (sj === DEAD || sj === GONE) continue;
        const rr = ri + DEFS[type[j]].radius;
        const dx = x[j] - x[i], dz = z[j] - z[i], d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), o = (rr - d) * 0.5;
        const mj = DEFS[type[j]].mass, wi = mj / (mi + mj), wj = 1 - wi;
        const ux = dx / d, uz = dz / d;
        x[i] -= ux * o * wi; z[i] -= uz * o * wi;
        x[j] += ux * o * wj; z[j] += uz * o * wj;
        if (++pushes > 10) break;
      }
    }
  }
}

/** Run until over or maxTime seconds. Used by tests and the benchmark. */
export function runHeadless(B, maxTime = 600) {
  while (!B.over && B.time < maxTime) { tick(B); B.events.length = 0; }
  return B;
}

export { DEFS, TYPE_INDEX, UNIT_ORDER };
