// Rigged near-camera soldier: the CC0 Quaternius body baked by
// scripts/bake-models.mjs, tinted per empire, with the procedural helmets,
// weapons and shields pinned to its head and hand bones. Animation is GPU
// skinning from a frame table texture, so a whole regiment stays one
// InstancedMesh; each instance picks two frame rows and a blend in iAnim.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Builder, palette, shade, helmet, weapon, shield, bowKit, crossbowKit } from './models.js';
import { sharedUniforms } from './unitMaterial.js';
import { REGION } from './soldierClips.js';

const TYPED = { Float32Array, Uint8Array, Uint16Array, Uint32Array };

/** Decode soldier.json + soldier.bin bytes into typed arrays (pure; used by tests). */
export function parseSoldier(meta, bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const a = {};
  for (const [k, l] of Object.entries(meta.layout)) a[k] = new TYPED[l.type](buf, l.offset, l.length);
  const bind = meta.bones.map((_, i) => new THREE.Matrix4().fromArray(a.bind, i * 16));
  return { meta, ...a, bind, boneIndex: new Map(meta.bones.map((n, i) => [n, i])) };
}

/** Frame rows + blend for clip at normalised time t. */
export function frameRows(meta, clip, t) {
  const c = meta.clips[clip];
  const span = c.loop ? c.frames : c.frames - 1;
  const f = Math.min(Math.max(t, 0), 1) * span;
  let i0 = Math.floor(f), k = f - i0;
  if (!c.loop && i0 >= c.frames - 1) { i0 = c.frames - 1; k = 0; }
  const i1 = c.loop ? (i0 + 1) % c.frames : Math.min(i0 + 1, c.frames - 1);
  return [c.start + (i0 % c.frames), c.start + i1, k];
}

