// Particle effects driven by simulation events: cannon smoke and muzzle
// flashes, impact dirt, blood, charge dust and dust kicked up by cavalry.

import * as THREE from 'three';
import { DEFS, UNIT_ORDER, ALIVE, BALL } from '../game/sim.js';

const MAX = 24000;
// particle kinds: 0 smoke, 1 flash, 2 dirt, 3 blood, 4 dust, 5 spark
const KIND = { SMOKE: 0, FLASH: 1, DIRT: 2, BLOOD: 3, DUST: 4, SPARK: 5 };

export class Effects {
  constructor(scene, world) {
    this.world = world;
    this.n = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3);
    this.vel = new Float32Array(MAX * 3);
    this.data = new Float32Array(MAX * 4);   // size, age01, kind, seed
    this.life = new Float32Array(MAX);
    this.age = new Float32Array(MAX);
    this.grow = new Float32Array(MAX);
    this.drag = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const sunCol = new THREE.Color(world.timeDef.sun);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uScale: { value: window.innerHeight / 2 },
        uSun: { value: sunCol },
        uAmb: { value: new THREE.Color(world.timeDef.hemiSky).multiplyScalar(world.timeDef.hemiI * 0.6) },
        uFog: { value: world.scene.fog.color }, uFogD: { value: world.scene.fog.density }
      },
      vertexShader: /* glsl */`
        attribute vec4 aData; uniform float uScale;
        varying float vAge; varying float vKind; varying float vSeed; varying float vDepth;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aData.x * uScale / -mv.z;
          vAge = aData.y; vKind = aData.z; vSeed = aData.w; vDepth = -mv.z;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uSun, uAmb, uFog; uniform float uFogD;
        varying float vAge; varying float vKind; varying float vSeed; varying float vDepth;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec2 c = gl_PointCoord - .5;
          float r = length(c) * 2.;
          if (r > 1.) discard;
          vec3 col; float a;
          if (vKind < .5) {          // smoke
            float puff = n(c * 4. + vSeed * 17.) * .6 + n(c * 9. - vSeed * 5.) * .4;
            a = smoothstep(1., .2, r + puff * .45) * (1. - vAge) * .55 * smoothstep(0., .05, vAge);
            float lit = .55 + .45 * (1. - c.y * 2.);
            col = mix(vec3(.62, .62, .6), vec3(.9), lit * .5) * (uSun * .45 + uAmb);
          } else if (vKind < 1.5) {  // muzzle flash
            a = smoothstep(1., 0., r) * (1. - vAge);
            col = mix(vec3(4., 2.6, 1.1), vec3(2., .6, .1), r) * 3.;
          } else if (vKind < 2.5) {  // dirt
            a = smoothstep(1., .5, r) * (1. - vAge * vAge) * .9;
            col = vec3(.24, .19, .13) * (uSun * .5 + uAmb);
          } else if (vKind < 3.5) {  // blood
            a = smoothstep(1., .3, r) * (1. - vAge) * .85;
            col = vec3(.38, .02, .015) * (uSun * .5 + uAmb);
          } else if (vKind < 4.5) {  // dust
            float puff = n(c * 3. + vSeed * 13.);
            a = smoothstep(1., .1, r + puff * .5) * (1. - vAge) * .28 * smoothstep(0., .1, vAge);
            col = vec3(.62, .55, .44) * (uSun * .55 + uAmb);
          } else {                   // spark
            a = smoothstep(1., 0., r) * (1. - vAge);
            col = vec3(3., 2.2, 1.2);
          }
          float fog = 1. - exp(-uFogD * uFogD * vDepth * vDepth);
          col = mix(col, uFog, fog * (vKind > .5 && vKind < 1.5 ? .3 : 1.));
          gl_FragColor = vec4(col, a);
        }`
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.geo = g; this.mat = mat;
    this.dustClock = 0;
  }

  spawn(kind, x, y, z, vx, vy, vz, size, life, grow = 0, drag = 0.5, grav = 0) {
    let i;
    if (this.n < MAX) i = this.n++;
    else i = (Math.random() * MAX) | 0;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.data[i * 4] = size; this.data[i * 4 + 1] = 0; this.data[i * 4 + 2] = kind; this.data[i * 4 + 3] = Math.random();
    this.life[i] = life; this.age[i] = 0; this.grow[i] = grow; this.drag[i] = drag; this.grav[i] = grav;
  }

  handleEvents(B, events) {
    const R = Math.random;
    for (const e of events) {
      switch (e.t) {
        case 'fire':
          if (e.kind === BALL) {
            const dx = Math.sin(e.dir), dz = Math.cos(e.dir);
            for (let k = 0; k < 4; k++) this.spawn(KIND.FLASH, e.x + dx * (0.3 + k * 0.35), e.y, e.z + dz * (0.3 + k * 0.35), dx * 6, 0, dz * 6, 2.2 - k * 0.3, 0.12);
            for (let k = 0; k < 26; k++) {
              const s = 2 + R() * 14;
              this.spawn(KIND.SMOKE, e.x + dx * 1.2, e.y, e.z + dz * 1.2,
                dx * s + (R() - 0.5) * 3, 0.5 + R() * 2.2, dz * s + (R() - 0.5) * 3, 1.6 + R() * 1.6, 7 + R() * 6, 1.1, 1.4, -0.05);
            }
            for (let k = 0; k < 8; k++) this.spawn(KIND.SPARK, e.x + dx, e.y, e.z + dz, dx * (10 + R() * 20) + (R() - .5) * 6, R() * 5, dz * (10 + R() * 20) + (R() - .5) * 6, 0.12, 0.35, 0, 0.5, 9.8);
            this.world.paint(e.x + dx * 2, e.z + dz * 2, 3, 1, 50);
          }
          break;
        case 'impact':
          if (e.big) {
            for (let k = 0; k < 16; k++) this.spawn(KIND.DIRT, e.x, e.y + 0.2, e.z, (R() - .5) * 8, 4 + R() * 9, (R() - .5) * 8, 0.35 + R() * 0.4, 1.1 + R() * 0.6, 0, 0.2, 14);
            for (let k = 0; k < 4; k++) this.spawn(KIND.DUST, e.x, e.y + 0.4, e.z, (R() - .5) * 2, 0.8, (R() - .5) * 2, 2.5, 3.5, 0.9, 1.5);
            this.world.paint(e.x, e.z, 1.6, 1, 70);
          } else {
            for (let k = 0; k < 3; k++) this.spawn(KIND.DIRT, e.x, e.y + 0.05, e.z, (R() - .5) * 2, 1 + R() * 2, (R() - .5) * 2, 0.12, 0.5, 0, 0.2, 14);
          }
          break;
        case 'hit': {
          const n = e.big ? 14 : 5;
          for (let k = 0; k < n; k++) this.spawn(KIND.BLOOD, e.x, e.y, e.z, (R() - .5) * 3, R() * 2.5, (R() - .5) * 3, 0.1 + R() * 0.12, 0.6 + R() * 0.4, 0, 0.3, 11);
          break;
        }
        case 'block':
          for (let k = 0; k < 5; k++) this.spawn(KIND.SPARK, e.x, e.y, e.z, (R() - .5) * 5, R() * 3, (R() - .5) * 5, 0.06, 0.25, 0, 0.3, 9.8);
          break;
        case 'death':
          if (R() < 0.6) this.world.paint(B.x[e.i], B.z[e.i], 1.1, 2, 60);
          break;
        case 'charge':
          for (let k = 0; k < 2; k++) this.spawn(KIND.DUST, e.x + (R() - .5) * 2, e.y + 0.5, e.z + (R() - .5) * 2, (R() - .5) * 2, 0.6, (R() - .5) * 2, 2.6, 3, 0.8, 1.2);
          break;
      }
    }
  }

  /** Ambient dust from galloping horses and trampling of the ground. */
  ambient(B, dt) {
    this.dustClock += dt;
    if (this.dustClock < 0.1) return;
    this.dustClock = 0;
    const R = Math.random;
    const step = Math.max(1, Math.floor(B.N / 3500));
    const start = (Math.random() * step) | 0;
    for (let i = start; i < B.N; i += step) {
      if (B.state[i] !== ALIVE) continue;
      const sp = B.speed[i];
      if (sp < 0.35) continue;
      const def = DEFS[B.type[i]];
      if (def.mounted) {
        if (sp > 0.55 && R() < 0.5 * step) this.spawn(KIND.DUST, B.x[i] + (R() - .5), B.y[i] + 0.3, B.z[i] + (R() - .5), (R() - .5), 0.5, (R() - .5), 1.6 + R(), 2.2, 1.0, 1.2);
        if (R() < 0.05 * step) this.world.paint(B.x[i], B.z[i], 1.2, 0, 25);
      } else if (R() < 0.02 * step) {
        this.world.paint(B.x[i], B.z[i], 1.0, 0, 18);
      }
    }
  }

  update(dt) {
    let i = 0;
    const p = this.pos, v = this.vel, d = this.data;
    while (i < this.n) {
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        // swap-remove
        const j = --this.n;
        if (i !== j) {
          p.copyWithin(i * 3, j * 3, j * 3 + 3); v.copyWithin(i * 3, j * 3, j * 3 + 3); d.copyWithin(i * 4, j * 4, j * 4 + 4);
          this.life[i] = this.life[j]; this.age[i] = this.age[j]; this.grow[i] = this.grow[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
        }
        continue;
      }
      const dr = Math.exp(-this.drag[i] * dt);
      v[i * 3] *= dr; v[i * 3 + 2] *= dr; v[i * 3 + 1] = v[i * 3 + 1] * dr - this.grav[i] * dt;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (this.grav[i] > 1) {
        const gy = this.world.heightAt(p[i * 3], p[i * 3 + 2]);
        if (p[i * 3 + 1] < gy) { p[i * 3 + 1] = gy; v[i * 3] = v[i * 3 + 1] = v[i * 3 + 2] = 0; }
      }
      d[i * 4] += this.grow[i] * dt;
      d[i * 4 + 1] = t;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aData.needsUpdate = true;
    this.mat.uniforms.uScale.value = this.world.renderer.getPixelRatio() * window.innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(this.world.camera.fov / 2));
  }

  dispose() {
    this.points.parent?.remove(this.points);
    this.geo.dispose(); this.mat.dispose();
  }
}

export { KIND as FX_KIND };
