import { describe, it, expect } from 'vitest';
import { createBattle, tick, runHeadless, DT, ALIVE, DEAD, WIND, STAGGER } from '../src/game/sim.js';

const flat = () => 0;
const army = (civId, regiments) => ({ civId, regiments });

/** One soldier per side, placed by hand. */
function duel(seed, typeA = 'swordsman', typeB = 'swordsman') {
  const B = createBattle({ seed, morale: false, armies: [
    army('romans', [{ type: typeA, count: 1 }]),
    army('celts', [{ type: typeB, count: 1 }])
  ] }, flat);
  return B;
}

function place(B, i, x, z, face) {
  B.x[i] = B.px[i] = x; B.z[i] = B.pz[i] = z; B.face[i] = face;
  B.vx[i] = B.vz[i] = 0;
}

describe('timed swings', () => {
  it('lands the blow after the wind-up, never on the tick the swing starts', () => {
    let landedLater = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const B = duel(seed);
      place(B, 0, 0, 0, 0); place(B, 1, 0, 1.4, Math.PI);
      B.cd[0] = 0; B.cd[1] = 99; B.target[0] = 1; B.target[1] = -1;
      const hp0 = B.hp[1];
      tick(B);
      expect(B.atkT[0]).toBeLessThan(0.2); // swing started
      expect(B.hp[1]).toBe(hp0);           // ... but nothing landed yet
      for (let k = 0; k < Math.ceil(WIND / DT) + 1; k++) { B.cd[1] = 99; tick(B); }
      if (B.hp[1] < hp0) landedLater++;
    }
    expect(landedLater).toBeGreaterThan(10);
  });

  it('misses if the foe has stepped out of reach when the blow lands', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const B = duel(seed);
      place(B, 0, 0, 0, 0); place(B, 1, 0, 1.4, Math.PI);
      B.cd[0] = 0; B.cd[1] = 99; B.target[0] = 1;
      const hp0 = B.hp[1];
      tick(B);
      expect(B.pend[0]).toBe(1);
      place(B, 1, 0, 20, Math.PI); // jumps away mid-swing
      for (let k = 0; k < Math.ceil(WIND / DT) + 1; k++) { B.cd[1] = 99; B.target[1] = -1; tick(B); }
      expect(B.hp[1]).toBe(hp0);
    }
  });
});

describe('stagger', () => {
  it('a hit knocks the victim back, stops him swinging, and he recovers', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60 && !checked; seed++) {
      const B = duel(seed);
      place(B, 0, 0, 0, 0); place(B, 1, 0, 1.4, Math.PI);
      B.hp[1] = 1e6; // survives anything
      B.cd[0] = 0; B.cd[1] = 99; B.target[0] = 1;
      let hitAt = -1;
      for (let k = 0; k < 12 && hitAt < 0; k++) {
        B.cd[1] = 99; tick(B);
        if (B.hitT[1] < 0.2) hitAt = k;
      }
      if (hitAt < 0) continue;
      checked++;
      expect(B.vz[1]).toBeGreaterThan(0); // pushed away from the attacker (who is at lower z)
      // while staggered he cannot start a swing, even with his cooldown ready
      B.cd[1] = 0; B.target[1] = 0;
      tick(B);
      expect(B.pend[1]).toBe(-1);
      for (let k = 0; k < Math.ceil(STAGGER / DT) + 1; k++) { B.cd[0] = 99; tick(B); }
      expect(B.hitT[1]).toBe(1);
    }
    expect(checked).toBe(1);
  });
});

describe('pairing', () => {
  function mobbing() {
    // a line of 30 swordsmen against 30, squeezed together and fighting
    const B = createBattle({ seed: 4, morale: false, distance: 0.08, armies: [
      army('romans', [{ type: 'swordsman', count: 30 }]),
      army('celts', [{ type: 'swordsman', count: 30 }])
    ] }, flat);
    for (let i = 0; i < B.N; i++) B.hp[i] = 1e6;
    let mobbed = 0, samples = 0;
    for (let k = 0; k < 400; k++) {
      tick(B); B.events.length = 0;
      if (k > 200 && k % 10 === 0) {
        const n = new Uint8Array(B.N);
        for (let i = 0; i < B.N; i++) if (B.target[i] >= 0) n[B.target[i]]++;
        for (let i = 0; i < B.N; i++) { if (n[i] >= 2) mobbed++; samples++; }
      }
    }
    return mobbed / samples;
  }

  it('melee splits into one-on-one fights: few soldiers face two or more foes', () => {
    expect(mobbing()).toBeLessThan(0.15);
  });
});

describe('cavalry clash', () => {
  it('two charging horsemen meeting head-on both take the shock and slow', () => {
    let both = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const B = duel(seed, 'knight', 'knight');
      place(B, 0, 0, -3, 0); place(B, 1, 0, 3, Math.PI);
      B.vz[0] = 10; B.vz[1] = -10; B.speed[0] = B.speed[1] = 1;
      B.chargeReady[0] = B.chargeReady[1] = 1;
      B.target[0] = 1; B.target[1] = 0;
      const h0 = B.hp[0], h1 = B.hp[1];
      for (let k = 0; k < 10; k++) tick(B);
      expect(B.chargeReady[0] + B.chargeReady[1]).toBe(0);
      if (B.hp[0] < h0 && B.hp[1] < h1) both++;
    }
    expect(both).toBe(20);
  });
});

describe('falling', () => {
  it('the dead are thrown back along the blow, slide to a stop and stay', () => {
    const B = duel(1);
    place(B, 0, 0, 0, 0); place(B, 1, 0, 1.4, Math.PI);
    B.hp[1] = 1; B.cd[1] = 99;
    let k = 0;
    while (B.state[1] === ALIVE && k++ < 200) { B.cd[1] = 99; tick(B); }
    expect(B.state[1]).toBe(DEAD);
    const z0 = B.z[1];
    for (let n = 0; n < 60; n++) tick(B);
    const z1 = B.z[1];
    expect(z1).toBeGreaterThan(z0 + 0.2);  // slid away from the attacker
    for (let n = 0; n < 300; n++) tick(B);
    expect(B.z[1]).toBeCloseTo(z1, 3);     // then lies still
    expect(B.state[1]).toBe(DEAD);          // and never vanishes
  });

  it('big battles still finish', () => {
    const B = createBattle({ seed: 7, armies: [
      army('romans', [{ type: 'swordsman', count: 200 }, { type: 'knight', count: 40 }]),
      army('celts', [{ type: 'swordsman', count: 200 }, { type: 'knight', count: 40 }])
    ] }, flat);
    runHeadless(B, 600);
    expect(B.over).toBe(true);
  });
});
