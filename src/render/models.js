// Procedural soldier, horse and cannon models. Every model is one merged
// BufferGeometry whose vertices carry:
//   color  - base colour (cloth/skin/coat parts are tinted per instance)
//   aPart  - which rig part the vertex belongs to (animated in the shader)
//            0 static, 1/2 left/right leg, 3 weapon arm, 4 shield arm,
//            5..8 horse legs FL, FR, BL, BR
//   aMat   - (metalness, roughness, tintFlag) tintFlag 1 cloth, 2 skin, 3 horse coat,
//            4 hair, 5 moustache, 6 beard, 7 face paint. 5-7 are shown or hidden
//            per soldier in the shader, so one model gives many faces.
// The look is built from each civilization's style table so eight empires get
// eight distinct silhouettes from one code path.

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _s = new THREE.Vector3(), _p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export const PART = { STATIC: 0, LEG_L: 1, LEG_R: 2, ARM_W: 3, ARM_S: 4, HFL: 5, HFR: 6, HBL: 7, HBR: 8 };

export function shade(hex, k) {
  const c = new THREE.Color(hex);
  return c.multiplyScalar(k);
}

export class Builder {
  constructor(lo) { this.lo = lo; this.geos = []; this.partOverride = null; }
  seg(hi, lo) { return this.lo ? lo : hi; }

  add(geo, o = {}) {
    if (o.pos || o.rot || o.scl) {
      _e.set(...(o.rot || [0, 0, 0]));
      _q.setFromEuler(_e);
      _m.compose(_p.set(...(o.pos || [0, 0, 0])), _q, _s.set(...(o.scl || [1, 1, 1])));
      geo.applyMatrix4(_m);
    }
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    if (!geo.index) geo = mergeVertices(geo);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3), part = new Float32Array(n), mat = new Float32Array(n * 3);
    const c = o.c instanceof THREE.Color ? o.c : new THREE.Color(o.c ?? '#ffffff');
    const p = this.partOverride ?? o.p ?? 0;
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      part[i] = p;
      mat[i * 3] = o.m ?? 0; mat[i * 3 + 1] = o.r ?? 0.85; mat[i * 3 + 2] = o.f ?? 0;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 3));
    this.geos.push(geo);
    return geo;
  }

  // cylinder between two points
  limb(a, b, r1, r2, o, seg) {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
    const dir = Bv.clone().sub(A); const len = dir.length(); dir.normalize();
    const g = new THREE.CylinderGeometry(r2, r1, len, seg ?? this.seg(8, 5), 1);
    _q.setFromUnitVectors(UP, dir);
    _m.compose(A.add(Bv).multiplyScalar(0.5), _q, _s.set(1, 1, 1));
    g.applyMatrix4(_m);
    return this.add(g, o);
  }
  box(w, h, d, o) { return this.add(new THREE.BoxGeometry(w, h, d), o); }
  sphere(r, o, ws, hs, ...rest) { return this.add(new THREE.SphereGeometry(r, ws ?? this.seg(12, 6), hs ?? this.seg(9, 4), ...rest), o); }
  cyl(rt, rb, h, o, seg, open) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg ?? this.seg(12, 6), 1, !!open), o); }

  finish(aoTop = 1.6, aoMin = 0.62) {
    const g = mergeGeometries(this.geos, false);
    // baked height ambient occlusion: feet and undersides a little darker
    const pos = g.attributes.position, col = g.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      const k = aoMin + (1 - aoMin) * Math.min(1, Math.max(0, pos.getY(i) / aoTop));
      col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
    }
    g.computeBoundingSphere();
    g.boundingSphere.radius += 2;
    for (const x of this.geos) x.dispose();
    return g;
  }
}

// ------------------------------------------------------------------ palette
export function palette(civ) {
  const c = civ.colors;
  return {
    primary: c.primary, secondary: c.secondary, metal: c.metal, leather: c.leather,
    dark: '#2a2520', wood: '#6e4f30', woodDark: '#4a3420', iron: '#6f7276', bronze: '#a07a3e',
    gold: '#c9a23a', white: '#e8e2d2', hair: '#2b2018'
  };
}

