import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as THREE from 'three';
import { buildSkeleton, readClips, poseMatrices, bakeClips } from '../scripts/bake/anim.mjs';
import { CLIP_SPEC, ATTACK_CLIPS, REGION, clipFor } from '../src/render/soldierClips.js';
import { parseSoldier, frameRows, buildRiggedModel } from '../src/render/soldierRig.js';
import { CIVS } from '../src/data/civs.js';
import { UNIT_TYPES, UNIT_ORDER } from '../src/data/units.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'models');
const meta = JSON.parse(readFileSync(path.join(dir, 'soldier.json'), 'utf8'));
const asset = parseSoldier(meta, new Uint8Array(readFileSync(path.join(dir, 'soldier.bin'))));
const DEAD = 1, ALIVE = 0, ROUT = 2;

// a two-joint skeleton: hip at the origin, a 1 m bone up, and a clip that
// turns the upper joint 90 degrees about Z over one second
function tinyGltf() {
  const arrays = [];
  const acc = (array, itemSize) => { arrays.push({ array, itemSize, count: array.length / itemSize }); return arrays.length - 1; };
  const ib = new Float32Array(32);
  new THREE.Matrix4().toArray(ib, 0);
  new THREE.Matrix4().makeTranslation(0, -1, 0).toArray(ib, 16);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  const json = {
    nodes: [
      { name: 'hip', children: [1] },
      { name: 'top', translation: [0, 1, 0] },
      { name: 'body', mesh: 0, skin: 0 }
    ],
    skins: [{ joints: [0, 1], inverseBindMatrices: acc(ib, 16) }],
    animations: [{
      name: 'Bend',
      samplers: [{ input: acc(new Float32Array([0, 1]), 1), output: acc(new Float32Array([0, 0, 0, 1, q.x, q.y, q.z, q.w]), 4) }],
      channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }]
    }]
  };
  return { json, accessor: (i) => arrays[i] };
}

const IDENTITY_ROWS = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

describe('animation bake', () => {
  it('gives identity skinning matrices in the bind pose', () => {
    const sk = buildSkeleton(tinyGltf());
    const m = poseMatrices(sk, null, 0);
    expect(Array.from(m.slice(0, 12))).toEqual(IDENTITY_ROWS);
    expect(Array.from(m.slice(12, 24)).map(v => +v.toFixed(6))).toEqual(IDENTITY_ROWS);
  });

  it('bakes the right number of frames and poses the joint', () => {
    const g = tinyGltf();
    const sk = buildSkeleton(g);
    const clips = readClips(g);
    const looped = bakeClips(sk, clips, [{ key: 'bend', src: 'Bend', loop: true }], 30);
    expect(looped.rows).toBe(30);                       // loops drop the closing frame
    const once = bakeClips(sk, clips, [{ key: 'bend', src: 'Bend', loop: false }], 30);
    expect(once.rows).toBe(31);
    expect(once.data.length).toBe(31 * 2 * 12);
    // last frame: a point 1 m above the upper joint ends up 1 m to the -X side of it
    const o = 30 * 24 + 12, d = once.data;
    const p = [0, 2, 0];
    const x = d[o] * p[0] + d[o + 1] * p[1] + d[o + 2] * p[2] + d[o + 3];
    const y = d[o + 4] * p[0] + d[o + 5] * p[1] + d[o + 6] * p[2] + d[o + 7];
    expect(x).toBeCloseTo(-1, 5);
    expect(y).toBeCloseTo(1, 5);
  });

  it('refuses a clip the source does not have', () => {
    const g = tinyGltf();
    expect(() => bakeClips(buildSkeleton(g), readClips(g), [{ key: 'x', src: 'Nope', loop: true }])).toThrow(/missing clip/);
  });
});

describe('shipped soldier asset', () => {
  it('has consistent sizes', () => {
    const v = meta.vertices, b = meta.bones.length;
    expect(b).toBe(65);
    expect(asset.position.length).toBe(v * 3);
    expect(asset.normal.length).toBe(v * 3);
    expect(asset.color.length).toBe(v * 3);
    expect(asset.region.length).toBe(v);
    expect(asset.skinIndex.length).toBe(v * 4);
    expect(asset.index.length).toBe(meta.triangles * 3);
    expect(asset.bind.length).toBe(b);
    expect(asset.frames.length).toBe(meta.frameRows * b * 12);
    expect(meta.triangles).toBeLessThan(5000);           // near-LOD budget
  });

  it('indexes only real vertices and bones, with weights summing to one', () => {
    for (const i of asset.index) expect(i).toBeLessThan(meta.vertices);
    const b = meta.bones.length;
    for (let i = 0; i < meta.vertices; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) { expect(asset.skinIndex[i * 4 + k]).toBeLessThan(b); w += asset.skinWeight[i * 4 + k]; }
      expect(Math.abs(w - 255)).toBeLessThanOrEqual(4);
      expect(Object.values(REGION)).toContain(asset.region[i]);
    }
  });

  it('bakes every clip, back to back, with the expected frame counts', () => {
    let row = 0;
    for (const s of CLIP_SPEC) {
      const c = meta.clips[s.key];
      expect(c, s.key).toBeTruthy();
      expect(c.start).toBe(row);
      expect(c.loop).toBe(s.loop);
      const n = Math.round(c.duration * meta.fps);
      expect(c.frames).toBe(s.loop ? n : n + 1);
      row += c.frames;
    }
    expect(row).toBe(meta.frameRows);
  });

  it('stands at soldier height', () => {
    let minY = Infinity, maxY = -Infinity;
    for (let i = 1; i < asset.position.length; i += 3) { minY = Math.min(minY, asset.position[i]); maxY = Math.max(maxY, asset.position[i]); }
    expect(minY).toBeGreaterThan(-0.05);
    expect(maxY).toBeGreaterThan(1.7);
    expect(maxY).toBeLessThan(1.9);
  });
});

