// World rendering: renderer, sky, sun + shadows, procedural terrain, wind
// grass, trees, rocks and the post-processing stack.

import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FIELD, WORLD, fbm } from '../game/terrain.js';
import { mulberry32 as mulberry } from '../game/sim.js';
import { sharedUniforms } from './unitMaterial.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

const VignetteShader = {
  uniforms: { tDiffuse: { value: null }, uStrength: { value: 0.32 }, uGrain: { value: 0.025 }, uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uStrength; uniform float uGrain; uniform float uTime; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - .5;
      float v = 1. - dot(d, d) * uStrength * 2.2;
      c.rgb *= v;
      c.rgb += (h(vUv * 1000. + uTime) - .5) * uGrain;
      gl_FragColor = c;
    }`
};

/**
 * Builds the static world for one battle. Returns an object with update/render
 * and dispose. heightAt must be the same function the simulation uses.
 */
export class World {
  constructor(renderer, field, time, gfx, heightAt, opts = {}) {
    this.renderer = renderer; this.field = field; this.timeDef = time; this.gfx = gfx; this.heightAt = heightAt;
    this.scene = new THREE.Scene();
    this.disposables = [];
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.3, 6000);
    renderer.toneMappingExposure = time.exposure;

    this.buildSky();
    this.buildLights();
    this.buildTerrain(opts.lowDetail);
    if (!opts.noVegetation) {
      this.buildGrass();
      this.buildTrees();
      this.buildRocks();
    }
    this.buildComposer();
  }

  track(o) { this.disposables.push(o); return o; }

  buildSky() {
    const t = this.timeDef;
    const sky = new Sky();
    sky.scale.setScalar(5000);
    const u = sky.material.uniforms;
    u.turbidity.value = t.turbidity; u.rayleigh.value = t.rayleigh;
    u.mieCoefficient.value = t.mie; u.mieDirectionalG.value = 0.8;
    const phi = THREE.MathUtils.degToRad(90 - t.elev), theta = THREE.MathUtils.degToRad(t.azim);
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(this.sunDir);
    this.scene.add(sky); this.sky = sky;
    this.track(sky.geometry); this.track(sky.material);

    // environment map from the sky for reflections on armour
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const sky2 = new Sky(); sky2.scale.setScalar(1000);
    Object.assign(sky2.material.uniforms.sunPosition.value, this.sunDir);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[k].value = u[k].value;
    envScene.add(sky2);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.field.ground[1]).multiplyScalar(0.35) }));
    ground.position.y = -1; envScene.add(ground);
    this.env = pmrem.fromScene(envScene, 0.02).texture;
    this.scene.environment = this.env;
    this.scene.environmentIntensity = t.name === 'Overcast' ? 0.8 : 0.55;
    pmrem.dispose(); sky2.geometry.dispose(); sky2.material.dispose(); ground.geometry.dispose(); ground.material.dispose();
    this.track(this.env);

    const fogCol = new THREE.Color(t.fog);
    this.scene.fog = new THREE.FogExp2(fogCol, t.fogD * this.field.fog * 0.55);
    this.scene.background = fogCol;
  }

  buildLights() {
    const t = this.timeDef;
    const hemi = new THREE.HemisphereLight(t.hemiSky, t.hemiGround, t.hemiI);
    this.scene.add(hemi); this.hemi = hemi;
    const sun = new THREE.DirectionalLight(t.sun, t.sunI);
    sun.castShadow = true;
    const s = this.gfx.shadow;
    sun.shadow.mapSize.set(s, s);
    const cam = sun.shadow.camera;
    cam.left = -95; cam.right = 95; cam.top = 95; cam.bottom = -95; cam.near = 1; cam.far = 900;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);
    this.sun = sun;
  }

  /** Keep the shadow frustum centred on what the camera is looking at. */
  followShadow(focus, dist) {
    const extent = THREE.MathUtils.clamp(dist * 0.9, 45, 260);
    const cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - extent) > 4) {
      cam.left = -extent; cam.right = extent; cam.top = extent; cam.bottom = -extent;
      cam.updateProjectionMatrix();
    }
    // snap to texel grid to avoid shimmering
    const texel = (extent * 2) / this.gfx.shadow;
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    const fy = this.heightAt(fx, fz);
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx + this.sunDir.x * 400, fy + this.sunDir.y * 400, fz + this.sunDir.z * 400);
  }

  buildTerrain(low) {
    const f = this.field;
    // inner high-resolution field + outer ring at lower resolution
    const mk = (size, seg) => {
      const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, this.heightAt(p.getX(i), p.getZ(i)));
      g.computeVertexNormals();
      return g;
    };
    const inner = mk((FIELD + 60) * 2, low ? 160 : 380);
    const outer = mk(WORLD * 2, low ? 120 : 220);
    // drop outer triangles covered by the inner patch to avoid z-fighting
    {
      const idx = outer.index.array, pos = outer.attributes.position, keep = [];
      const lim = FIELD + 50;
      for (let k = 0; k < idx.length; k += 3) {
        let cx = 0, cz = 0;
        for (let m = 0; m < 3; m++) { cx += pos.getX(idx[k + m]); cz += pos.getZ(idx[k + m]); }
        cx /= 3; cz /= 3;
        if (Math.abs(cx) < lim && Math.abs(cz) < lim) continue;
        keep.push(idx[k], idx[k + 1], idx[k + 2]);
      }
      outer.setIndex(keep);
    }
    const c = (h) => new THREE.Color(h);
    const uniforms = {
      uG0: { value: c(f.ground[0]) }, uG1: { value: c(f.ground[1]) }, uG2: { value: c(f.ground[2]) },
      uDirt: { value: c(f.dirt) }, uRock: { value: c(f.rock) }, uField: { value: FIELD },
      uScorch: { value: null }, uWet: sharedUniforms.uWet
    };
    this.terrainUniforms = uniforms;
    // scorch / trampling map: battle damage painted at runtime
    const S = 256;
    this.scorchData = new Uint8Array(S * S * 4);
    this.scorchTex = new THREE.DataTexture(this.scorchData, S, S, THREE.RGBAFormat);
    this.scorchTex.magFilter = THREE.LinearFilter; this.scorchTex.minFilter = THREE.LinearFilter;
    this.scorchTex.needsUpdate = true;
    uniforms.uScorch.value = this.scorchTex;
    this.track(this.scorchTex);

    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.4 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWNrm;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vWPos; varying vec3 vWNrm;
          uniform vec3 uG0, uG1, uG2, uDirt, uRock; uniform float uField; uniform sampler2D uScorch; uniform float uWet;
          float th(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float tn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
            return mix(mix(th(i), th(i+vec2(1,0)), f.x), mix(th(i+vec2(0,1)), th(i+vec2(1,1)), f.x), f.y); }
          float tf(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * tn(p); p *= 2.03; a *= .5; } return s; }
        `)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 P = vWPos.xz;
          float n1 = tf(P * 0.018), n2 = tf(P * 0.11 + 7.), n3 = tn(P * 0.9);
          vec3 g = mix(uG0, uG1, smoothstep(.3, .7, n1));
          g = mix(g, uG2, smoothstep(.55, .85, n2) * .7);
          g *= .86 + n3 * .22;
          float dirtM = smoothstep(.62, .78, tf(P * 0.045 + 31.)) * .85;
          vec3 col = mix(g, uDirt * (.85 + n3 * .3), dirtM);
          float slope = 1. - vWNrm.y;
          col = mix(col, uRock * (.8 + n2 * .4), smoothstep(.22, .42, slope + n2 * .08));
          // snow on high peaks
          col = mix(col, vec3(.92, .94, .97), smoothstep(150., 200., vWPos.y + n1 * 40.) * smoothstep(.55, .2, slope));
          vec2 suv = P / (uField * 2.2) + .5;
          if (suv.x > 0. && suv.x < 1. && suv.y > 0. && suv.y < 1.) {
            vec4 sc = texture2D(uScorch, suv);
            col = mix(col, uDirt * .7, sc.r * .75);      // trampled
            col = mix(col, vec3(.06, .05, .045), sc.g * .8); // scorched
            col = mix(col, vec3(.28, .03, .02), sc.b * .55); // blood
          }
          // rain soaks flat ground: darker, and puddles collect in hollows of the noise
          float puddle = smoothstep(.58, .7, tf(P * 0.06 + 91.)) * (1. - smoothstep(.02, .12, slope)) * uWet;
          col *= 1. - uWet * .32 - puddle * .25;
          diffuseColor.rgb = col;
        `)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(.08, .96 - smoothstep(.22,.42,1.-vWNrm.y) * .15 - uWet * .38 - puddle * .45);');
    };
    for (const g of [inner, outer]) {
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true; m.castShadow = g === outer;
      this.scene.add(m);
      this.track(g);
    }
    this.track(mat);
  }

  /** Paint battle damage: kind 0 trample, 1 scorch, 2 blood. */
  paint(x, z, r, kind, amount) {
    const S = 256, half = FIELD * 1.1;
    const cx = ((x + half) / (half * 2)) * S, cz = ((z + half) / (half * 2)) * S;
    const rr = Math.max(1, (r / (half * 2)) * S);
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(S - 1, Math.ceil(cx + rr));
    const z0 = Math.max(0, Math.floor(cz - rr)), z1 = Math.min(S - 1, Math.ceil(cz + rr));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const d = Math.hypot(i - cx, j - cz) / rr;
      if (d > 1) continue;
      const o = (j * S + i) * 4 + kind;
      this.scorchData[o] = Math.min(255, this.scorchData[o] + amount * (1 - d));
    }
    this.scorchDirty = true;
  }

  buildGrass() {
    const f = this.field;
    const count = Math.floor(this.gfx.grass * f.grass);
    if (!count) return;
    // a clump of 3 crossed blades
    const blade = new THREE.PlaneGeometry(0.09, 0.5, 1, 3).translate(0, 0.25, 0);
    {
      const p = blade.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y / 0.55)); }
    }
    const blades = [];
    for (let k = 0; k < 5; k++) {
      const b = blade.clone();
      b.rotateY((k / 5) * Math.PI + Math.random() * 0.3);
      b.rotateZ((Math.random() - 0.5) * 0.4);
      b.translate((Math.random() - 0.5) * 0.25, 0, (Math.random() - 0.5) * 0.25);
      blades.push(b);
    }
    const geo = mergeGeometries(blades);
    blades.forEach(b => b.dispose()); blade.dispose();
    // normals pointing up gives soft, uniform grass lighting
    const n = geo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);

    const offs = new Float32Array(count * 4);
    const R = FIELD * 1.08;
    let k = 0;
    const rng = mulberry(91);
    for (let tries = 0; k < count && tries < count * 3; tries++) {
      const x = (rng() * 2 - 1) * R, z = (rng() * 2 - 1) * R;
      const dens = fbm(x / 60, z / 60, 3, 3);
      if (rng() > dens * 1.6) continue;
      offs[k * 4] = x; offs[k * 4 + 1] = this.heightAt(x, z); offs[k * 4 + 2] = z; offs[k * 4 + 3] = rng();
      k++;
    }
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = geo.index; ig.attributes.position = geo.attributes.position; ig.attributes.normal = geo.attributes.normal; ig.attributes.uv = geo.attributes.uv;
    ig.setAttribute('iOff', new THREE.InstancedBufferAttribute(offs, 4));
    ig.instanceCount = k;
    const c0 = new THREE.Color(f.ground[1]).multiplyScalar(0.8), c1 = new THREE.Color(f.grassTip);
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.3 });
    const scorch = this.terrainUniforms.uScorch;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = sharedUniforms.uTime; sh.uniforms.uWind = sharedUniforms.uWind;
      sh.uniforms.uC0 = { value: c0 }; sh.uniforms.uC1 = { value: c1 };
      sh.uniforms.uScorch = scorch; sh.uniforms.uField = { value: FIELD };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 iOff; uniform float uTime; uniform float uWind; uniform sampler2D uScorch; uniform float uField; varying float vH; varying float vR;`)
        .replace('#include <begin_vertex>', `
          float s = .7 + iOff.w * .8;
          vec2 suv = iOff.xz / (uField * 2.2) + .5;
          vec4 sc = texture2D(uScorch, suv);
          s *= 1. - clamp(sc.r * 1.3 + sc.g, 0., .92);
          float ang = iOff.w * 40.;
          vec3 transformed = position * vec3(1., s, 1.);
          transformed.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * transformed.xz;
          float gust = .45 + uWind * 1.6;
          float w = (sin(uTime * (1.2 + uWind) * 1.3 + iOff.x * .07 + iOff.z * .05) * .5 + sin(uTime * 3.1 + iOff.x * .3) * .2) * gust + uWind * .35;
          transformed.x += w * transformed.y * transformed.y * .5;
          transformed.z += w * transformed.y * transformed.y * .2;
          vH = position.y / .5; vR = iOff.w;
          transformed += iOff.xyz;`)
        .replace('#include <project_vertex>', `vec4 mvPosition = viewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uC0, uC1; varying float vH; varying float vR;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(uC0, uC1, vH * (.6 + vR * .5)) * (.75 + vR * .35);');
    };
    const mesh = new THREE.Mesh(ig, mat);
    mesh.frustumCulled = false; mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.track(ig); this.track(mat); this.track(geo);
  }

  buildTrees() {
    const f = this.field;
    const rng = mulberry(17);
    const kinds = f.treeKind === 'mixed' ? ['broadleaf', 'pine'] : [f.treeKind];
    const total = Math.floor(900 * f.trees * this.gfx.trees);
    if (!total) return;
    const positions = kinds.map(() => []);
    for (let t = 0; t < total * 4 && positions.reduce((s, a) => s + a.length, 0) < total; t++) {
      const r = FIELD * (0.75 + rng() * 1.8), a = rng() * Math.PI * 2;
      let x = Math.cos(a) * r, z = Math.sin(a) * r;
      // clumps
      if (fbm(x / 90, z / 90, 3, 5) < 0.48) continue;
      // keep the central deployment band clear
      if (Math.abs(x) < FIELD * 0.9 && Math.abs(z) < FIELD * 0.6) continue;
      const y = this.heightAt(x, z);
      if (y > 120) continue;
      const k = (rng() * kinds.length) | 0;
      positions[k].push([x, y, z, 0.7 + rng() * 0.7, rng() * 6.28]);
    }
    kinds.forEach((kind, ki) => {
      const geo = treeGeometry(kind, f);
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = sharedUniforms.uTime; sh.uniforms.uWind = sharedUniforms.uWind;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;')
          .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
            float sway = max(0., position.y - 2.) * (.006 + uWind * .03);
            vec4 ip = instanceMatrix[3];
            transformed.x += sin(uTime * 1.1 + ip.x * .05) * sway; transformed.z += cos(uTime * .9 + ip.z * .05) * sway;`);
      };
      const list = positions[ki];
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      list.forEach(([x, y, z, sc, rot], i) => {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rot); s.setScalar(sc);
        m.compose(new THREE.Vector3(x, y - 0.3, z), q, s);
        mesh.setMatrixAt(i, m);
      });
      mesh.count = list.length;
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
      this.track(geo); this.track(mat);
    });
  }

  buildRocks() {
    const f = this.field;
    const n = Math.floor(260 * f.rocks);
    if (!n) return;
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const k = 0.75 + fbm(v.x * 2 + 3, v.z * 2 + v.y, 2, 4) * 0.6;
      p.setXYZ(i, v.x * k, v.y * k * 0.7, v.z * k);
    }
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: f.rock, roughness: 0.92, flatShading: true });
    const mesh = new THREE.InstancedMesh(g, mat, n);
    const rng = mulberry(5);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const inField = rng() < 0.35;
      const R = inField ? FIELD : FIELD * (1 + rng() * 1.5);
      let x = (rng() * 2 - 1) * R, z = (rng() * 2 - 1) * R;
      if (inField && Math.abs(z) < 120) z = Math.sign(z || 1) * (120 + rng() * 150);
      const sc = inField ? 0.3 + rng() * 0.9 : 1 + rng() * 4;
      q.setFromEuler(new THREE.Euler(rng() * 0.4, rng() * 6.28, rng() * 0.4));
      s.set(sc * (0.8 + rng() * 0.6), sc, sc * (0.8 + rng() * 0.6));
      m.compose(new THREE.Vector3(x, this.heightAt(x, z) - sc * 0.15, z), q, s);
      mesh.setMatrixAt(i, m);
    }
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.scene.add(mesh);
    this.track(g); this.track(mat);
  }

  buildComposer() {
    const r = this.renderer, gfx = this.gfx;
    const w = window.innerWidth, h = window.innerHeight;
    r.setPixelRatio(Math.min(window.devicePixelRatio * gfx.pixelRatio, 2));
    const pr = r.getPixelRatio();
    const target = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: gfx.msaa });
    const comp = new EffectComposer(r, target);
    comp.setPixelRatio(pr);
    comp.setSize(w, h);
    comp.addPass(new RenderPass(this.scene, this.camera));
    if (gfx.ao) {
      const ao = new GTAOPass(this.scene, this.camera, w, h);
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1 });
      ao.blendIntensity = 0.85;
      comp.addPass(ao);
      this.ao = ao;
    }
    if (gfx.bloom) {
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.55, 0.92);
      comp.addPass(bloom);
    }
    this.vignette = new ShaderPass(VignetteShader);
    comp.addPass(this.vignette);
    comp.addPass(new OutputPass());
    this.composer = comp;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
  }

  render(time) {
    sharedUniforms.uTime.value = time;
    this.vignette.uniforms.uTime.value = time % 10;
    if (this.scorchDirty) { this.scorchTex.needsUpdate = true; this.scorchDirty = false; }
    this.composer.render();
  }

  dispose() {
    this.scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
    for (const d of this.disposables) d.dispose?.();
    this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose();
    for (const p of this.composer.passes) p.dispose?.();
    this.scene.clear();
  }
}