// ------------------------------------------------------------------ human
// pose: 'melee' | 'bow' | 'crossbow' | 'crew'
function human(b, civ, def, opt) {
  const P = palette(civ);
  const st = civ.style;
  const yo = opt.yo || 0;
  const v = (x, y, z) => [x, y + yo, z];
  const lo = b.lo;
  const metal = { c: P.metal, m: 0.9, r: 0.32 };
  const dullMetal = { c: shade(P.metal, 0.8), m: 0.85, r: 0.55 };
  const cloth = { c: '#ffffff', f: 1, r: 0.9 };
  const clothCol = (hex) => ({ c: hex, f: 1, r: 0.92 });
  const skin = { c: '#ffffff', f: 2, r: 0.62 };
  const leather = { c: P.leather, r: 0.7 };
  const ranged = opt.pose === 'bow' || opt.pose === 'crossbow';

  // which material covers legs / torso
  const bodyMat = {
    lorica: { torso: metal, legs: skin, hem: clothCol(P.primary), boots: leather },
    tunic: { torso: clothCol(P.primary), legs: clothCol(shade(P.secondary, 0.55)), hem: clothCol(P.primary), boots: leather },
    lamellar: { torso: { c: shade(P.metal, 0.75), m: 0.7, r: 0.5 }, legs: clothCol(shade(P.primary, 0.6)), hem: clothCol(P.primary), boots: { c: P.dark, r: 0.6 } },
    robe: { torso: clothCol(P.secondary), legs: clothCol(P.secondary), hem: clothCol(P.secondary), boots: leather },
    plate: { torso: { c: P.metal, m: 0.95, r: 0.22 }, legs: { c: P.metal, m: 0.95, r: 0.25 }, hem: clothCol(P.primary), boots: { c: P.metal, m: 0.9, r: 0.3 } },
    mail: { torso: dullMetal, legs: dullMetal, hem: clothCol(P.primary), boots: leather },
    unku: { torso: clothCol(P.primary), legs: skin, hem: clothCol(P.primary), boots: leather },
    poncho: { torso: clothCol(P.primary), legs: clothCol(shade(P.leather, 1.1)), hem: clothCol(P.primary), boots: leather }
  }[st.body];
  // archers wear lighter kit than the heavy line troops
  if (ranged && (st.body === 'plate' || st.body === 'lorica' || st.body === 'mail')) {
    bodyMat.torso = clothCol(st.body === 'mail' ? P.primary : shade(P.primary, 0.9));
    if (st.body === 'plate') bodyMat.legs = clothCol(shade(P.secondary, 0.5));
  }

  // legs
  if (!opt.mounted) {
    for (const [sx, part] of [[0.1, 1], [-0.1, 2]]) {
      b.limb(v(sx, 0.92, 0), v(sx * 1.05, 0.5, 0.02), 0.078, 0.062, { ...bodyMat.legs, p: part });
      b.limb(v(sx * 1.05, 0.5, 0.02), v(sx, 0.1, -0.01), 0.06, 0.048, { ...bodyMat.legs, p: part });
      b.box(0.1, 0.1, 0.22, { ...bodyMat.boots, p: part, pos: v(sx, 0.05, 0.04) });
    }
  } else {
    for (const sx of [0.11, -0.11]) {
      const k = Math.sign(sx);
      b.limb(v(sx, 0.92, 0.04), v(k * 0.34, 0.72, 0.28), 0.08, 0.065, bodyMat.legs);
      b.limb(v(k * 0.34, 0.72, 0.28), v(k * 0.37, 0.3, 0.14), 0.062, 0.05, bodyMat.legs);
      b.box(0.1, 0.11, 0.24, { ...bodyMat.boots, pos: v(k * 0.37, 0.25, 0.18) });
    }
  }

  // torso
  b.add(new THREE.CylinderGeometry(0.205, 0.165, 0.54, b.seg(12, 6)), { ...bodyMat.torso, pos: v(0, 1.18, 0), scl: [1, 1, 0.7] });
  b.sphere(0.2, { ...bodyMat.torso, pos: v(0, 1.4, 0), scl: [1.05, 0.35, 0.72] });
  // belt + hem
  b.cyl(0.172, 0.172, 0.06, { ...leather, pos: v(0, 0.95, 0), scl: [1, 1, 0.72] });
  if (st.body === 'robe') {
    b.cyl(0.18, 0.3, 0.72, { ...bodyMat.hem, pos: v(0, opt.mounted ? 0.72 : 0.58, 0), scl: [1, 1, 0.8] });
    b.box(0.1, 0.5, 0.03, { ...clothCol(P.primary), pos: v(0, 1.18, 0.12) }); // sash
  } else if (st.body === 'mail' || st.body === 'plate') {
    // surcoat / tabard
    b.cyl(0.215, 0.27, 0.5, { ...bodyMat.hem, pos: v(0, 0.78, 0), scl: [1, 1, 0.78] });
    b.cyl(0.212, 0.21, 0.4, { ...clothCol(st.body === 'mail' ? P.primary : P.primary), pos: v(0, 1.16, 0), scl: [1, 1, 0.74] });
    if (st.body === 'mail') {
      b.box(0.07, 0.34, 0.02, { ...clothCol(P.secondary), pos: v(0, 1.17, 0.152) });
      b.box(0.24, 0.07, 0.02, { ...clothCol(P.secondary), pos: v(0, 1.22, 0.152) });
    } else {
      b.box(0.33, 0.05, 0.02, { ...clothCol(P.secondary), pos: v(0, 0.98, 0.17) });
      if (!lo) b.box(0.05, 0.05, 0.02, { ...clothCol(P.secondary), pos: v(0, 1.2, 0.155), rot: [0, 0, Math.PI / 4] });
    }
  } else if (st.body === 'poncho') {
    b.cyl(0.14, 0.38, 0.42, { ...clothCol(P.primary), pos: v(0, 1.2, 0), scl: [1, 1, 0.75] });
    if (!lo) {
      b.cyl(0.33, 0.37, 0.05, { ...clothCol(P.secondary), pos: v(0, 1.04, 0), scl: [1, 1, 0.75] });
      b.cyl(0.24, 0.27, 0.04, { ...clothCol(P.secondary), pos: v(0, 1.16, 0), scl: [1, 1, 0.75] });
    }
    b.cyl(0.18, 0.22, 0.25, { ...clothCol(shade(P.primary, 0.8)), pos: v(0, 0.86, 0), scl: [1, 1, 0.75] });
  } else {
    b.cyl(0.175, 0.25, 0.3, { ...bodyMat.hem, pos: v(0, 0.8, 0), scl: [1, 1, 0.78] });
  }
  if (st.body === 'lorica' && !ranged && !lo) {
    for (let k = 0; k < 3; k++) b.cyl(0.21 - k * 0.006, 0.2 - k * 0.006, 0.035, { c: shade(P.metal, 0.7), m: 0.9, r: 0.35, pos: v(0, 1.0 + k * 0.1, 0), scl: [1, 1, 0.71] });
    b.sphere(0.1, { ...metal, pos: v(0.23, 1.39, 0), scl: [1, 0.6, 1] });
    b.sphere(0.1, { ...metal, pos: v(-0.23, 1.39, 0), scl: [1, 0.6, 1] });
  }
  if (st.body === 'unku' && !lo) {
    for (let k = 0; k < 4; k++) b.box(0.06, 0.06, 0.02, { ...clothCol(k % 2 ? P.secondary : '#1d1a18'), pos: v(-0.09 + k * 0.06, 1.08, 0.125) });
  }
  if (st.body === 'lamellar' && !lo) {
    b.cyl(0.21, 0.22, 0.05, { ...clothCol(P.secondary), pos: v(0, 1.36, 0), scl: [1, 1, 0.74] });
  }
  if (st.body === 'tunic' && !lo) {
    // cloak on the back
    b.box(0.42, 0.62, 0.03, { ...clothCol(shade(P.secondary, 0.7)), pos: v(0, 1.08, -0.15), rot: [0.12, 0, 0] });
    // torc
    b.add(new THREE.TorusGeometry(0.07, 0.012, 4, 10), { c: P.gold, m: 1, r: 0.3, pos: v(0, 1.47, 0.02), rot: [Math.PI / 2, 0, 0] });
  }

  // neck + head
  b.cyl(0.05, 0.055, 0.12, { ...skin, pos: v(0, 1.48, 0) });
  face(b, civ, v, skin);

  helmet(b, st.helmet, P, v, ranged);

  // arms
  const shR = v(-0.235, 1.4, 0), shL = v(0.235, 1.4, 0);
  const armMat = (st.body === 'plate' || st.body === 'mail') && !ranged ? bodyMat.torso : (st.body === 'robe' ? clothCol(P.secondary) : (st.body === 'lamellar' ? clothCol(P.primary) : skin));
  if (opt.pose === 'bow') {
    const elbow = v(-0.27, 1.3, 0.12), hand = v(-0.1, 1.47, 0.2);
    b.limb(shR, elbow, 0.055, 0.048, { ...armMat, p: 3 });
    b.limb(elbow, hand, 0.046, 0.04, { ...skin, p: 3 });
    b.sphere(0.042, { ...skin, p: 3, pos: hand });
    const lh = v(0.13, 1.46, 0.58);
    b.limb(shL, lh, 0.052, 0.042, { ...armMat, p: 4 });
    b.sphere(0.042, { ...skin, p: 4, pos: lh });
    bowKit(b, P, hand, lh);
    // quiver
    b.cyl(0.05, 0.045, 0.55, { ...leather, pos: v(0.1, 1.25, -0.17), rot: [0.25, 0, -0.35] });
    if (!lo) b.cyl(0.055, 0.055, 0.08, { c: P.secondary, f: 1, pos: v(0.21, 1.54, -0.1), rot: [0.25, 0, -0.35] });
  } else if (opt.pose === 'crossbow') {
    const elbowR = v(-0.26, 1.16, 0.1), handR = v(-0.07, 1.3, 0.38);
    b.limb(shR, elbowR, 0.055, 0.048, { ...armMat, p: 3 });
    b.limb(elbowR, handR, 0.046, 0.04, { ...skin, p: 3 });
    const elbowL = v(0.25, 1.18, 0.14), handL = v(0.06, 1.31, 0.62);
    b.limb(shL, elbowL, 0.055, 0.048, { ...armMat, p: 3 });
    b.limb(elbowL, handL, 0.046, 0.04, { ...skin, p: 3 });
    crossbowKit(b, P, yo);
    b.cyl(0.07, 0.06, 0.32, { ...leather, pos: v(0.18, 1.0, -0.1), rot: [0.1, 0, 0] }); // bolt case
  } else {
    // melee: weapon arm and shield arm
    const elbowR = v(-0.275, 1.15, 0.02), handR = v(-0.25, 1.08, 0.28);
    b.limb(shR, elbowR, 0.058, 0.05, { ...armMat, p: 3 });
    b.limb(elbowR, handR, 0.049, 0.042, { ...(st.body === 'plate' ? bodyMat.torso : skin), p: 3 });
    b.sphere(0.045, { ...skin, p: 3, pos: handR });
    const elbowL = v(0.285, 1.15, 0.06), handL = v(0.24, 1.13, 0.3);
    b.limb(shL, elbowL, 0.058, 0.05, { ...armMat, p: 4 });
    b.limb(elbowL, handL, 0.049, 0.042, { ...(st.body === 'plate' ? bodyMat.torso : skin), p: 4 });
    weapon(b, def.weapon, P, handR, opt);
    if (def.shield > 0 && opt.pose !== 'crew') shield(b, st.shield, P, v, def, opt);
    else if (opt.pose !== 'crew') b.sphere(0.045, { ...skin, p: 4, pos: handL });
  }

  // regimental shading: crew and civs with secondary sashes
  return { shR, shL, hipY: 0.92 + yo };
}


