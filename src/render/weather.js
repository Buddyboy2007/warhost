// Weather rendering: a moving cloud layer, rain streaks around the camera,
// lightning bolts and flashes, and the sky, light, fog and wet-ground blend.
// The weather state itself (what is happening when) lives in game/weather.js.

import * as THREE from 'three';
import { weatherKindAt, weatherParams, easeWeather, WEATHERS } from '../game/weather.js';
import { sharedUniforms } from './unitMaterial.js';
import { mulberry32 as mulberry } from '../game/sim.js';

const CLOUD_R = 2400;
const _dir = new THREE.Vector3();
const STORM_FOG = new THREE.Color('#5d646b');
const GREY_FOG = new THREE.Color('#9aa2a9');
const GREY_SKY = new THREE.Color('#b4bcc4');

const cloudVert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

const cloudFrag = /* glsl */`
  uniform float uCover, uDark, uFlash, uTime;
  uniform vec2 uDrift;
  uniform vec3 uSunDir, uSunCol, uAmb, uFog;
  varying vec3 vDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float s = 0., a = .5; mat2 r = mat2(.8,.6,-.6,.8);
    for (int i = 0; i < 6; i++){ s += a * n(p); p = r * p * 2.05 + 1.7; a *= .5; } return s; }
  void main() {
    vec3 d = normalize(vDir);
    if (d.y < -0.02) discard;
    // project onto a flat cloud deck so clouds shrink and bunch up towards the horizon
    vec2 uv = d.xz / (d.y + .09) * .9 + uDrift;
    float base = fbm(uv * .55);
    float detail = fbm(uv * 2.3 + uTime * .004);
    float dens = base * .75 + detail * .3;
    float th = mix(.78, .2, uCover);
    float a = smoothstep(th, th + .28, dens);
    // self-shadowing: denser cloud between this point and the sun is darker underneath
    float toward = fbm((uv + uSunDir.xz * .06) * .55) * .75 + detail * .3;
    float lit = clamp(.55 + (dens - toward) * 3.5, 0., 1.);
    float thick = smoothstep(th, th + .6, dens);
    vec3 under = uAmb * .55 * (1. - uDark * .75);
    vec3 top = (uSunCol * 1.1 + uAmb * .4) * (1. - uDark * .7);
    vec3 col = mix(top, under, thick * .8);
    col *= .75 + lit * .45;
    // silver lining near the sun
    float sunAng = max(dot(d, uSunDir), 0.);
    col += uSunCol * pow(sunAng, 12.) * (1. - thick) * .9 * (1. - uDark);
    col += vec3(.85, .88, 1.) * uFlash * (.6 + thick * 1.6);
    // merge into the haze at the horizon
    float hz = 1. - smoothstep(.0, .28, d.y);
    col = mix(col, uFog, hz * .75);
    a *= smoothstep(-.02, .06, d.y);
    // a full overcast is a solid deck with only slight texture
    a = max(a, smoothstep(.75, 1., uCover) * .92 * smoothstep(-.02, .08, d.y));
    gl_FragColor = vec4(col, a);
  }`;

