// Draws every soldier, banner and projectile of a battle with instancing.
// One InstancedMesh per (army, unit type, level of detail). Each frame the
// soldiers are binned into near (detailed) and far (light) meshes and culled
// against the camera frustum.

import * as THREE from 'three';
import { UNIT_TYPES } from '../data/units.js';
import { civById } from '../data/civs.js';
import { buildModel, ATTACK_MODE } from './models.js';
import { faceLook } from './faces.js';
import { makeUnitMaterial, sharedUniforms } from './unitMaterial.js';
import { ALIVE, DEAD, ROUT, GONE, BALL, BOLT, UNIT_ORDER } from '../game/sim.js';
import { buildRiggedModel, makeBoneTexture, makeRigMaterial, frameRows } from './soldierRig.js';
import { clipFor } from './soldierClips.js';

const LOD_DIST = 85;
// inside this the rigged, skeletally animated soldier replaces the procedural one
export const RIG_DIST = 34;
const _frustum = new THREE.Frustum();
const _pm = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _c = new THREE.Color();

function seeded(i) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

export class UnitsView {
  constructor(scene, battle, armies, quality, rigAsset = null) {
    this.scene = scene; this.B = battle; this.groups = []; this.objects = [];
    this.quality = quality;
    this.rigAsset = rigAsset;
    let rigMat = null;
    if (rigAsset) {
      this.boneTex = makeBoneTexture(rigAsset);
      rigMat = makeRigMaterial(this.boneTex);
      this.objects.push({ material: rigMat.mat, customDepthMaterial: rigMat.depth });
    }
    const B = battle;
    const counts = armies.map(() => new Array(UNIT_ORDER.length).fill(0));
    for (let i = 0; i < B.N; i++) counts[B.team[i]][B.type[i]]++;

    this.groupOf = armies.map(() => new Array(UNIT_ORDER.length).fill(null));
    armies.forEach((army, team) => {
      const civ = civById(army.civId);
      UNIT_ORDER.forEach((type, ti) => {
        const n = counts[team][ti];
        if (!n) return;
        const def = UNIT_TYPES[type];
        const g = { team, ti, meshes: [], rig: null, attack: def.attack };
        const tiers = [false, true];
        if (rigMat && !def.mounted && def.cls !== 'siege') tiers.push('rig');
        for (const lo of tiers) {
          const rigged = lo === 'rig';
          const { geometry, rig } = rigged ? { geometry: buildRiggedModel(rigAsset, civ, type, def) } : buildModel(civ, type, def, lo);
          const { mat, depth } = rigged ? rigMat : makeUnitMaterial(rig, ATTACK_MODE[def.attack]);
          const anim = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
          const cloth = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
          const vari = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
          geometry.setAttribute('iAnim', anim);
          geometry.setAttribute('iCloth', cloth);
          geometry.setAttribute('iVar', vari);
          const hair = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
          geometry.setAttribute('iHair', hair);
          const mesh = new THREE.InstancedMesh(geometry, mat, n);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.customDepthMaterial = depth;
          mesh.castShadow = true; mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          mesh.count = 0;
          scene.add(mesh);
          // the shared rig material is disposed once, via its own entry above
          this.objects.push(rigged ? { mesh, geometry, keep: true } : mesh);
          g.meshes.push({ mesh, anim, cloth, vari, hair, n: 0 });
          if (rigged) g.rig = g.meshes[g.meshes.length - 1];
        }
        this.groups.push(g);
        this.groupOf[team][ti] = g;
      });
    });

    // per-soldier static look
    this.tint = new Float32Array(B.N * 3);
    this.skin = new Float32Array(B.N * 4);
    this.hair = new Float32Array(B.N * 4);
    for (let i = 0; i < B.N; i++) {
      const civ = civById(armies[B.team[i]].civId);
      const r = seeded(i), r2 = seeded(i + 0.37), r3 = seeded(i + 0.71);
      const k = 0.82 + r * 0.3;
      this.tint[i * 3] = k * (0.96 + r2 * 0.08); this.tint[i * 3 + 1] = k; this.tint[i * 3 + 2] = k * (0.96 + r3 * 0.08);
      _c.set(civ.colors.skin[Math.floor(r2 * civ.colors.skin.length) % civ.colors.skin.length]);
      this.skin[i * 4] = _c.r; this.skin[i * 4 + 1] = _c.g; this.skin[i * 4 + 2] = _c.b; this.skin[i * 4 + 3] = r3;
      const look = faceLook(civ, seeded(i + 0.13), seeded(i + 0.53), seeded(i + 0.89));
      _c.set(look.hair);
      this.hair[i * 4] = _c.r; this.hair[i * 4 + 1] = _c.g; this.hair[i * 4 + 2] = _c.b; this.hair[i * 4 + 3] = look.mask;
    }

    this.buildBanners(armies);
    this.buildProjectiles();
    // selection ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 40).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85, depthWrite: false }));
    ring.visible = false; ring.renderOrder = 2;
    scene.add(ring); this.objects.push(ring); this.ring = ring;
  }