// bow held in the left hand (lh), arrow nocked at the right hand; parts on rig part 4/3
export function bowKit(b, P, hand, lh) {
  const bow = new THREE.TorusGeometry(0.58, b.lo ? 0.018 : 0.014, 4, b.seg(16, 8), 1.9);
  bow.rotateZ(-0.95); bow.rotateY(-Math.PI / 2); bow.translate(lh[0], lh[1], lh[2] - 0.58);
  b.add(bow, { c: P.woodDark, r: 0.55, p: 4 });
  if (!b.lo) {
    const ty = 0.58 * Math.sin(0.95), tz = lh[2] - 0.58 + 0.58 * Math.cos(0.95);
    b.limb([lh[0], lh[1] + ty, tz], [lh[0], lh[1] - ty, tz], 0.004, 0.004, { c: '#ddd6c4', p: 4 }, 3);
    // nocked arrow
    b.limb([hand[0] + 0.02, hand[1], hand[2]], [lh[0], lh[1], lh[2] + 0.12], 0.006, 0.006, { c: P.wood, p: 3 }, 3);
  }
}

// crossbow held level in front of the chest, on rig part 3
export function crossbowKit(b, P, yo = 0) {
  const v = (x, y, z) => [x, y + yo, z];
  b.box(0.05, 0.07, 0.78, { c: P.wood, r: 0.6, p: 3, pos: v(0, 1.33, 0.55) });
  const prod = new THREE.TorusGeometry(0.36, 0.016, 4, b.seg(12, 6), 1.5);
  prod.rotateZ(-0.75); prod.rotateX(-Math.PI / 2); prod.rotateY(-Math.PI / 2);
  prod.translate(0, 1.35 + yo, 0.92 - 0.36);
  b.add(prod, { c: P.iron, m: 0.85, r: 0.4, p: 3 });
  if (!b.lo) {
    const ex = 0.36 * Math.sin(0.75), ez = 0.92 - 0.36 + 0.36 * Math.cos(0.75);
    b.limb([ex, 1.35 + yo, ez], [0, 1.35 + yo, 0.62], 0.004, 0.004, { c: '#ddd6c4', p: 3 }, 3);
    b.limb([-ex, 1.35 + yo, ez], [0, 1.35 + yo, 0.62], 0.004, 0.004, { c: '#ddd6c4', p: 3 }, 3);
    b.box(0.03, 0.03, 0.3, { c: P.wood, p: 3, pos: v(0, 1.38, 0.75) }); // loaded bolt
  }
}

