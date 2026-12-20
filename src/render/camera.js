// Camera modes:
//   rts     - orbit around a ground focus point: WASD pan, Q/E rotate, wheel zoom,
//             right/middle drag to rotate and tilt, left drag to pan
//   free    - free-flying spectator: WASD + mouse look (hold right button), R/F up/down
//   follow  - chase a soldier the user clicked
//   first   - first-person through the eyes of the followed soldier
//   cinema  - automatic director that cuts between interesting shots

import * as THREE from 'three';
import { FIELD } from '../game/terrain.js';
import { ALIVE, ROUT, DEAD, GONE, DEFS } from '../game/sim.js';

const tmp = new THREE.Vector3();

export class CameraRig {
  constructor(camera, dom, heightAt) {
    this.cam = camera; this.dom = dom; this.heightAt = heightAt;
    this.mode = 'rts';
    this.focus = new THREE.Vector3(0, 0, 0);
    this.yaw = Math.PI * 0.82; this.pitch = 0.5; this.dist = 210;
    this.target = { yaw: this.yaw, pitch: this.pitch, dist: this.dist, focus: this.focus.clone() };
    this.free = { pos: new THREE.Vector3(), yaw: 0, pitch: -0.2 };
    this.keys = new Set();
    this.follow = -1;
    this.cinema = { t: 0, shot: null, cut: 0 };
    this.listeners = [];
    this.on(window, 'keydown', (e) => { if (!isTyping(e)) this.keys.add(e.code); });
    this.on(window, 'keyup', (e) => this.keys.delete(e.code));
    this.on(window, 'blur', () => this.keys.clear());
    this.on(dom, 'contextmenu', (e) => e.preventDefault());
    this.on(dom, 'wheel', (e) => this.onWheel(e), { passive: false });
    this.on(dom, 'pointerdown', (e) => this.onDown(e));
    this.on(window, 'pointermove', (e) => this.onMove(e));
    this.on(window, 'pointerup', (e) => this.onUp(e));
    this.drag = null;
    this.onClick = null;
  }

  on(t, ev, fn, opt) { t.addEventListener(ev, fn, opt); this.listeners.push([t, ev, fn, opt]); }
  dispose() { for (const [t, ev, fn, opt] of this.listeners) t.removeEventListener(ev, fn, opt); }

  setMode(m) {
    if (m === this.mode) return;
    if (m === 'free') {
      this.free.pos.copy(this.cam.position);
      const d = this.cam.getWorldDirection(tmp);
      this.free.yaw = Math.atan2(d.x, d.z); this.free.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    }
    if (m === 'rts' && (this.mode === 'free' || this.mode === 'cinema' || this.mode === 'first' || this.mode === 'follow')) {
      // look at where we were looking
      const d = this.cam.getWorldDirection(tmp);
      const p = this.cam.position;
      const t = d.y < -0.05 ? (p.y - this.heightAt(p.x, p.z)) / -d.y : 120;
      this.target.focus.set(p.x + d.x * t, 0, p.z + d.z * t);
      this.target.focus.x = THREE.MathUtils.clamp(this.target.focus.x, -FIELD, FIELD);
      this.target.focus.z = THREE.MathUtils.clamp(this.target.focus.z, -FIELD, FIELD);
      this.focus.copy(this.target.focus);
      this.target.yaw = this.yaw = Math.atan2(-d.x, -d.z);
    }
    if (m === 'cinema') this.cinema.cut = 0;
    this.mode = m;
  }

  onWheel(e) {
    e.preventDefault();
    const k = Math.exp(e.deltaY * 0.0012);
    if (this.mode === 'free') { this.freeSpeedBoost = (this.freeSpeedBoost || 1) * (e.deltaY < 0 ? 1.15 : 0.87); return; }
    if (this.mode === 'follow') { this.followDist = THREE.MathUtils.clamp((this.followDist || 9) * k, 3, 60); return; }
    this.target.dist = THREE.MathUtils.clamp(this.target.dist * k, 6, 700);
  }

  onDown(e) {
    this.drag = { b: e.button, x: e.clientX, y: e.clientY, moved: 0 };
  }

  onMove(e) {
    if (!this.drag) return;
    const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX; this.drag.y = e.clientY;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    if (this.mode === 'rts' || this.mode === 'follow') {
      if (this.drag.b === 2 || this.drag.b === 1) {
        this.target.yaw -= dx * 0.005;
        this.target.pitch = THREE.MathUtils.clamp(this.target.pitch + dy * 0.004, 0.04, 1.45);
      } else if (this.drag.b === 0 && this.mode === 'rts' && this.drag.moved > 4) {
        const s = this.target.dist * 0.0018;
        const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
        this.target.focus.x += (-dx * cy - dy * sy) * s;
        this.target.focus.z += (dx * sy - dy * cy) * s;
        this.clampFocus();
      }
    } else if (this.mode === 'free' || this.mode === 'first') {
      if (this.drag.b === 2 || this.drag.b === 0) {
        this.free.yaw -= dx * 0.0035;
        this.free.pitch = THREE.MathUtils.clamp(this.free.pitch - dy * 0.0035, -1.5, 1.5);
      }
    }
  }