export function makeBoneTexture(asset) {
  const w = asset.meta.bones.length * 3, h = asset.meta.frameRows;
  const tex = new THREE.DataTexture(asset.frames, w, h, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------ geometry
const _v = new THREE.Vector3();
function bonePos(asset, name) { return new THREE.Vector3().setFromMatrixPosition(asset.bind[asset.boneIndex.get(name)]); }

// matrix taking the procedural model's hand frame (forearm along elbow->hand,
// thumb up) onto the rig's bind-pose hand frame
function handMatrix(asset, side, procHand, procElbow) {
  const hand = bonePos(asset, `hand_${side}`), lower = bonePos(asset, `lowerarm_${side}`);
  const thumb = bonePos(asset, `thumb_01_${side}`), mid = bonePos(asset, `middle_01_${side}`);
  const F2 = hand.clone().sub(lower).normalize();
  const U2 = thumb.clone().sub(hand); U2.sub(_v.copy(F2).multiplyScalar(U2.dot(F2))).normalize();
  const S2 = new THREE.Vector3().crossVectors(U2, F2);
  const grip = hand.clone().lerp(mid, 0.55);
  const H = new THREE.Vector3(...procHand), E = new THREE.Vector3(...procElbow);
  const F1 = H.clone().sub(E).normalize();
  const U1 = new THREE.Vector3(0, 1, 0); U1.sub(_v.copy(F1).multiplyScalar(U1.dot(F1))).normalize();
  const S1 = new THREE.Vector3().crossVectors(U1, F1);
  const A = new THREE.Matrix4().makeBasis(S1, U1, F1).setPosition(H);
  const B = new THREE.Matrix4().makeBasis(S2, U2, F2).setPosition(grip);
  return B.multiply(A.invert());
}

// matrix for a shield strapped to the left forearm: its face points out of
// the back of the hand and its top runs along the forearm toward the elbow,
// so it hangs at the side on the march and comes up with the arm in a fight
function shieldMatrix(asset, procCentre) {
  const hand = bonePos(asset, 'hand_l'), lower = bonePos(asset, 'lowerarm_l');
  const thumb = bonePos(asset, 'thumb_01_l'), mid = bonePos(asset, 'middle_01_l');
  const F = hand.clone().sub(lower).normalize();
  const U = thumb.clone().sub(hand); U.sub(_v.copy(F).multiplyScalar(U.dot(F))).normalize();
  const back = new THREE.Vector3().crossVectors(U, F);           // back of the left hand
  const up = F.clone().negate();
  const side = new THREE.Vector3().crossVectors(up, back);
  const grip = hand.clone().lerp(mid, 0.4).addScaledVector(back, 0.07).addScaledVector(F, -0.06);
  const B = new THREE.Matrix4().makeBasis(side, up, back).setPosition(grip);
  return B.multiply(new THREE.Matrix4().makeTranslation(-procCentre[0], -procCentre[1], -procCentre[2]));
}

let _head = null;
function headMatrix(asset) {
  if (_head && _head.asset === asset) return _head.m;
  const hb = asset.boneIndex.get('Head');
  let minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9, maxZ = -1e9, minZ = 1e9;
  const p = asset.position;
  for (let i = 0; i < asset.meta.vertices; i++) {
    if (asset.region[i] !== REGION.SKIN || asset.skinIndex[i * 4] !== hb || asset.skinWeight[i * 4] < 200) continue;
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    minY = Math.min(minY, y); maxY = Math.max(maxY, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  // procedural head: sphere r 0.105 at (0, 1.6, 0.005), cranium to top ~1.705
  const sc = ((maxX - minX) / 2) / 0.118;
  const top = maxY;
  const m = new THREE.Matrix4().makeTranslation((minX + maxX) / 2, top - 0.105 * sc - 0.004, (minZ + maxZ) / 2 - 0.012)
    .multiply(new THREE.Matrix4().makeScale(sc, sc, sc))
    .multiply(new THREE.Matrix4().makeTranslation(0, -1.6, -0.005));
  _head = { asset, m };
  return m;
}

function finishProp(b, matrix, bone) {
  if (!b.geos.length) return null;
  const g = mergeGeometries(b.geos, false);
  for (const x of b.geos) x.dispose();
  g.deleteAttribute('aPart');
  g.applyMatrix4(matrix);
  const n = g.attributes.position.count;
  const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 255; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  return g.index ? g.toNonIndexed() : g;
}

const HEAVY = new Set(['plate', 'mail', 'lorica', 'lamellar']);

/** Merged rigged geometry for one (civ, unit type). Props are skinned rigidly to bones. */
export function buildRiggedModel(asset, civ, type, def) {
  const P = palette(civ), st = civ.style;
  const ranged = def.attack === 'bow' || def.attack === 'crossbow';
  const n = asset.meta.vertices;
  const tex = asset.color, reg = asset.region;
  // mean luminance per region, so texture detail modulates the empire colour around 1
  const sum = {}, cnt = {};
  const lum = (i) => (0.3 * tex[i * 3] + 0.59 * tex[i * 3 + 1] + 0.11 * tex[i * 3 + 2]) / 255;
  for (let i = 0; i < n; i++) { sum[reg[i]] = (sum[reg[i]] || 0) + lum(i); cnt[reg[i]] = (cnt[reg[i]] || 0) + 1; }
  const mean = (r) => (sum[r] || 1) / (cnt[r] || 1);
  const prim = new THREE.Color(P.primary), sec = shade(P.secondary, 0.7).lerp(new THREE.Color(P.leather), 0.45), metal = new THREE.Color(P.metal);
  const armoured = HEAVY.has(st.body) && !ranged;
  const col = new Float32Array(n * 3), mat = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const L = lum(i), r = reg[i];
    let m = 0, rough = 0.85, flag = 0;
    c.setRGB(tex[i * 3] / 255, tex[i * 3 + 1] / 255, tex[i * 3 + 2] / 255);
    if (r === REGION.TUNIC || r === REGION.SLEEVE) {
      if (L > 0.42) {
        const d = Math.min(1.35, L / Math.max(0.45, mean(r) * 1.25));
        if (armoured && r === REGION.TUNIC) { c.copy(metal).multiplyScalar(0.55 + 0.5 * d); m = 0.85; rough = 0.38; }
        else { c.setRGB(1, 1, 1).multiplyScalar(d); flag = 1; rough = 0.92; }
      } else rough = 0.7; // belts, straps: keep the leather texture
    } else if (r === REGION.LEGS) {
      c.copy(sec).multiplyScalar(Math.min(1.4, L / mean(r))); rough = 0.9;
    } else if (r === REGION.FEET) rough = 0.75;
    else if (r === REGION.SKIN) { c.setRGB(1, 1, 1).multiplyScalar(Math.min(1.25, L / mean(r))); flag = 2; rough = 0.6; }
    else if (r === REGION.EYES) rough = 0.25;
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    mat[i * 3] = m; mat[i * 3 + 1] = rough; mat[i * 3 + 2] = flag;
  }
  // cloth tunics carry the empire's primary colour via the per-soldier tint
  for (let i = 0; i < n; i++) if (mat[i * 3 + 2] === 1) { col[i * 3] *= prim.r; col[i * 3 + 1] *= prim.g; col[i * 3 + 2] *= prim.b; }

  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.BufferAttribute(asset.position, 3));
  body.setAttribute('normal', new THREE.BufferAttribute(asset.normal, 3));
  body.setAttribute('color', new THREE.BufferAttribute(col, 3));
  body.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
  body.setAttribute('skinIndex', new THREE.BufferAttribute(asset.skinIndex, 4));
  body.setAttribute('skinWeight', new THREE.BufferAttribute(asset.skinWeight, 4, true));
  body.setIndex(new THREE.BufferAttribute(asset.index, 1));
  const parts = [body.toNonIndexed()];

  const bone = (name) => asset.boneIndex.get(name);
  const v = (x, y, z) => [x, y, z];
  // helmet on the head bone
  { const b = new Builder(false); helmet(b, st.helmet, P, v, ranged); parts.push(finishProp(b, headMatrix(asset), bone('Head'))); }
  if (def.attack === 'bow') {
    const hand = [-0.1, 1.47, 0.2], lh = [0.13, 1.46, 0.58];
    const b = new Builder(false); bowKit(b, P, hand, lh);
    parts.push(finishProp(b, handMatrix(asset, 'l', lh, [0.235, 1.4, 0]), bone('hand_l')));
    const q = new Builder(false);
    q.cyl(0.05, 0.045, 0.55, { c: P.leather, r: 0.7, pos: [0.1, 1.25, -0.17], rot: [0.25, 0, -0.35] });
    q.cyl(0.055, 0.055, 0.08, { c: P.secondary, f: 1, pos: [0.21, 1.54, -0.1], rot: [0.25, 0, -0.35] });
    parts.push(finishProp(q, new THREE.Matrix4(), bone('spine_03')));
  } else if (def.attack === 'crossbow') {
    const b = new Builder(false); crossbowKit(b, P, 0);
    // stock along the forearm, grip under the hand
    parts.push(finishProp(b, handMatrix(asset, 'r', [0, 1.29, 0.36], [0, 1.29, 0.06]), bone('hand_r')));
  } else {
    const handR = [-0.25, 1.08, 0.28];
    const b = new Builder(false); weapon(b, def.weapon, P, handR, {});
    parts.push(finishProp(b, handMatrix(asset, 'r', handR, [-0.275, 1.15, 0.02]), bone('hand_r')));
    if (def.shield > 0) {
      const s = new Builder(false); shield(s, st.shield, P, v, def, {});
      parts.push(finishProp(s, shieldMatrix(asset, [0.29, 1.1, 0.36]), bone('hand_l')));
    }
  }
  const g = mergeGeometries(parts.filter(Boolean), false);
  for (const p of parts) p?.dispose();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3);
  return g;
}

// ------------------------------------------------------------------ material
const HEADER = /* glsl */`
attribute vec3 aMat;
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute vec4 iAnim;   // frame row A, frame row B, blend, unused
attribute vec3 iCloth;
attribute vec4 iVar;
uniform highp sampler2D uBones;
varying vec2 vMat;
mat4 boneAt(float row, float b) {
  int x = int(b + 0.5) * 3, y = int(row + 0.5);
  vec4 r0 = texelFetch(uBones, ivec2(x, y), 0);
  vec4 r1 = texelFetch(uBones, ivec2(x + 1, y), 0);
  vec4 r2 = texelFetch(uBones, ivec2(x + 2, y), 0);
  return mat4(r0.x, r1.x, r2.x, 0., r0.y, r1.y, r2.y, 0., r0.z, r1.z, r2.z, 0., r0.w, r1.w, r2.w, 1.);
}
mat4 boneBlend(float b) { return iAnim.z < 0.001 ? boneAt(iAnim.x, b) : boneAt(iAnim.x, b) * (1. - iAnim.z) + boneAt(iAnim.y, b) * iAnim.z; }
mat4 skinMat() {
  mat4 m = boneBlend(skinIndex.x) * skinWeight.x;
  if (skinWeight.y > 0.) m += boneBlend(skinIndex.y) * skinWeight.y;
  if (skinWeight.z > 0.) m += boneBlend(skinIndex.z) * skinWeight.z;
  if (skinWeight.w > 0.) m += boneBlend(skinIndex.w) * skinWeight.w;
  return m;
}
`;

export function makeRigMaterial(boneTex) {
  const uniforms = { uBones: { value: boneTex }, uTime: sharedUniforms.uTime };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEADER)
      .replace('#include <beginnormal_vertex>', 'mat4 sk = skinMat();\nvec3 objectNormal = normalize((sk * vec4(normal, 0.)).xyz);')
      .replace('#include <begin_vertex>', 'vec3 transformed = (sk * vec4(position, 1.)).xyz;')
      .replace('#include <color_vertex>', `#include <color_vertex>
vMat = aMat.xy;
if (aMat.z > 0.5 && aMat.z < 1.5) vColor.rgb *= iCloth;
else if (aMat.z > 1.5 && aMat.z < 2.5) vColor.rgb *= iVar.rgb;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMat;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;');
  };
  mat.customProgramCacheKey = () => 'warhost-rig';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEADER)
      .replace('#include <begin_vertex>', 'vec3 transformed = (skinMat() * vec4(position, 1.)).xyz;');
  };
  depth.customProgramCacheKey = () => 'warhost-rig-depth';
  return { mat, depth };
}