// ------------------------------------------------------------------ face
// Head, features, hair, facial hair and face paint from the empire's `face`
// table (src/data/civs.js). Hair is tinted per soldier; moustache, beard and
// paint are switched per soldier by the shader.
const HEAD_R = 0.105, HEAD_Y = 1.6, HEAD_Z = 0.005;
function face(b, civ, v, skin) {
  const F = civ.face || {};
  const sh = F.shape || { eye: 1, nose: 1, cheek: 1 };
  const lo = b.lo;
  const sx = 0.92 * sh.cheek, sy = 1.08;
  b.sphere(HEAD_R, { ...skin, pos: v(0, HEAD_Y, HEAD_Z), scl: [sx, sy, 1] });
  // depth of the head surface at (x, y), so features sit on it
  const zAt = (x, y) => HEAD_Z + HEAD_R * Math.sqrt(Math.max(0, 1 - (x / (HEAD_R * sx)) ** 2 - ((y - HEAD_Y) / (HEAD_R * sy)) ** 2));
  const hair = { c: '#ffffff', f: 4, r: 0.95 };
  const mous = { c: '#ffffff', f: 5, r: 0.95 };
  const beard = { c: '#ffffff', f: 6, r: 0.98 };

  // jaw and chin
  b.sphere(0.05, { ...skin, pos: v(0, 1.522, zAt(0, 1.522) - 0.045), scl: [1.1 * sh.cheek, 0.8, 0.8] }, b.seg(8, 5), b.seg(6, 3));
  if (!lo) {
    // nose
    const nz = zAt(0, 1.574);
    b.box(0.022 * sh.nose, 0.04, 0.03, { ...skin, pos: v(0, 1.574, nz + 0.004), rot: [-0.15, 0, 0] });
    b.box(0.03 * sh.nose, 0.013, 0.022, { ...skin, pos: v(0, 1.557, nz + 0.002) });
    for (const s of [-1, 1]) {
      // eyes, brows and ears
      const ex = s * 0.035, ey = 1.597;
      b.sphere(0.0115, { c: '#efe6dc', r: 0.35, pos: v(ex, ey, zAt(ex, ey) - 0.004), scl: [1.35, 0.75 * sh.eye, 0.6] }, 8, 5);
      b.sphere(0.0072, { c: '#1d1410', r: 0.2, pos: v(ex, ey, zAt(ex, ey) + 0.0015), scl: [1, sh.eye, 0.5] }, 6, 4);
      b.box(0.034, 0.008, 0.012, { ...hair, pos: v(s * 0.036, 1.613, zAt(s * 0.036, 1.613) + 0.001), rot: [0, s * 0.3, -s * 0.1] });
      b.sphere(0.024, { ...skin, pos: v(s * HEAD_R * sx, 1.59, -0.005), scl: [0.45, 1, 0.72] }, 6, 4);
    }
    // mouth
    b.box(0.034, 0.006, 0.01, { c: '#6b3a30', r: 0.7, pos: v(0, 1.534, zAt(0, 1.534) + 0.001) });
  }

  // hair: a cap tilted back so the forehead stays clear, plus the empire's style
  const style = F.hairStyle || 'cropped';
  if (style !== 'wrapped') {
    b.add(new THREE.SphereGeometry(HEAD_R + 0.005, b.seg(14, 6), b.seg(7, 3), 0, Math.PI * 2, 0, Math.PI * 0.5),
      { ...hair, pos: v(0, HEAD_Y + 0.004, HEAD_Z - 0.004), rot: [style === 'bowl' ? -0.3 : -0.48, 0, 0], scl: [sx + 0.02, sy, 1.04] });
  }
  if (style === 'long') {
    b.box(0.19, 0.28, 0.05, { ...hair, pos: v(0, 1.47, -0.075), rot: [0.1, 0, 0] });
    for (const s of [-1, 1]) b.box(0.03, 0.17, 0.08, { ...hair, pos: v(s * 0.092, 1.53, -0.02), rot: [0, 0, s * 0.06] });
  } else if (style === 'braids') {
    for (const s of [-1, 1]) {
      b.add(new THREE.TorusGeometry(0.03, 0.011, 4, b.seg(10, 6)), { ...hair, pos: v(s * 0.1, 1.545, -0.012), rot: [0, Math.PI / 2, 0] });
    }
    b.limb(v(0, 1.6, -0.1), v(0, 1.47, -0.12), 0.014, 0.01, hair, 5);
  } else if (style === 'bob') {
    for (const s of [-1, 1]) b.box(0.03, 0.11, 0.12, { ...hair, pos: v(s * 0.09, 1.57, -0.012) });
    b.box(0.18, 0.13, 0.04, { ...hair, pos: v(0, 1.55, -0.085) });
  } else if (style === 'cropped' || style === 'bowl') {
    if (!lo) for (const s of [-1, 1]) b.box(0.012, 0.04, 0.03, { ...hair, pos: v(s * 0.088, 1.6, 0.03) });
  }

  // facial hair (shown per soldier)
  b.add(new THREE.SphereGeometry(HEAD_R + 0.008, b.seg(14, 7), b.seg(6, 3), Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.58, Math.PI * 0.34),
    { ...beard, pos: v(0, HEAD_Y, HEAD_Z + 0.004), scl: [sx + 0.03, sy, 1.06] });
  b.sphere(0.036, { ...beard, pos: v(0, 1.5, zAt(0, 1.52) - 0.016), scl: [1.1, 1, 0.8] }, b.seg(8, 5), b.seg(5, 3));
  if (!lo) {
    const mz = zAt(0, 1.546) + 0.004;
    if (F.moustache === 'thin') {
      for (const s of [-1, 1]) b.limb(v(s * 0.006, 1.547, mz), v(s * 0.032, 1.528, mz - 0.01), 0.0045, 0.003, mous, 4);
    } else {
      b.box(0.05, 0.012, 0.014, { ...mous, pos: v(0, 1.547, mz) });
      if (F.moustache === 'droop') for (const s of [-1, 1]) b.limb(v(s * 0.024, 1.546, mz - 0.002), v(s * 0.032, 1.5, mz - 0.014), 0.008, 0.005, mous, 4);
    }
    // face paint (shown per soldier)
    if (F.paint) {
      const paint = { c: F.paint.color, f: 7, r: 0.8 };
      for (const s of [-1, 1]) {
        if (F.paint.pattern === 'woad') {
          for (const k of [0, 1]) {
            const x = s * (0.045 + k * 0.016), y = 1.572 + k * 0.004;
            b.box(0.008, 0.046, 0.01, { ...paint, pos: v(x, y, zAt(x, y) + 0.001), rot: [0, s * 0.5, s * 0.25] });
          }
          b.box(0.006, 0.03, 0.01, { ...paint, pos: v(s * 0.012, 1.66, zAt(s * 0.012, 1.66) + 0.001), rot: [0, 0, s * 0.3] });
        } else {
          const x = s * 0.048, y = 1.578;
          b.box(0.05, 0.016, 0.01, { ...paint, pos: v(x, y, zAt(x, y) + 0.001), rot: [0, s * 0.5, 0] });
        }
      }
    }
  }
}