const rainVert = /* glsl */`
  attribute vec4 aSeed;
  attribute vec2 aCorner;
  uniform float uTime, uAmount, uBox, uHeight, uSpeed, uLen, uWidth;
  uniform vec2 uWindV;
  varying float vA; varying float vEnd;
  void main() {
    if (aSeed.w > uAmount) { gl_Position = vec4(2., 2., 2., 1.); vA = 0.; return; }
    float sp = uSpeed * (.85 + fract(aSeed.w * 13.7) * .3);
    float fall = uTime * sp;
    vec3 c = cameraPosition;
    vec3 p = vec3(aSeed.x * uBox, aSeed.y * uHeight, aSeed.z * uBox);
    p.xz += uWindV * uTime;
    p.y -= fall;
    vec3 lo = c - vec3(uBox * .5, uHeight * .55, uBox * .5);
    p = lo + mod(p - lo, vec3(uBox, uHeight, uBox));
    vec3 dir = normalize(vec3(uWindV.x, -sp, uWindV.y));
    vec3 toCam = normalize(c - p);
    vec3 side = normalize(cross(dir, toCam));
    p += dir * uLen * aCorner.y + side * uWidth * aCorner.x;
    float dist = length(c - p);
    vA = uAmount * (1. - smoothstep(uBox * .15, uBox * .5, dist)) * smoothstep(.4, 2.5, dist);
    vEnd = aCorner.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;

const rainFrag = /* glsl */`
  uniform vec3 uCol;
  varying float vA; varying float vEnd;
  void main() {
    float a = vA * (1. - vEnd) * .55;
    if (a < .004) discard;
    gl_FragColor = vec4(uCol, a);
  }`;

export class WeatherFX {
  constructor(world, choice = 'clear', seed = 1, opts = {}) {
    this.world = world; this.seed = seed | 0;
    this.choice = WEATHERS[choice] ? choice : 'clear';
    this.audio = opts.audio || null;
    this.rnd = mulberry((this.seed * 7919) ^ 0xb0175);
    this.kind = weatherKindAt(this.choice, 0, this.seed);
    this.state = weatherParams(this.kind); // start settled, no fade-in
    this.flash = 0; this.flashT = 0;
    this.nextStrike = 6 + this.rnd() * 6;
    this.bolts = [];
    this.drift = new THREE.Vector2(this.rnd() * 50, this.rnd() * 50);
    this.base = this.captureBase();
    this.buildClouds();
    this.buildRain(opts.rainDrops ?? 14000);
    sharedUniforms.uWet.value = this.state.rain > 0 ? 1 : 0;
    this.apply(0);
  }

  captureBase() {
    const w = this.world, t = w.timeDef, u = w.sky.material.uniforms;
    return {
      turbidity: u.turbidity.value, rayleigh: u.rayleigh.value, mie: u.mieCoefficient.value,
      fog: new THREE.Color(t.fog), fogD: w.scene.fog.density, sunI: t.sunI, sunCol: new THREE.Color(t.sun),
      hemiI: t.hemiI, hemiSky: new THREE.Color(t.hemiSky), exposure: t.exposure,
      env: w.scene.environmentIntensity
    };
  }

  buildClouds() {
    const g = new THREE.SphereGeometry(CLOUD_R, 64, 24, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const b = this.base;
    this.cloudU = {
      uCover: { value: 0 }, uDark: { value: 0 }, uFlash: { value: 0 }, uTime: sharedUniforms.uTime,
      uDrift: { value: this.drift }, uSunDir: { value: this.world.sunDir.clone() },
      uSunCol: { value: b.sunCol.clone() }, uAmb: { value: b.hemiSky.clone() }, uFog: { value: b.fog.clone() }
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.cloudU, vertexShader: cloudVert, fragmentShader: cloudFrag,
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false
    });
    this.clouds = new THREE.Mesh(g, m);
    this.clouds.renderOrder = -10; this.clouds.frustumCulled = false;
    this.world.scene.add(this.clouds);
  }

  buildRain(n) {
    const seeds = new Float32Array(n * 16), corners = new Float32Array(n * 8), idx = new Uint32Array(n * 6);
    const r = mulberry(this.seed + 99);
    for (let i = 0; i < n; i++) {
      const s = [r(), r(), r(), r()];
      for (let k = 0; k < 4; k++) seeds.set(s, (i * 4 + k) * 4);
      corners.set([-1, 0, 1, 0, -1, 1, 1, 1], i * 8);
      const v = i * 4;
      idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.rainU = {
      uTime: { value: 0 }, uAmount: { value: 0 }, uBox: { value: 70 }, uHeight: { value: 36 },
      uSpeed: { value: 11 }, uLen: { value: 0.75 }, uWidth: { value: 0.011 },
      uWindV: { value: new THREE.Vector2() }, uCol: { value: new THREE.Color(0.62, 0.66, 0.72) }
    };
    const m = new THREE.ShaderMaterial({
      uniforms: this.rainU, vertexShader: rainVert, fragmentShader: rainFrag,
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide
    });
    this.rain = new THREE.Mesh(g, m);
    this.rain.frustumCulled = false; this.rain.renderOrder = 5;
    this.world.scene.add(this.rain);
  }

  /** Change the weather mid-battle; it eases in over several seconds. */
  setChoice(choice) {
    if (!WEATHERS[choice]) return;
    this.choice = choice;
  }

  get label() {
    const name = WEATHERS[this.kind].name;
    return this.choice === 'changing' ? `${name} (changing)` : name;
  }

  update(dt, time, camera) {
    this.kind = weatherKindAt(this.choice, time, this.seed);
    easeWeather(this.state, weatherParams(this.kind), dt, 10);
    const s = this.state;
    // the cloud deck and rain move with the wind
    const wind = 0.6 + s.wind * 4;
    this.drift.x += dt * wind * 0.0025; this.drift.y += dt * wind * 0.0012;
    this.rainU.uTime.value += dt;
    this.rainU.uWindV.value.set(1.2, 0.5).multiplyScalar(s.wind * 3);
    this.clouds.position.copy(camera.position);
    this.lightning(dt, camera);
    this.apply(dt);
    this.audio?.setLevels(s.rain, s.wind);
  }

  lightning(dt, camera) {
    const s = this.state;
    this.flash = Math.max(0, this.flash - dt * 5.5);
    if (this.flashT > 0) {
      // the return stroke flickers two or three times
      this.flashT -= dt;
      if (this.rnd() < dt * 18) this.flash = Math.max(this.flash, 0.5 + this.rnd() * 0.5);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      b.mesh.material.opacity = b.life > 0 ? (0.55 + this.rnd() * 0.45) * Math.min(1, b.life * 6) : 0;
      if (b.life <= 0) { this.world.scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); this.bolts.splice(i, 1); }
    }
    if (s.storm < 0.45 || dt <= 0) return;
    this.nextStrike -= dt;
    if (this.nextStrike > 0) return;
    this.nextStrike = (3 + this.rnd() * 9) / Math.max(0.5, s.storm);
    this.strike(camera);
  }

  /** One lightning strike somewhere out on the field, plus its thunder. */
  strike(camera, opts = {}) {
    const sheet = opts.sheet ?? this.rnd() < 0.35; // flash inside the clouds, no bolt
    const dist = opts.dist ?? (250 + this.rnd() * 1300);
    // most strikes land somewhere in view, so the storm is seen and not only heard
    camera.getWorldDirection(_dir);
    const ang = this.rnd() < 0.75 ? Math.atan2(_dir.z, _dir.x) + (this.rnd() - 0.5) * 1.3 : this.rnd() * Math.PI * 2;
    const x = camera.position.x + Math.cos(ang) * dist, z = camera.position.z + Math.sin(ang) * dist;
    this.flash = sheet ? 0.55 : 1;
    this.flashT = sheet ? 0.15 : 0.35;
    if (!sheet) this.addBolt(x, z, camera);
    this.audio?.thunder(dist, sheet);
    return { x, z, dist, sheet };
  }

  addBolt(x, z, camera) {
    const top = new THREE.Vector3(x, 420 + this.rnd() * 120, z);
    const gy = this.world.heightAt(x, z);
    const pts = [top];
    const segs = 28;
    let p = top.clone();
    for (let i = 1; i <= segs; i++) {
      const k = i / segs;
      p = new THREE.Vector3(
        x + (this.rnd() - 0.5) * 70 * (1 - k * 0.8) + (p.x - x) * 0.55,
        top.y + (gy - top.y) * k,
        z + (this.rnd() - 0.5) * 70 * (1 - k * 0.8) + (p.z - z) * 0.55);
      pts.push(p);
    }
    pts[pts.length - 1].set(x, gy, z);
    const strands = [[pts, 2.4]];
    // forks off the main channel
    for (let f = 0; f < 3; f++) {
      const from = 4 + ((this.rnd() * (segs - 12)) | 0);
      const br = [pts[from]];
      let q = pts[from].clone();
      const dx = (this.rnd() - 0.5) * 2, dz = (this.rnd() - 0.5) * 2;
      for (let i = 0; i < 6 + this.rnd() * 6; i++) {
        q = q.clone().add(new THREE.Vector3(dx * 14 + (this.rnd() - 0.5) * 16, -12 - this.rnd() * 14, dz * 14 + (this.rnd() - 0.5) * 16));
        br.push(q);
      }
      strands.push([br, 1.1]);
    }
    const pos = [];
    const eye = camera.position;
    for (const [line, w] of strands) {
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i], b = line[i + 1];
        const dir = b.clone().sub(a).normalize();
        const side = dir.clone().cross(eye.clone().sub(a)).normalize().multiplyScalar(w);
        const a0 = a.clone().sub(side), a1 = a.clone().add(side), b0 = b.clone().sub(side), b1 = b.clone().add(side);
        pos.push(...a0.toArray(), ...b0.toArray(), ...a1.toArray(), ...a1.toArray(), ...b0.toArray(), ...b1.toArray());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5.4, 7), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = 4;
    this.world.scene.add(mesh);
    this.bolts.push({ mesh, life: 0.32 + this.rnd() * 0.15 });
  }

  apply(dt) {
    const w = this.world, s = this.state, b = this.base, f = this.flash;
    const u = w.sky.material.uniforms;
    const cloudy = THREE.MathUtils.smoothstep(s.cloud, 0.3, 1);
    // crystal clear in fine weather: less haze than the time-of-day default
    const crisp = 1 - s.cloud;
    u.turbidity.value = THREE.MathUtils.lerp(b.turbidity * (1 - crisp * 0.35), 16, cloudy);
    u.rayleigh.value = THREE.MathUtils.lerp(b.rayleigh, 0.45, cloudy * 0.85);
    u.mieCoefficient.value = THREE.MathUtils.lerp(b.mie * (1 - crisp * 0.3), 0.02, cloudy * 0.7);

    const fogCol = w.scene.fog.color.copy(b.fog).lerp(GREY_FOG, cloudy * 0.7).lerp(STORM_FOG, s.storm * 0.8);
    fogCol.offsetHSL(0, 0, f * 0.12);
    w.scene.fog.density = b.fogD * (0.55 + (1 - s.clarity) * 2.1);
    w.scene.background.copy(fogCol);

    w.sun.intensity = b.sunI * (1 - 0.82 * cloudy);
    w.sun.color.copy(b.sunCol).lerp(GREY_SKY, cloudy * 0.5);
    w.hemi.intensity = b.hemiI * (1 + 0.3 * cloudy) * (1 - 0.5 * s.storm) + f * 2.6;
    w.hemi.color.copy(b.hemiSky).lerp(GREY_SKY, cloudy * 0.6);
    w.renderer.toneMappingExposure = b.exposure * (1 + 0.12 * cloudy - 0.08 * s.storm) + f * 0.25;
    w.scene.environmentIntensity = b.env * (1 - 0.35 * cloudy);

    const cu = this.cloudU;
    cu.uCover.value = s.cloud; cu.uDark.value = s.storm * 0.85 + s.rain * 0.15; cu.uFlash.value = f;
    cu.uFog.value.copy(fogCol);
    cu.uAmb.value.copy(w.hemi.color).multiplyScalar(0.6 + 0.4 * (1 - s.storm));
    cu.uSunCol.value.copy(b.sunCol).multiplyScalar(1 - 0.6 * cloudy);

    this.rainU.uAmount.value = s.rain;
    this.rainU.uCol.value.setRGB(0.55, 0.6, 0.66).multiplyScalar(0.7 + (1 - s.storm) * 0.5 + f * 2);
    sharedUniforms.uWind.value = s.wind;
    // ground soaks up quickly once rain is falling and dries slowly after
    sharedUniforms.uWet.value = THREE.MathUtils.clamp(Math.max(sharedUniforms.uWet.value - dt / 80, s.rain * 1.4), 0, 1);
  }

  dispose() {
    for (const o of [this.clouds, this.rain, ...this.bolts.map(b => b.mesh)]) {
      this.world.scene.remove(o); o.geometry.dispose(); o.material.dispose();
    }
    this.bolts = [];
    sharedUniforms.uWet.value = 0; sharedUniforms.uWind.value = 0.3;
    this.audio?.dispose();
  }
}

