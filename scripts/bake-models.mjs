// Offline bake of the near-camera soldier from the CC0 Quaternius packs
// (Universal Base Characters, Modular Character Outfits - Fantasy,
// Universal Animation Library). Writes src/assets/models/soldier.json + .bin (bundled inline):
//   - one merged, decimated body mesh (outfit + bare head and hands) with
//     texture colours baked to vertices, a region code per vertex and
//     four bone influences
//   - the bind matrix of every bone, so props can be pinned to hands/head
//   - a frame table of skinning matrices for every clip the game uses
// Usage: node scripts/bake-models.mjs <dir with the three extracted packs>
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';
import { readGltf } from './bake/gltf.mjs';
import { decodePng, sample } from './bake/png.mjs';
import { buildSkeleton, readClips, bakeClips, bindMatrices } from './bake/anim.mjs';
import { CLIP_SPEC, REGION } from '../src/render/soldierClips.js';

const root = process.argv[2];
if (!root) { console.error('usage: node scripts/bake-models.mjs <asset dir>'); process.exit(1); }
const find = (...parts) => {
  const p = path.join(root, ...parts);
  if (!fs.existsSync(p)) throw new Error(`missing asset ${p}`);
  return p;
};
const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "src", "assets", "models");

const OUTFIT = 'Modular Character Outfits - Fantasy[Standard]/Modular Character Outfits - Fantasy[Standard]';
const BASE = 'Universal Base Characters[Standard]/Universal Base Characters[Standard]';
const ANIM = 'Universal Animation Library[Standard]/Universal Animation Library[Standard]';

const peasant = readGltf(find(OUTFIT, 'Exports/glTF (Godot-Unreal)/Outfits/Male_Peasant.gltf'));
const hero = readGltf(find(BASE, 'Base Characters/Godot - UE/Superhero_Male_FullBody.gltf'));
const anim = readGltf(find(ANIM, 'Unreal-Godot/UAL1_Standard.glb'));
console.log('decoding textures…');
const texPeasant = decodePng(fs.readFileSync(find(OUTFIT, 'Textures/Peasant/T_Peasant_BaseColor.png')));
// the pack ships this one as "T_Superhero_Male_Ligh.png"
const heroTexName = fs.readdirSync(find(BASE, 'Base Characters/Textures')).find(f => /^T_Superhero_Male_Ligh/i.test(f));
const texHero = decodePng(fs.readFileSync(find(BASE, 'Base Characters/Textures', heroTexName)));
const texEye = decodePng(fs.readFileSync(find(BASE, 'Base Characters/Textures/T_Eye_Brown.png')));

const sk = buildSkeleton(peasant);
const boneIndex = new Map(sk.names.map((n, i) => [n, i]));
const KEEP_SKIN = new Set(['Head', 'neck_01', 'hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r']);
for (const n of sk.names) if (/_0\d_[lr]$|_leaf_[lr]$/.test(n) && !/ball/.test(n)) KEEP_SKIN.add(n);

// ---------------------------------------------------------------- gather parts
function meshPart(gltf, meshName, region, tex, opts = {}) {
  const { json, accessor } = gltf;
  const mesh = json.meshes.find(m => m.name === meshName);
  if (!mesh) throw new Error(`mesh ${meshName} not found`);
  const jn = json.skins[0].joints.map(i => json.nodes[i].name);
  const pr = mesh.primitives[0];
  const P = accessor(pr.attributes.POSITION), N = accessor(pr.attributes.NORMAL), UV = accessor(pr.attributes.TEXCOORD_0);
  const J = accessor(pr.attributes.JOINTS_0).array, W = accessor(pr.attributes.WEIGHTS_0).array;
  const I = accessor(pr.indices).array;
  const n = P.count;
  const skinIdx = new Uint8Array(n * 4), skinW = new Float32Array(n * 4), dom = new Array(n);
  for (let v = 0; v < n; v++) {
    let best = 0;
    for (let k = 0; k < 4; k++) {
      const b = boneIndex.get(jn[J[v * 4 + k]]);
      if (b === undefined) throw new Error(`bone ${jn[J[v * 4 + k]]} not in skeleton`);
      skinIdx[v * 4 + k] = b; skinW[v * 4 + k] = W[v * 4 + k];
      if (W[v * 4 + k] > W[v * 4 + best]) best = k;
    }
    dom[v] = jn[J[v * 4 + best]];
  }
  let tris = [];
  for (let t = 0; t < I.length; t += 3) {
    if (opts.filter && !opts.filter(dom[I[t]], dom[I[t + 1]], dom[I[t + 2]])) continue;
    tris.push(I[t], I[t + 1], I[t + 2]);
  }
  const col = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) col.set(opts.color ?? sample(tex, UV.array[v * 2], UV.array[v * 2 + 1]), v * 3);
  return { name: meshName, region, pos: P.array, nor: N.array, col, skinIdx, skinW, tris, target: opts.target };
}