export function helmet(b, kind, P, v, ranged) {
  const metal = { c: P.metal, m: 0.92, r: 0.28 };
  const bronze = { c: P.bronze, m: 0.92, r: 0.32 };
  const lo = b.lo;
  // open-faced dome: its rim sits just above the brows
  const hs = (o) => b.add(new THREE.SphereGeometry(0.122, b.seg(14, 6), b.seg(8, 4), 0, Math.PI * 2, 0, Math.PI * 0.5), o);
  switch (kind) {
    case 'galea':
      hs({ ...metal, pos: v(0, 1.622, -0.004) });
      b.box(0.24, 0.05, 0.1, { ...metal, pos: v(0, 1.57, -0.1), rot: [0.5, 0, 0] });
      if (!lo) {
        b.box(0.02, 0.12, 0.08, { ...metal, pos: v(0.11, 1.55, 0.04) });
        b.box(0.02, 0.12, 0.08, { ...metal, pos: v(-0.11, 1.55, 0.04) });
        b.box(0.22, 0.02, 0.03, { ...metal, pos: v(0, 1.668, 0.105) });
      }
      if (!ranged) b.box(0.035, 0.09, 0.27, { c: P.primary, f: 1, r: 1, pos: v(0, 1.76, -0.01) });
      break;
    case 'montefortino':
      hs({ ...bronze, pos: v(0, 1.624, -0.004) });
      b.sphere(0.025, { ...bronze, pos: v(0, 1.75, -0.004) });
      b.cyl(0.135, 0.135, 0.016, { ...bronze, pos: v(0, 1.628, -0.012) });
      if (!lo) { b.box(0.02, 0.11, 0.08, { ...bronze, pos: v(0.115, 1.55, 0.04) }); b.box(0.02, 0.11, 0.08, { ...bronze, pos: v(-0.115, 1.55, 0.04) }); }
      break;
    case 'mongol':
      b.cyl(0.015, 0.125, 0.16, { ...metal, pos: v(0, 1.72, 0) });
      b.cyl(0.004, 0.012, 0.1, { ...metal, pos: v(0, 1.84, 0) });
      b.add(new THREE.TorusGeometry(0.12, 0.03, 5, b.seg(14, 7)), { c: '#4a3726', r: 1, pos: v(0, 1.645, 0), rot: [Math.PI / 2, 0, 0] });
      b.box(0.22, 0.14, 0.03, { c: P.primary, f: 1, pos: v(0, 1.53, -0.1) });
      if (!lo) b.cyl(0.012, 0.012, 0.12, { c: P.secondary, f: 1, pos: v(0, 1.88, 0) });
      break;
    case 'wrap':
      b.sphere(0.13, { c: P.secondary, f: 1, pos: v(0, 1.685, -0.01), scl: [1, 0.72, 1.0] });
      if (!lo) {
        b.add(new THREE.TorusGeometry(0.11, 0.028, 5, 12), { c: shade(P.secondary, 0.85), f: 1, pos: v(0, 1.65, -0.006), rot: [Math.PI / 2 + 0.15, 0, 0] });
        b.box(0.16, 0.12, 0.02, { c: P.secondary, f: 1, pos: v(0, 1.52, -0.09), rot: [-0.2, 0, 0] });
      }
      if (!ranged) b.cyl(0.02, 0.06, 0.08, { ...metal, pos: v(0, 1.77, 0) });
      break;
    case 'bascinet':
      b.add(new THREE.SphereGeometry(0.125, b.seg(14, 6), b.seg(8, 4), 0, Math.PI * 2, 0, Math.PI * 0.5), { ...metal, pos: v(0, 1.622, -0.012), scl: [1, 1.35, 1.05] });
      b.cyl(0.13, 0.18, 0.12, { c: shade(P.metal, 0.8), m: 0.85, r: 0.55, pos: v(0, 1.455, -0.012) });
      if (!ranged && !lo) {
        // pointed visor
        b.add(new THREE.ConeGeometry(0.07, 0.16, 6), { ...metal, pos: v(0, 1.6, 0.15), rot: [Math.PI / 2, 0, 0], scl: [1.3, 1, 1] });
      }
      break;
    case 'greathelm':
      if (ranged) {
        b.add(new THREE.SphereGeometry(0.125, b.seg(14, 6), 6, 0, Math.PI * 2, 0, Math.PI * 0.5), { ...metal, pos: v(0, 1.62, 0) });
        b.cyl(0.13, 0.17, 0.12, { c: shade(P.metal, 0.8), m: 0.8, r: 0.6, pos: v(0, 1.455, -0.01) });
      } else {
        b.cyl(0.128, 0.132, 0.3, { ...metal, pos: v(0, 1.6, 0) });
        b.cyl(0.11, 0.128, 0.03, { ...metal, pos: v(0, 1.765, 0) });
        b.box(0.2, 0.018, 0.02, { c: '#0c0c0c', pos: v(0, 1.63, 0.128) });
        if (!lo) {
          b.box(0.02, 0.2, 0.02, { c: P.secondary, f: 1, pos: v(0, 1.58, 0.131) });
          b.box(0.14, 0.02, 0.02, { c: P.secondary, f: 1, pos: v(0, 1.6, 0.131) });
        }
      }
      break;
    case 'inca':
      hs({ c: P.gold, m: 0.95, r: 0.32, pos: v(0, 1.628, -0.004), scl: [1, 0.85, 1] });
      if (!lo) for (let k = -2; k <= 2; k++) b.box(0.02, 0.18, 0.04, { c: k % 2 ? P.primary : P.secondary, f: 1, pos: v(k * 0.03, 1.78, -0.02), rot: [0, 0, k * 0.22] });
      else b.box(0.12, 0.14, 0.03, { c: P.secondary, f: 1, pos: v(0, 1.76, -0.02) });
      b.cyl(0.012, 0.012, 0.16, { c: P.gold, m: 1, r: 0.3, pos: v(0.11, 1.52, 0.02) }); // ear spool hint
      break;
    case 'band':
    default:
      b.add(new THREE.TorusGeometry(0.11, 0.016, 4, b.seg(14, 7)), { c: P.secondary, f: 1, pos: v(0, 1.645, 0), rot: [Math.PI / 2, 0, 0] });
      break;
  }
}