describe('state to clip mapping', () => {
  const base = { state: ALIVE, speed: 0, phase: 0, atkT: 1, deathT: 0, engaged: false, attack: 'swing' };
  const attacks = [...new Set(Object.values(UNIT_TYPES).filter(d => !d.mounted && d.cls !== 'siege').map(d => d.attack))];

  it('covers every foot unit attack type', () => {
    for (const a of attacks) expect(ATTACK_CLIPS[a], a).toBeTruthy();
  });

  it('plays death for the fallen, whatever else is set', () => {
    for (const deathT of [0, 0.5, 1]) {
      const r = clipFor({ ...base, state: DEAD, deathT, atkT: 0.2, speed: 1 }, 3);
      expect(r).toEqual({ clip: 'death', t: deathT });
    }
  });

  it('plays the strike while attacking, then the ready pose when engaged', () => {
    for (const a of attacks) {
      const strike = clipFor({ ...base, attack: a, atkT: 0.5 }, 0);
      expect(strike.clip).toBe(ATTACK_CLIPS[a].strike);
      expect(clipFor({ ...base, attack: a, engaged: true }, 0).clip).toBe(ATTACK_CLIPS[a].ready);
      expect(clipFor({ ...base, attack: a, engaged: false }, 0).clip).toBe('idle');
    }
  });

  it('walks, jogs and runs by speed, also when routing', () => {
    expect(clipFor({ ...base, speed: 0.3 }, 0).clip).toBe('walk');
    expect(clipFor({ ...base, speed: 0.6 }, 0).clip).toBe('jog');
    expect(clipFor({ ...base, speed: 1 }, 0).clip).toBe('run');
    expect(clipFor({ ...base, state: ROUT, speed: 1 }, 0).clip).toBe('run');
  });

  it('keeps t inside the clip and frame rows inside it too', () => {
    const states = [ALIVE, DEAD, ROUT];
    for (const state of states) for (const attack of attacks) for (const speed of [0, 0.2, 0.6, 1.2])
      for (const atkT of [0, 0.3, 0.99, 1]) for (const phase of [-7, 0, 3.1, 100]) {
        const r = clipFor({ ...base, state, attack, speed, atkT, phase, deathT: 0.7, engaged: true }, 12.3, 0.4);
        expect(r.t).toBeGreaterThanOrEqual(0);
        expect(r.t).toBeLessThanOrEqual(1);
        const c = meta.clips[r.clip];
        const [a, b, k] = frameRows(meta, r.clip, r.t);
        for (const row of [a, b]) { expect(row).toBeGreaterThanOrEqual(c.start); expect(row).toBeLessThan(c.start + c.frames); }
        expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(1);
      }
  });

  it('wraps loops and holds the last frame of one-shot clips', () => {
    const w = meta.clips.walk;
    expect(frameRows(meta, 'walk', 0.9999)[1]).toBe(w.start);
    const d = meta.clips.death;
    expect(frameRows(meta, 'death', 1)).toEqual([d.start + d.frames - 1, d.start + d.frames - 1, 0]);
  });
});

describe('rigged models', () => {
  const foot = UNIT_ORDER.filter(t => !UNIT_TYPES[t].mounted && UNIT_TYPES[t].cls !== 'siege');
  for (const civ of CIVS) {
    it(`builds every foot unit of ${civ.name}`, () => {
      for (const type of foot) {
        const def = UNIT_TYPES[type];
        const g = buildRiggedModel(asset, civ, type, def);
        const n = g.attributes.position.count;
        for (const a of ['position', 'normal', 'color', 'aMat', 'skinIndex', 'skinWeight']) expect(g.attributes[a], a).toBeTruthy();
        expect(n).toBeGreaterThan(asset.meta.triangles * 3);  // body plus helmet and kit
        expect(n / 3).toBeLessThan(9000);
        const p = g.attributes.position.array, si = g.attributes.skinIndex.array;
        for (let i = 0; i < p.length; i++) expect(Number.isFinite(p[i])).toBe(true);
        for (let i = 0; i < si.length; i++) expect(si[i]).toBeLessThan(meta.bones.length);
        g.dispose();
      }
    });
  }
});

describe('model credits', () => {
  it('credits every shipped model file as CC0', () => {
    const credits = readFileSync(path.join(dir, 'CREDITS.md'), 'utf8');
    expect(credits).toMatch(/CC0/);
    expect(credits).toMatch(/Quaternius/);
    for (const f of readdirSync(dir)) if (f !== 'CREDITS.md') expect(credits, f).toContain(f);
  });
});