const parts = [
  meshPart(peasant, 'Male_Peasant_Body', REGION.TUNIC, texPeasant, { target: 1300 }),
  meshPart(peasant, 'Male_Peasant_Arms', REGION.SLEEVE, texPeasant, { target: 420 }),
  meshPart(peasant, 'Male_Peasant_Legs', REGION.LEGS, texPeasant, { target: 420 }),
  meshPart(peasant, 'Male_Peasant_Feet', REGION.FEET, texPeasant, { target: 640 }),
  meshPart(hero, hero.json.meshes[hero.json.nodes.find(n => n.name === 'SuperHero_Male').mesh].name, REGION.SKIN, texHero, {
    target: 1300,
    filter: (a, b, c) => KEEP_SKIN.has(a) && KEEP_SKIN.has(b) && KEEP_SKIN.has(c)
  }),
  meshPart(hero, hero.json.meshes[hero.json.nodes.find(n => n.name === 'Eyes').mesh].name, REGION.EYES, texEye, { target: 120, color: [0.16, 0.1, 0.06] })
];

// ---------------------------------------------------------------- weld + decimate
function weld(part) {
  const map = new Map(), rep = [], remap = new Int32Array(part.pos.length / 3);
  for (let v = 0; v < remap.length; v++) {
    const key = `${Math.round(part.pos[v * 3] * 1e4)},${Math.round(part.pos[v * 3 + 1] * 1e4)},${Math.round(part.pos[v * 3 + 2] * 1e4)}`;
    let r = map.get(key);
    if (r === undefined) { r = rep.length; map.set(key, r); rep.push(v); }
    remap[v] = r;
  }
  const used = new Set(part.tris.map(t => remap[t]));
  const keep = [...used].sort((a, b) => a - b), newIdx = new Map(keep.map((r, i) => [r, i]));
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(keep.length * 3), id = new Float32Array(keep.length * 3);
  keep.forEach((r, i) => { const v = rep[r]; pos.set(part.pos.subarray(v * 3, v * 3 + 3), i * 3); id[i * 3] = v; });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(id, 3)); // carries the source vertex id through the simplifier
  const idx = [];
  for (let t = 0; t < part.tris.length; t += 3) {
    const a = newIdx.get(remap[part.tris[t]]), b = newIdx.get(remap[part.tris[t + 1]]), c = newIdx.get(remap[part.tris[t + 2]]);
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  g.setIndex(idx);
  return g;
}

function decimate(part) {
  const g = weld(part);
  const tris = g.index.count / 3;
  let out = g;
  if (part.target && tris > part.target) {
    const verts = g.attributes.position.count;
    const remove = Math.floor(verts * (1 - part.target / tris));
    out = new SimplifyModifier().modify(g, remove);
  }
  // flat index list of source vertices + triangles
  const ids = out.attributes.color, pos = out.attributes.position;
  const verts = [];
  for (let i = 0; i < pos.count; i++) verts.push(Math.round(ids.getX(i)));
  const idx = out.index ? Array.from(out.index.array) : verts.map((_, i) => i);
  console.log(`  ${part.name}: ${part.tris.length / 3} -> ${idx.length / 3} tris`);
  return { verts, idx };
}

console.log('decimating…');
const V = { pos: [], col: [], reg: [], si: [], sw: [] };
const index = [];
for (const part of parts) {
  const { verts, idx } = decimate(part);
  const base = V.pos.length / 3;
  for (const v of verts) {
    V.pos.push(part.pos[v * 3], part.pos[v * 3 + 1], part.pos[v * 3 + 2]);
    V.col.push(part.col[v * 3], part.col[v * 3 + 1], part.col[v * 3 + 2]);
    V.reg.push(part.region);
    // keep the 4 influences, renormalised
    const w = [0, 1, 2, 3].map(k => part.skinW[v * 4 + k]); const s = w.reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < 4; k++) { V.si.push(part.skinIdx[v * 4 + k]); V.sw.push(w[k] / s); }
  }
  for (const i of idx) index.push(base + i);
}
const nv = V.pos.length / 3;
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V.pos), 3));
geo.setIndex(index);
geo.computeVertexNormals();
const normals = geo.attributes.normal.array;

// ---------------------------------------------------------------- animation
console.log('baking clips…');
const clips = readClips(anim);
const baked = bakeClips(sk, clips, CLIP_SPEC, 30);
const bind = bindMatrices(sk);

// ---------------------------------------------------------------- write
const chunks = [];
let off = 0;
const layout = {};
function put(name, arr) {
  const pad = (4 - (off % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
  const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
  layout[name] = { offset: off, length: arr.length, type: arr.constructor.name };
  chunks.push(b); off += b.length;
}
put('position', new Float32Array(V.pos));
put('normal', new Float32Array(normals));
put('color', Uint8Array.from(V.col.map(c => Math.round(Math.min(1, Math.max(0, c)) * 255))));
put('region', Uint8Array.from(V.reg));
put('skinIndex', Uint8Array.from(V.si));
put('skinWeight', Uint8Array.from(V.sw.map(w => Math.round(w * 255))));
put('index', nv < 65536 ? Uint16Array.from(index) : Uint32Array.from(index));
put('bind', Float32Array.from(bind.flatMap(m => m.elements)));
put('frames', baked.data);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'soldier.bin'), Buffer.concat(chunks));
const meta = {
  version: 1,
  source: 'Quaternius CC0: Universal Base Characters, Modular Character Outfits - Fantasy, Universal Animation Library (Standard)',
  vertices: nv, triangles: index.length / 3,
  bones: sk.names, fps: 30, frameRows: baked.rows, clips: baked.meta, layout
};
fs.writeFileSync(path.join(OUT, 'soldier.json'), JSON.stringify(meta, null, 1));
console.log(`wrote ${nv} verts, ${index.length / 3} tris, ${baked.rows} frames x ${baked.bones} bones, ${(off / 1024).toFixed(0)} KB`);