export function weapon(b, kind, P, h, opt) {
  const steel = { c: '#cfd3d6', m: 1, r: 0.18, p: 3 };
  const wood = { c: P.wood, r: 0.65, p: 3 };
  const at = (d, t) => [h[0] + d[0] * t, h[1] + d[1] * t, h[2] + d[2] * t];
  if (kind === 'sword') {
    const d = new THREE.Vector3(0, 0.78, 0.62).normalize().toArray();
    b.limb(at(d, -0.1), at(d, 0.08), 0.018, 0.018, { c: P.leather, p: 3 }, 5);
    b.limb(at(d, 0.1), at(d, 0.86), 0.034, 0.01, steel, 4);
    b.add(new THREE.BoxGeometry(0.2, 0.025, 0.035), { c: P.gold, m: 1, r: 0.3, p: 3, pos: at(d, 0.09), rot: [Math.atan2(d[2], d[1]), 0, 0] });
    if (!b.lo) b.sphere(0.025, { c: P.gold, m: 1, r: 0.3, p: 3, pos: at(d, -0.12) }, 6, 4);
  } else if (kind === 'spear' || kind === 'lance') {
    const lance = kind === 'lance';
    const d = new THREE.Vector3(0, lance ? 0.1 : 0.32, 0.95).normalize().toArray();
    const back = lance ? -1.0 : -0.95, fwd = lance ? 2.7 : 1.65;
    b.limb(at(d, back), at(d, fwd), lance ? 0.03 : 0.02, lance ? 0.02 : 0.018, wood, b.seg(6, 4));
    b.add(new THREE.ConeGeometry(lance ? 0.03 : 0.035, 0.28, b.seg(6, 4)), { ...steel, pos: at(d, fwd + 0.14), rot: [Math.atan2(d[2], d[1]), 0, 0] });
    if (lance) {
      b.add(new THREE.ConeGeometry(0.075, 0.2, 8, 1, true), { c: P.metal, m: 0.9, r: 0.3, p: 3, pos: at(d, 0.12), rot: [Math.atan2(d[2], d[1]) + Math.PI, 0, 0] });
      const fp = at(d, fwd - 0.35);
      b.box(0.01, 0.16, 0.42, { c: P.primary, f: 1, p: 3, pos: [fp[0], fp[1] - 0.1, fp[2] - 0.1], rot: [-0.1, 0, 0] });
    }
  } else if (kind === 'cannon') {
    // crew carry a rammer
    b.limb([h[0], h[1] - 0.6, h[2] - 0.2], [h[0], h[1] + 1.2, h[2] + 0.3], 0.018, 0.018, wood, 4);
  }
}

export function shield(b, kind, P, v, def, opt) {
  const face = { c: P.primary, f: 1, r: 0.7, p: 4 };
  const trim = { c: P.secondary, f: 1, r: 0.6, p: 4 };
  const boss = { c: P.metal, m: 0.95, r: 0.25, p: 4 };
  const rim = { c: shade(P.metal, 0.85), m: 0.9, r: 0.35, p: 4 };
  const small = def.cls === 'spear' || def.mounted;
  const cx = 0.29, cy = 1.1, cz = 0.36;
  const c = v(cx, cy, cz);
  const lo = b.lo;
  const disc = (rx, ry, o, z = 0) => b.add(new THREE.CylinderGeometry(1, 1, 0.035, b.seg(20, 10)), { ...o, pos: [c[0], c[1], c[2] + z], rot: [Math.PI / 2, 0, 0], scl: [rx, 1, ry] });
  let k = kind;
  if (small && (k === 'scutum' || k === 'hide' || k === 'kite')) k = k === 'kite' ? 'kite' : 'oval';
  const sc = small ? 0.78 : 1;
  switch (k) {
    case 'scutum': {
      const g = new THREE.BoxGeometry(0.64, 1.06, 0.045, 8, 1, 1);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) - pos.getX(i) * pos.getX(i) * 0.75);
      g.computeVertexNormals();
      b.add(g, { ...face, pos: [c[0], c[1] - 0.05, c[2]], rot: [0, 0.2, 0] });
      b.sphere(0.07, { ...boss, pos: [c[0] + 0.02, c[1] - 0.05, c[2] + 0.04] }, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      if (!lo) {
        b.box(0.045, 0.98, 0.012, { ...trim, pos: [c[0] + 0.005, c[1] - 0.05, c[2] + 0.03], rot: [0, 0.2, 0] });
        b.box(0.55, 0.035, 0.012, { ...trim, pos: [c[0], c[1] + 0.33, c[2] + 0.02], rot: [0, 0.2, 0] });
        b.box(0.55, 0.035, 0.012, { ...trim, pos: [c[0], c[1] - 0.43, c[2] + 0.02], rot: [0, 0.2, 0] });
      }
      break;
    }
    case 'oval':
      disc(0.3 * sc, 0.5 * sc, face);
      b.box(0.04, 0.8 * sc, 0.03, { ...trim, pos: [c[0], c[1], c[2] + 0.025] });
      b.sphere(0.06, { ...boss, pos: [c[0], c[1], c[2] + 0.03] }, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      break;
    case 'roundSmall':
      disc(0.27 * sc, 0.27 * sc, { c: P.leather, r: 0.75, p: 4 });
      if (!lo) b.add(new THREE.TorusGeometry(0.26 * sc, 0.015, 4, 16), { ...trim, pos: [c[0], c[1], c[2] + 0.02] });
      b.sphere(0.055, { ...boss, pos: [c[0], c[1], c[2] + 0.02] }, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
      break;
    case 'hide':
      disc(0.3 * sc, 0.56 * sc, { c: '#c9b28c', r: 0.9, p: 4 });
      if (!lo) for (let i = -1; i <= 1; i++) b.box(0.4 * sc, 0.04, 0.02, { ...face, pos: [c[0], c[1] + i * 0.2, c[2] + 0.025] });
      break;
    case 'heater': case 'kite': {
      const s = new THREE.Shape();
      const w = (k === 'heater' ? 0.27 : 0.25) * sc, top = (k === 'heater' ? 0.32 : 0.42) * sc, bot = (k === 'heater' ? -0.4 : -0.58) * sc;
      s.moveTo(-w, top); s.lineTo(w, top);
      s.quadraticCurveTo(w, bot * 0.3, 0, bot);
      s.quadraticCurveTo(-w, bot * 0.3, -w, top);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: b.seg(8, 3) });
      b.add(g, { ...face, pos: [c[0], c[1], c[2] - 0.02] });
      if (k === 'kite') {
        b.box(0.07, (top - bot) * 0.85, 0.012, { ...trim, pos: [c[0], c[1] + (top + bot) / 2 + 0.03, c[2] + 0.025] });
        b.box(w * 1.7, 0.07, 0.012, { ...trim, pos: [c[0], c[1] + top * 0.45, c[2] + 0.025] });
      } else {
        b.box(w * 1.8, 0.06, 0.012, { ...trim, pos: [c[0], c[1] + 0.06, c[2] + 0.025] });
        if (!lo) for (const dx of [-0.12, 0, 0.12]) b.sphere(0.03, { ...trim, pos: [c[0] + dx * sc, c[1] + 0.2 * sc, c[2] + 0.03] }, 6, 4);
      }
      break;
    }
    case 'squareSmall':
      b.box(0.42 * sc, 0.42 * sc, 0.04, { ...face, pos: c });
      if (!lo) {
        b.box(0.14 * sc, 0.14 * sc, 0.012, { ...trim, pos: [c[0] - 0.08 * sc, c[1] + 0.08 * sc, c[2] + 0.025] });
        b.box(0.14 * sc, 0.14 * sc, 0.012, { ...trim, pos: [c[0] + 0.08 * sc, c[1] - 0.08 * sc, c[2] + 0.025] });
      }
      break;
    case 'round':
    default:
      disc(0.33 * sc, 0.33 * sc, face);
      if (!lo) b.add(new THREE.TorusGeometry(0.32 * sc, 0.016, 4, 18), { ...rim, pos: [c[0], c[1], c[2] + 0.02] });
      b.box(0.5 * sc, 0.05, 0.012, { ...trim, pos: [c[0], c[1], c[2] + 0.022] });
      b.box(0.05, 0.5 * sc, 0.012, { ...trim, pos: [c[0], c[1], c[2] + 0.022] });
      break;
  }
}