  buildBanners(armies) {
    const B = this.B;
    this.banner = [];
    armies.forEach((army, team) => {
      const civ = civById(army.civId);
      const regs = B.regs.filter(r => r.team === team && r.def.cls !== 'siege');
      if (!regs.length) { this.banner.push(null); return; }
      const pole = new THREE.CylinderGeometry(0.025, 0.03, 3.4, 6).translate(0, 1.7, 0);
      const poleMesh = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x5a3f26, roughness: 0.7 }), regs.length);
      const cloth = new THREE.PlaneGeometry(0.9, 1.2, 10, 6).translate(0.47, 2.75, 0);
      const pos = cloth.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      const p = new THREE.Color(civ.colors.primary), s = new THREE.Color(civ.colors.secondary);
      for (let k = 0; k < pos.count; k++) {
        const y = pos.getY(k), x = pos.getX(k);
        const stripe = Math.abs(y - 2.75) < 0.12 || x > 0.84;
        const c = stripe ? s : p;
        cols.set([c.r, c.g, c.b], k * 3);
      }
      cloth.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
      clothMat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = sharedUniforms.uTime;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
          .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
            float w = clamp(transformed.x / 0.92, 0., 1.);
            float ph = uTime * 4.2 + transformed.x * 3.5 + float(gl_InstanceID) * 1.7;
            transformed.z += sin(ph) * 0.16 * w + sin(ph * 1.7 + transformed.y * 2.) * 0.05 * w;
            transformed.y -= w * w * 0.08;`);
      };
      const clothMesh = new THREE.InstancedMesh(cloth, clothMat, regs.length);
      for (const m of [poleMesh, clothMesh]) {
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = true; m.frustumCulled = false;
        this.scene.add(m); this.objects.push(m);
      }
      this.banner.push({ regs, poleMesh, clothMesh });
    });
  }

  buildProjectiles() {
    const cap = this.B.proj.x.length;
    const arrow = new THREE.CylinderGeometry(0.008, 0.008, 0.8, 4).rotateX(Math.PI / 2);
    const head = new THREE.ConeGeometry(0.018, 0.07, 4).rotateX(Math.PI / 2).translate(0, 0, 0.43);
    const fl1 = new THREE.PlaneGeometry(0.004, 0.06).scale(1, 1, 1).translate(0, 0, -0.34);
    const fl = new THREE.BoxGeometry(0.002, 0.05, 0.12).translate(0, 0, -0.33);
    const fl2 = fl.clone().rotateZ(Math.PI / 2);
    const merged = mergeSimple([arrow, head, fl, fl2]);
    fl1.dispose();
    this.arrows = new THREE.InstancedMesh(merged, new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 0.7 }), cap);
    this.arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arrows.frustumCulled = false; this.arrows.castShadow = false;
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x26272a, metalness: 0.8, roughness: 0.45 }), 512);
    this.balls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.balls.frustumCulled = false; this.balls.castShadow = true;
    this.scene.add(this.arrows, this.balls); this.objects.push(this.arrows, this.balls);
  }

  update(alpha, camera, selected = -1) {
    const B = this.B;
    for (const g of this.groups) for (const m of g.meshes) m.n = 0;
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
    const lod2 = (LOD_DIST * this.quality.lod) ** 2;
    const rig2 = (RIG_DIST * this.quality.lod) ** 2;
    const time = sharedUniforms.uTime.value;
    const meta = this.rigAsset?.meta;
    const sv = { state: 0, speed: 0, phase: 0, atkT: 1, deathT: 0, engaged: false, attack: 'swing' };
    const { x, z, y, px, pz, py, face, state, team, type, phase, speed, atkT, deathT, vari, target } = B;
    for (let i = 0; i < B.N; i++) {
      const st = state[i];
      if (st === GONE) continue;
      const a = st === DEAD ? 1 : alpha;
      const X = px[i] + (x[i] - px[i]) * a, Z = pz[i] + (z[i] - pz[i]) * a, Y = py[i] + (y[i] - py[i]) * a;
      _sphere.center.set(X, Y + 1, Z); _sphere.radius = 3;
      if (!_frustum.intersectsSphere(_sphere)) continue;
      const g = this.groupOf[team[i]][type[i]];
      const d2 = (X - cx) ** 2 + (Z - cz) ** 2 + (Y - cy) ** 2;
      const rigged = g.rig && d2 < rig2;
      const m = rigged ? g.rig : g.meshes[d2 < lod2 ? 0 : 1];
      const k = m.n++;
      const arr = m.mesh.instanceMatrix.array, o = k * 16;
      const f = face[i], s = Math.sin(f), c = Math.cos(f);
      arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -s; arr[o + 3] = 0;
      arr[o + 4] = 0; arr[o + 5] = 1; arr[o + 6] = 0; arr[o + 7] = 0;
      arr[o + 8] = s; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0;
      arr[o + 12] = X; arr[o + 13] = Y; arr[o + 14] = Z; arr[o + 15] = 1;
      const an = m.anim.array;
      if (rigged) {
        sv.state = st; sv.speed = st === DEAD ? 0 : speed[i]; sv.phase = phase[i]; sv.atkT = atkT[i];
        sv.deathT = deathT[i]; sv.engaged = target[i] >= 0; sv.attack = g.attack;
        const { clip, t } = clipFor(sv, time, this.skin[i * 4 + 3]);
        const fr = frameRows(meta, clip, t);
        an[k * 4] = fr[0]; an[k * 4 + 1] = fr[1]; an[k * 4 + 2] = fr[2]; an[k * 4 + 3] = 0;
      } else {
      an[k * 4] = phase[i];
      an[k * 4 + 1] = st === DEAD ? 0 : Math.min(1, speed[i]);
      an[k * 4 + 2] = atkT[i];
      an[k * 4 + 3] = st === DEAD ? deathT[i] * (vari[i] > 0.5 ? 1 : -1) * (vari[i] > 0.85 ? -1 : 1) || 0.001 : 0;
      }
      const cl = m.cloth.array;
      cl[k * 3] = this.tint[i * 3]; cl[k * 3 + 1] = this.tint[i * 3 + 1]; cl[k * 3 + 2] = this.tint[i * 3 + 2];
      if (st === ROUT) { cl[k * 3] *= 0.8; cl[k * 3 + 1] *= 0.8; cl[k * 3 + 2] *= 0.8; }
      const va = m.vari.array;
      va[k * 4] = this.skin[i * 4]; va[k * 4 + 1] = this.skin[i * 4 + 1]; va[k * 4 + 2] = this.skin[i * 4 + 2]; va[k * 4 + 3] = this.skin[i * 4 + 3];
      const ha = m.hair.array;
      ha[k * 4] = this.hair[i * 4]; ha[k * 4 + 1] = this.hair[i * 4 + 1]; ha[k * 4 + 2] = this.hair[i * 4 + 2]; ha[k * 4 + 3] = this.hair[i * 4 + 3];
    }
    for (const g of this.groups) for (const m of g.meshes) {
      m.mesh.count = m.n;
      if (!m.n) continue;
      m.mesh.instanceMatrix.clearUpdateRanges(); m.mesh.instanceMatrix.addUpdateRange(0, m.n * 16); m.mesh.instanceMatrix.needsUpdate = true;
      for (const [attr, w] of [[m.anim, 4], [m.cloth, 3], [m.vari, 4], [m.hair, 4]]) { attr.clearUpdateRanges(); attr.addUpdateRange(0, m.n * w); attr.needsUpdate = true; }
    }
    this.updateBanners(alpha);
    this.updateProjectiles(alpha);
    if (selected >= 0 && B.state[selected] !== GONE) {
      const a = alpha;
      this.ring.visible = true;
      this.ring.position.set(px[selected] + (x[selected] - px[selected]) * a, y[selected] + 0.08, pz[selected] + (z[selected] - pz[selected]) * a);
      const sc = B.state[selected] === DEAD ? 0.6 : (UNIT_TYPES[UNIT_ORDER[type[selected]]].mounted ? 1.5 : 1);
      this.ring.scale.setScalar(sc);
    } else this.ring.visible = false;
  }

  updateBanners(alpha) {
    const B = this.B;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    for (const b of this.banner) {
      if (!b) continue;
      let k = 0;
      for (const r of b.regs) {
        let bearer = -1;
        for (const i of r.members) if (B.state[i] === ALIVE || B.state[i] === ROUT) { bearer = i; if (B.slot[i] >= Math.floor(r.cols / 2)) break; }
        if (bearer < 0) continue;
        const i = bearer;
        const X = B.px[i] + (B.x[i] - B.px[i]) * alpha, Z = B.pz[i] + (B.z[i] - B.pz[i]) * alpha;
        const mounted = r.def.mounted;
        const f = B.face[i];
        // carried just behind the bearer's left shoulder
        p.set(X + Math.cos(f) * 0.32 - Math.sin(f) * 0.25, B.y[i] + (mounted ? 1.4 : 0.2), Z - Math.sin(f) * 0.32 - Math.cos(f) * 0.25);
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, f + Math.PI / 2);
        m4.compose(p, q, s);
        b.poleMesh.setMatrixAt(k, m4); b.clothMesh.setMatrixAt(k, m4);
        k++;
      }
      b.poleMesh.count = k; b.clothMesh.count = k;
      b.poleMesh.instanceMatrix.needsUpdate = true; b.clothMesh.instanceMatrix.needsUpdate = true;
    }
  }

  updateProjectiles(alpha) {
    const P = this.B.proj;
    let na = 0, nb = 0;
    const aa = this.arrows.instanceMatrix.array, ba = this.balls.instanceMatrix.array;
    const dt = alpha / 30;
    for (let k = 0; k < P.n; k++) {
      if (P.life[k] <= 0) continue;
      const vx = P.vx[k], vy = P.vy[k], vz = P.vz[k];
      let X = P.x[k], Y = P.y[k], Z = P.z[k];
      if (!P.stuck[k]) { X += vx * dt; Y += vy * dt; Z += vz * dt; }
      if (P.kind[k] === BALL) {
        if (nb >= 512) continue;
        const o = nb++ * 16;
        ba.fill(0, o, o + 16);
        ba[o] = 1; ba[o + 5] = 1; ba[o + 10] = 1; ba[o + 15] = 1;
        ba[o + 12] = X; ba[o + 13] = Y + 0.12; ba[o + 14] = Z;
        continue;
      }
      // orient +Z along velocity
      const len = Math.hypot(vx, vy, vz) || 1;
      const fx = vx / len, fy = vy / len, fz = vz / len;
      // right = up x f, up' = f x right
      let rx = fz, rz = -fx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const ux = -fy * rz, uy = fz * rx - fx * rz, uz = fy * rx;
      const sc = P.kind[k] === BOLT ? 0.55 : 1, th = P.kind[k] === BOLT ? 1.8 : 1;
      if (P.stuck[k]) { X -= fx * 0.25; Y -= fy * 0.25; Z -= fz * 0.25; }
      const o = na++ * 16;
      aa[o] = rx * th; aa[o + 1] = 0; aa[o + 2] = rz * th; aa[o + 3] = 0;
      aa[o + 4] = ux * th; aa[o + 5] = uy * th; aa[o + 6] = uz * th; aa[o + 7] = 0;
      aa[o + 8] = fx * sc; aa[o + 9] = fy * sc; aa[o + 10] = fz * sc; aa[o + 11] = 0;
      aa[o + 12] = X; aa[o + 13] = Y; aa[o + 14] = Z; aa[o + 15] = 1;
    }
    this.arrows.count = na; this.balls.count = nb;
    this.arrows.instanceMatrix.clearUpdateRanges(); this.arrows.instanceMatrix.addUpdateRange(0, na * 16);
    this.arrows.instanceMatrix.needsUpdate = true; this.balls.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.boneTex?.dispose();
    for (const o of this.objects) {
      if (o.keep) { this.scene.remove(o.mesh); o.geometry.dispose(); o.mesh.dispose(); continue; }
      if (o.isObject3D) this.scene.remove(o);
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) m?.dispose();
      o.customDepthMaterial?.dispose();
      o.dispose?.();
    }
  }
}

function mergeSimple(geos) {
  const nonIdx = geos.map(g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; });
  let total = 0; for (const g of nonIdx) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  let o = 0;
  for (const g of nonIdx) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