  onUp(e) {
    if (this.drag && this.drag.b === 0 && this.drag.moved < 5 && e.target === this.dom && this.onClick) this.onClick(e);
    this.drag = null;
  }

  clampFocus() {
    this.target.focus.x = THREE.MathUtils.clamp(this.target.focus.x, -FIELD * 1.1, FIELD * 1.1);
    this.target.focus.z = THREE.MathUtils.clamp(this.target.focus.z, -FIELD * 1.1, FIELD * 1.1);
  }

  /** Focus the RTS camera on a point (e.g. the centre of the action). */
  lookAt(x, z, dist) {
    this.target.focus.set(x, 0, z);
    if (dist) this.target.dist = dist;
  }

  update(dt, B, alpha, realDt) {
    const k = this.keys;
    const rdt = realDt ?? dt;
    const fast = k.has('ShiftLeft') || k.has('ShiftRight') ? 2.6 : 1;
    if (this.mode === 'rts') {
      const sp = (40 + this.target.dist * 0.9) * rdt * fast;
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      let fx = 0, fz = 0;
      if (k.has('KeyW') || k.has('ArrowUp')) fz -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) fz += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
      this.target.focus.x += (fx * cy + fz * sy) * sp;
      this.target.focus.z += (-fx * sy + fz * cy) * sp;
      if (k.has('KeyQ')) this.target.yaw += 1.4 * rdt;
      if (k.has('KeyE')) this.target.yaw -= 1.4 * rdt;
      if (k.has('KeyR')) this.target.pitch = Math.min(1.45, this.target.pitch + 0.8 * rdt);
      if (k.has('KeyF')) this.target.pitch = Math.max(0.04, this.target.pitch - 0.8 * rdt);
      if (k.has('Equal') || k.has('NumpadAdd')) this.target.dist = Math.max(6, this.target.dist * (1 - 1.2 * rdt));
      if (k.has('Minus') || k.has('NumpadSubtract')) this.target.dist = Math.min(700, this.target.dist * (1 + 1.2 * rdt));
      this.clampFocus();
      const s = 1 - Math.exp(-rdt * 7);
      this.yaw += (this.target.yaw - this.yaw) * s;
      this.pitch += (this.target.pitch - this.pitch) * s;
      this.dist += (this.target.dist - this.dist) * s;
      this.focus.lerp(this.target.focus, s);
      this.focus.y = this.heightAt(this.focus.x, this.focus.z);
      this.placeOrbit(this.focus, this.yaw, this.pitch, this.dist);
    } else if (this.mode === 'free') {
      const sp = 30 * rdt * fast * (this.freeSpeedBoost || 1);
      const f = this.free;
      const dir = new THREE.Vector3(Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), Math.cos(f.yaw) * Math.cos(f.pitch));
      const right = new THREE.Vector3(-Math.cos(f.yaw), 0, Math.sin(f.yaw));
      if (k.has('KeyW')) f.pos.addScaledVector(dir, sp);
      if (k.has('KeyS')) f.pos.addScaledVector(dir, -sp);
      if (k.has('KeyD')) f.pos.addScaledVector(right, sp);
      if (k.has('KeyA')) f.pos.addScaledVector(right, -sp);
      if (k.has('KeyR') || k.has('Space') && false) f.pos.y += sp;
      if (k.has('KeyF')) f.pos.y -= sp;
      if (k.has('KeyQ')) f.yaw += 1.2 * rdt;
      if (k.has('KeyE')) f.yaw -= 1.2 * rdt;
      const gy = this.heightAt(f.pos.x, f.pos.z) + 1.2;
      if (f.pos.y < gy) f.pos.y = gy;
      this.cam.position.copy(f.pos);
      this.cam.lookAt(tmp.copy(f.pos).add(dir));
    } else if ((this.mode === 'follow' || this.mode === 'first') && B) {
      const i = this.follow;
      if (i < 0 || B.state[i] === GONE) { this.setMode('rts'); return this.update(dt, B, alpha, realDt); }
      const X = B.px[i] + (B.x[i] - B.px[i]) * alpha, Z = B.pz[i] + (B.z[i] - B.pz[i]) * alpha, Y = B.y[i];
      const def = DEFS[B.type[i]];
      const s = 1 - Math.exp(-rdt * 6);
      if (this.mode === 'follow') {
        this.target.focus.set(X, Y + (def.mounted ? 2.2 : 1.4), Z);
        this.focus.lerp(this.target.focus, B.state[i] === DEAD ? s * 0.3 : Math.min(1, s * 2));
        this.yaw += (this.target.yaw - this.yaw) * s;
        this.pitch += (Math.min(this.target.pitch, 0.9) - this.pitch) * s;
        const d = this.followDist || (def.mounted ? 12 : 8);
        this.placeOrbit(this.focus, this.yaw, Math.max(0.08, this.pitch * 0.6), d, 0);
      } else {
        const f = B.face[i];
        const eye = def.mounted ? 2.5 : 1.62;
        // smooth heading, mouse look adds an offset
        this.fpYaw = this.fpYaw === undefined ? f : this.fpYaw + angDiff(f, this.fpYaw) * s;
        const yaw = this.fpYaw + this.free.yaw * 0;
        this.cam.position.set(X + Math.sin(yaw) * 0.18, Y + eye + (B.state[i] === DEAD ? -1.3 * B.deathT[i] : 0), Z + Math.cos(yaw) * 0.18);
        const lookYaw = yaw + (this.fpLook || 0);
        const lp = this.free.pitch * 0.5;
        this.cam.lookAt(this.cam.position.x + Math.sin(lookYaw) * Math.cos(lp), this.cam.position.y + Math.sin(lp) - 0.05, this.cam.position.z + Math.cos(lookYaw) * Math.cos(lp));
      }
    } else if (this.mode === 'cinema' && B) {
      this.updateCinema(rdt, B, alpha);
    }
  }

  placeOrbit(focus, yaw, pitch, dist, minClear = 2) {
    const cp = Math.cos(pitch);
    this.cam.position.set(focus.x + Math.sin(yaw) * cp * dist, focus.y + Math.sin(pitch) * dist, focus.z + Math.cos(yaw) * cp * dist);
    const gy = this.heightAt(this.cam.position.x, this.cam.position.z) + Math.max(1.2, minClear);
    if (this.cam.position.y < gy) this.cam.position.y = gy;
    this.cam.lookAt(focus);
  }

  /** Automatic director: picks a hot spot and a shot type, cuts every few seconds. */
  updateCinema(dt, B, alpha) {
    const c = this.cinema;
    c.t += dt;
    if (!c.shot || c.t > c.shot.len || (c.shot.subject >= 0 && B.state[c.shot.subject] === GONE)) {
      c.t = 0;
      c.shot = this.pickShot(B);
    }
    const s = c.shot, u = c.t / s.len;
    let fx = s.fx, fz = s.fz;
    if (s.subject >= 0) {
      const i = s.subject;
      fx = B.px[i] + (B.x[i] - B.px[i]) * alpha; fz = B.pz[i] + (B.z[i] - B.pz[i]) * alpha;
      // ease subject focus
      s.sx = s.sx === undefined ? fx : s.sx + (fx - s.sx) * Math.min(1, dt * 3);
      s.sz = s.sz === undefined ? fz : s.sz + (fz - s.sz) * Math.min(1, dt * 3);
      fx = s.sx; fz = s.sz;
    }
    const fy = this.heightAt(fx, fz) + s.lookH;
    const yaw = s.yaw + s.orbit * u;
    const dist = s.dist * (1 + s.dolly * u);
    const h = s.h * (1 + s.rise * u);
    const px = fx + Math.sin(yaw) * dist, pz = fz + Math.cos(yaw) * dist;
    const gy = this.heightAt(px, pz);
    this.cam.position.set(px, Math.max(gy + 1.0, gy + h), pz);
    this.cam.lookAt(fx, fy, fz);
    this.cam.fov = s.fov;
    this.cam.updateProjectionMatrix();
  }

  pickShot(B) {
    const R = Math.random;
    // find hot spots: soldiers currently fighting or charging
    let subject = -1;
    for (let t = 0; t < 60; t++) {
      const i = (R() * B.N) | 0;
      if (B.state[i] !== ALIVE) continue;
      if (B.target[i] >= 0 && (B.atkT[i] < 1 || B.speed[i] > 0.6)) { subject = i; break; }
      if (subject < 0) subject = i;
    }
    const kinds = ['low', 'low', 'wide', 'orbit', 'track', 'aerial', 'hero'];
    const kind = kinds[(R() * kinds.length) | 0];
    const base = { subject, fx: 0, fz: 0, yaw: R() * Math.PI * 2, orbit: 0, dolly: 0, rise: 0, lookH: 1.2, fov: 45, len: 6 + R() * 4 };
    switch (kind) {
      case 'low': return { ...base, dist: 10 + R() * 8, h: 0.6 + R() * 0.8, orbit: (R() - 0.5) * 0.6, fov: 38 };
      case 'wide': return { ...base, dist: 70 + R() * 50, h: 14 + R() * 18, orbit: (R() - 0.5) * 0.3, dolly: -0.15, fov: 42 };
      case 'orbit': return { ...base, dist: 26 + R() * 20, h: 6 + R() * 6, orbit: (R() < 0.5 ? -1 : 1) * (0.6 + R() * 0.5), fov: 40 };
      case 'track': return { ...base, dist: 6 + R() * 5, h: 2 + R() * 1.5, orbit: 0.2, fov: 50, len: 5 + R() * 3 };
      case 'aerial': return { ...base, subject: -1, fx: B.cx ?? 0, fz: B.cz ?? 0, dist: 140 + R() * 80, h: 110 + R() * 50, orbit: 0.35, fov: 45, len: 8 };
      default: return { ...base, dist: 4 + R() * 2, h: 0.3, lookH: 2, orbit: 0.15, fov: 30, len: 5 };
    }
  }
}

function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
function isTyping(e) { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }

export { ROUT };