// ------------------------------------------------------------------ horse
function horse(b, civ, def) {
  const P = palette(civ);
  const coat = { c: '#ffffff', f: 3, r: 0.55 };
  const hair = { c: '#17110c', r: 0.9 };
  const hoof = { c: '#1c1a18', r: 0.6 };
  const lo = b.lo;
  b.add(new THREE.CapsuleGeometry(0.33, 1.0, b.seg(5, 2), b.seg(12, 7)), { ...coat, pos: [0, 1.32, -0.02], rot: [Math.PI / 2, 0, 0], scl: [0.86, 1, 1] });
  b.sphere(0.36, { ...coat, pos: [0, 1.33, 0.48], scl: [0.82, 0.95, 1] });
  b.sphere(0.37, { ...coat, pos: [0, 1.37, -0.55], scl: [0.88, 0.95, 1] });
  // neck + head
  b.limb([0, 1.45, 0.6], [0, 1.98, 0.98], 0.2, 0.12, coat);
  b.limb([0, 2.02, 1.0], [0, 1.78, 1.42], 0.11, 0.065, coat);
  b.sphere(0.075, { ...coat, pos: [0, 1.77, 1.42] }, 8, 5);
  if (!lo) {
    b.add(new THREE.ConeGeometry(0.03, 0.11, 5), { ...coat, pos: [0.05, 2.11, 0.97], rot: [-0.3, 0, 0.15] });
    b.add(new THREE.ConeGeometry(0.03, 0.11, 5), { ...coat, pos: [-0.05, 2.11, 0.97], rot: [-0.3, 0, -0.15] });
    b.sphere(0.022, { c: '#050505', m: 0.2, r: 0.15, pos: [0.075, 1.97, 1.1] }, 6, 4);
    b.sphere(0.022, { c: '#050505', m: 0.2, r: 0.15, pos: [-0.075, 1.97, 1.1] }, 6, 4);
    // bridle
    b.add(new THREE.TorusGeometry(0.085, 0.012, 4, 10), { ...{ c: P.leather }, pos: [0, 1.84, 1.3], rot: [0.55, 0, 0] });
    b.limb([0.07, 1.82, 1.32], [0.14, 1.75, 0.45], 0.006, 0.006, { c: P.leather }, 3);
    b.limb([-0.07, 1.82, 1.32], [-0.14, 1.75, 0.45], 0.006, 0.006, { c: P.leather }, 3);
  }
  // mane + tail
  b.limb([0, 1.62, 0.66], [0, 2.12, 0.95], 0.035, 0.03, hair, 4);
  b.box(0.04, 0.2, 0.55, { ...hair, pos: [0, 1.86, 0.78], rot: [-0.85, 0, 0] });
  b.limb([0, 1.5, -0.86], [0, 0.95, -1.12], 0.07, 0.035, hair, 6);
  // legs: FL, FR, BL, BR (left is +x)
  const legs = [[0.17, 0.52, 5], [-0.17, 0.52, 6], [0.17, -0.62, 7], [-0.17, -0.62, 8]];
  for (const [x, z, part] of legs) {
    const back = z < 0;
    b.limb([x, 1.26, z], [x * 1.04, 0.62, z + (back ? -0.06 : 0.03)], back ? 0.12 : 0.095, 0.055, { ...coat, p: part });
    b.limb([x * 1.04, 0.62, z + (back ? -0.06 : 0.03)], [x, 0.1, z], 0.05, 0.04, { ...coat, p: part });
    b.cyl(0.05, 0.06, 0.1, { ...hoof, p: part, pos: [x, 0.05, z] }, 7);
  }
  // tack
  const barding = civ.style.horseBarding;
  b.box(0.38, 0.12, 0.55, { c: P.leather, r: 0.6, pos: [0, 1.67, 0.02] });
  b.box(0.36, 0.2, 0.06, { c: P.leather, r: 0.6, pos: [0, 1.75, 0.27] });
  if (def.type === 'knight' && barding === 'caparison') {
    b.cyl(0.4, 0.47, 0.82, { c: P.primary, f: 1, r: 0.9, pos: [0, 1.14, -0.04], scl: [1, 1, 2.35] }, b.seg(16, 8), true);
    b.cyl(0.4, 0.4, 0.06, { c: P.secondary, f: 1, r: 0.9, pos: [0, 0.74, -0.04], scl: [1.18, 1, 2.75] }, b.seg(16, 8), true);
    b.limb([0, 1.45, 0.62], [0, 1.98, 0.98], 0.21, 0.13, { c: P.primary, f: 1, r: 0.9 });
    b.limb([0, 2.03, 1.0], [0, 1.8, 1.4], 0.115, 0.075, { c: P.metal, m: 0.9, r: 0.3 }); // chanfron
  } else if (barding === 'cloth' || barding === 'caparison') {
    b.box(0.76, 0.42, 0.62, { c: P.primary, f: 1, r: 0.9, pos: [0, 1.42, 0.0] });
    if (!lo) b.box(0.78, 0.05, 0.64, { c: P.secondary, f: 1, r: 0.9, pos: [0, 1.22, 0.0] });
  } else {
    b.box(0.7, 0.06, 0.56, { c: P.secondary, f: 1, r: 0.9, pos: [0, 1.62, 0.0] });
  }
}