function treeGeometry(kind, field) {
  const parts = [];
  const add = (g, color, jitter = 0.08) => {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color(color);
    for (let i = 0; i < n; i += 3) {
      const j = 1 - jitter + Math.random() * jitter * 2;
      for (let m = 0; m < 3; m++) col.set([c.r * j, c.g * j, c.b * j], (i + m) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  };
  const blob = (r, detail, x, y, z, sy = 1, color) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const k = 0.8 + Math.random() * 0.35;
      p.setXYZ(i, v.x * k, v.y * k * sy, v.z * k);
    }
    g.translate(x, y, z);
    add(g, color, 0.15);
  };
  const bark = '#4b3a2a';
  if (kind === 'pine') {
    add(new THREE.CylinderGeometry(0.18, 0.32, 9, 7).translate(0, 4.5, 0), bark);
    for (let i = 0; i < 5; i++) {
      const y = 3 + i * 1.6, r = 2.6 - i * 0.45;
      add(new THREE.ConeGeometry(r, 3.2, 9).translate(0, y + 1.2, 0), i % 2 ? '#26412a' : '#2d4a2f', 0.18);
    }
  } else if (kind === 'acacia') {
    add(new THREE.CylinderGeometry(0.16, 0.28, 4.6, 6).translate(0, 2.3, 0), '#5b4532');
    add(new THREE.CylinderGeometry(0.09, 0.13, 2.4, 5).rotateZ(0.7).translate(0.8, 4.6, 0), '#5b4532');
    add(new THREE.CylinderGeometry(0.09, 0.13, 2.4, 5).rotateZ(-0.7).translate(-0.8, 4.6, 0), '#5b4532');
    for (const [x, z] of [[1.6, 0.3], [-1.5, -0.3], [0, 0.4], [0.3, -1.2]]) blob(1.7, 1, x, 5.6, z, 0.32, '#5f6c2e');
  } else if (kind === 'olive') {
    add(new THREE.CylinderGeometry(0.22, 0.4, 2.4, 6).rotateZ(0.12).translate(0, 1.2, 0), '#5d4c3a');
    for (const [x, y, z] of [[0, 3.1, 0], [1.1, 2.7, 0.4], [-1.0, 2.8, -0.3], [0.2, 2.6, 1.1]]) blob(1.3, 1, x, y, z, 0.75, '#6a7550');
  } else {
    add(new THREE.CylinderGeometry(0.22, 0.4, 5.5, 7).translate(0, 2.75, 0), bark);
    add(new THREE.CylinderGeometry(0.1, 0.16, 2.6, 5).rotateZ(0.8).translate(0.9, 4.3, 0), bark);
    for (const [x, y, z, r] of [[0, 7, 0, 2.6], [1.6, 6, 0.6, 1.9], [-1.5, 6.2, -0.5, 2], [0.4, 5.6, -1.6, 1.8], [-0.5, 5.8, 1.6, 1.8]]) blob(r, 1, x, y, z, 0.85, '#3a5a26');
  }
  const g = mergeGeometries(parts);
  parts.forEach(p => p.dispose());
  g.computeVertexNormals();
  return g;
}