function cannon(b, civ, def) {
  const P = palette(civ);
  const wood = { c: P.wood, r: 0.75 }, iron = { c: P.iron, m: 0.85, r: 0.45 };
  const barrel = { c: P.bronze, m: 0.95, r: 0.3, p: 3 };
  // carriage
  for (const x of [0.22, -0.22]) b.box(0.1, 0.3, 1.5, { ...wood, pos: [x, 0.65, -0.15], rot: [-0.22, 0, 0] });
  b.box(0.36, 0.12, 1.3, { ...wood, pos: [0, 0.3, -1.1], rot: [-0.35, 0, 0] });
  b.limb([-0.5, 0.58, 0.2], [0.5, 0.58, 0.2], 0.05, 0.05, iron, 8);
  for (const x of [0.45, -0.45]) {
    b.add(new THREE.TorusGeometry(0.55, 0.045, 5, b.seg(18, 10)), { ...wood, pos: [x, 0.58, 0.2], rot: [0, Math.PI / 2, 0] });
    b.add(new THREE.TorusGeometry(0.56, 0.02, 4, b.seg(18, 10)), { ...iron, pos: [x * 1.02, 0.58, 0.2], rot: [0, Math.PI / 2, 0] });
    b.cyl(0.1, 0.1, 0.14, { ...wood, pos: [x, 0.58, 0.2], rot: [0, 0, Math.PI / 2] });
    for (let k = 0; k < (b.lo ? 4 : 8); k++) {
      const a = (k / (b.lo ? 4 : 8)) * Math.PI;
      b.box(0.04, 1.06, 0.04, { ...wood, pos: [x, 0.58, 0.2], rot: [a, 0, 0] });
    }
  }
  // barrel (recoils)
  b.limb([0, 0.92, -0.45], [0, 1.0, 1.35], 0.17, 0.115, barrel, b.seg(14, 8));
  b.sphere(0.09, { ...barrel, pos: [0, 0.91, -0.52] }, 8, 6);
  if (!b.lo) {
    b.cyl(0.135, 0.135, 0.08, { ...barrel, pos: [0, 0.99, 1.3], rot: [Math.PI / 2 - 0.045, 0, 0] });
    b.cyl(0.18, 0.18, 0.07, { ...barrel, pos: [0, 0.93, -0.25], rot: [Math.PI / 2 - 0.045, 0, 0] });
    b.box(0.3, 0.25, 0.3, { ...wood, pos: [0.7, 0.13, -1.3] }); // shot box
    for (const dx of [-0.07, 0.07]) b.sphere(0.06, { ...iron, pos: [0.7 + dx, 0.3, -1.3] }, 6, 4);
  }
  // two crew, static
  b.partOverride = 0;
  b.geos.push(...crewGeos(b, civ, def));
  b.partOverride = null;
}

function crewGeos(b, civ, def) {
  const out = [];
  for (const [x, z, ry] of [[1.05, -0.5, -0.6], [-1.0, -0.9, 0.5]]) {
    const cb = new Builder(b.lo);
    cb.partOverride = 0;
    human(cb, civ, { ...def, weapon: 'cannon', shield: 0, cls: 'siege' }, { pose: 'crew' });
    const g = mergeGeometries(cb.geos, false);
    for (const x2 of cb.geos) x2.dispose();
    g.rotateY(ry); g.translate(x, 0, z);
    out.push(g);
  }
  return out;
}

/**
 * Build the merged geometry for a (civ, unitType) at a level of detail.
 * Returns { geometry, rig } where rig carries animation pivots for the shader.
 */
export function buildModel(civ, type, def, lo = false) {
  const b = new Builder(lo);
  const d = { ...def, type };
  let rig;
  if (def.cls === 'siege') {
    cannon(b, civ, d);
    rig = { kind: 2, shR: [0, 0, 0], shL: [0, 0, 0], hipY: 0 };
    return { geometry: b.finish(1.2, 0.7), rig };
  }
  const pose = def.attack === 'bow' ? 'bow' : def.attack === 'crossbow' ? 'crossbow' : 'melee';
  if (def.mounted) {
    horse(b, civ, d);
    const r = human(b, civ, d, { pose, mounted: true, yo: 0.82 });
    rig = { kind: 1, shR: r.shR, shL: r.shL, hipY: r.hipY };
    return { geometry: b.finish(2.6, 0.6), rig };
  }
  const r = human(b, civ, d, { pose });
  rig = { kind: 0, shR: r.shR, shL: r.shL, hipY: r.hipY };
  return { geometry: b.finish(1.7, 0.6), rig };
}

export const ATTACK_MODE = { swing: 0, thrust: 1, bow: 2, crossbow: 3, cannon: 4 };
