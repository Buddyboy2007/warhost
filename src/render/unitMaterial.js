// Instanced soldier material: MeshStandardMaterial plus a vertex rig that
// animates legs, arms, horse gaits, attacks and deaths on the GPU. The same
// rig is injected into the shadow depth material so shadows move too.

import * as THREE from 'three';

// uWind 0..1 drives grass and tree sway; uWet 0..1 darkens and glosses the ground in rain
export const sharedUniforms = { uTime: { value: 0 }, uWind: { value: 0.3 }, uWet: { value: 0 } };

const HEADER = /* glsl */`
attribute float aPart;
attribute vec3 aMat;
attribute vec4 iAnim;   // phase, gait(0..1), attack(0..1, 1 = idle), death(-1..1)
attribute vec3 iCloth;  // per soldier cloth tint
attribute vec4 iVar;    // skin rgb, horse coat selector
attribute vec4 iHair;   // hair rgb, face mask (1 moustache, 2 beard, 4 paint)
uniform float uTime;
uniform float uKind;    // 0 infantry, 1 mounted, 2 cannon
uniform float uAtkMode; // 0 swing, 1 thrust, 2 bow, 3 crossbow, 4 cannon
uniform vec3 uShR;
uniform vec3 uShL;
uniform float uHipY;
varying vec2 vMat;
mat3 rX(float a){ float c = cos(a), s = sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 rZ(float a){ float c = cos(a), s = sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }
void rotAbout(inout vec3 p, inout vec3 n, vec3 piv, mat3 R){ p = R * (p - piv) + piv; n = R * n; }
float hasBit(float mask, float bit){ return mod(floor(mask / bit + 0.001), 2.0); }
vec3 animate(vec3 p, inout vec3 n){
  // moustache, beard and face paint are switched per soldier: hidden ones
  // collapse into the head, where they draw nothing
  if (aMat.z > 4.5) {
    float bit = aMat.z < 5.5 ? 1.0 : (aMat.z < 6.5 ? 2.0 : 4.0);
    if (hasBit(floor(iHair.w + 0.5), bit) < 0.5) p = vec3(0., 1.6, 0.);
  }
  float ph = iAnim.x, gait = iAnim.y, atk = iAnim.z, dth = iAnim.w;
  float part = aPart;
  float moving = clamp(gait * 3.0, 0., 1.);
  float breathe = sin(uTime * 1.9 + iVar.w * 31.0);
  if (uKind < 0.5) {
    if (part > 0.5 && part < 2.5) {
      float sgn = part < 1.5 ? 1.0 : -1.0;
      rotAbout(p, n, vec3(0., uHipY, 0.), rX(sin(ph) * sgn * mix(0.45, 0.75, clamp(gait * 1.5 - 0.3, 0., 1.)) * moving));
    } else {
      p.y += abs(cos(ph)) * 0.035 * moving;
      // lean forward when running
      if (part < 4.5) rotAbout(p, n, vec3(0., uHipY, 0.), rX(gait * 0.18));
    }
  }
  if (part > 2.5 && part < 3.5) {
    float s = clamp(atk, 0., 1.);
    if (uAtkMode < 0.5) {
      float a = s < 0.3 ? 2.3 * smoothstep(0., 0.3, s)
              : (s < 0.55 ? mix(2.3, -0.75, smoothstep(0.3, 0.55, s)) : mix(-0.75, 0., smoothstep(0.55, 1., s)));
      a += sin(ph) * 0.12 * moving + breathe * 0.03;
      rotAbout(p, n, uShR, rX(a));
    } else if (uAtkMode < 1.5) {
      float t = s < 0.35 ? -0.28 * smoothstep(0., 0.35, s)
              : (s < 0.55 ? mix(-0.28, 0.65, smoothstep(0.35, 0.55, s)) : mix(0.65, 0., smoothstep(0.55, 1., s)));
      p += vec3(0., 0.25, 0.95) * t;
      p.y += breathe * 0.01;
    } else if (uAtkMode < 2.5) {
      float pull = smoothstep(0.15, 0.9, s);
      p.z -= pull * 0.2;
      p.y += breathe * 0.006;
    } else if (uAtkMode < 3.5) {
      rotAbout(p, n, uShR, rX(-0.18 * (1. - smoothstep(0., 0.25, s))));
    } else {
      p.z -= 0.55 * (1. - smoothstep(0., 0.7, s)) * step(0.001, 1. - s);
    }
  }
  if (part > 3.5 && part < 4.5 && uAtkMode < 1.5) {
    // shield arm: brace forward a little during combat
    float guard = 1. - smoothstep(0.6, 1.0, atk);
    rotAbout(p, n, uShL, rX(-0.25 * guard + breathe * 0.02));
  }
  if (uKind > 0.5 && uKind < 1.5) {
    if (part > 4.5) {
      float idx = part - 5.0;
      float gal = smoothstep(0.3, 0.6, gait);
      float walkOff = idx < 0.5 ? 0.0 : (idx < 1.5 ? 0.5 : (idx < 2.5 ? 0.75 : 0.25));
      float galOff = idx < 0.5 ? 0.0 : (idx < 1.5 ? 0.12 : (idx < 2.5 ? 0.55 : 0.68));
      float o = mix(walkOff, galOff, gal) * 6.2832;
      float amp = mix(0.32, 0.8, gal) * moving;
      float front = idx < 1.5 ? 1.0 : 0.0;
      vec3 piv = vec3(0., 1.24, front > 0.5 ? 0.52 : -0.62);
      float sw = sin(ph + o);
      rotAbout(p, n, piv, rX(sw * amp));
      // fold the lower leg on the forward swing
      float knee = max(0., -cos(ph + o)) * amp * 0.9;
      if (p.y < 0.62) rotAbout(p, n, vec3(0., 0.62, piv.z), rX(front > 0.5 ? -knee : knee));
    } else {
      float gal = smoothstep(0.3, 0.6, gait);
      p.y += sin(ph * 2.0) * mix(0.02, 0.07, gal) * moving;
      rotAbout(p, n, vec3(0., 1.3, 0.), rX(sin(ph) * 0.06 * gal * moving));
    }
  }
  if (abs(dth) > 0.0005) {
    float d = abs(dth);
    float e = d * d * (3. - 2. * d);
    float sg = sign(dth);
    if (uKind < 0.5) { rotAbout(p, n, vec3(0.), rX(sg * e * 1.52)); p.y += 0.1 * e; }
    else if (uKind < 1.5) { rotAbout(p, n, vec3(0.), rZ(sg * e * 1.42)); p.y += 0.26 * e; }
    else { rotAbout(p, n, vec3(0.), rZ(sg * e * 0.3)); p.y -= 0.15 * e; }
  }
  return p;
}
`;

const COLOR = /* glsl */`
#include <color_vertex>
vMat = aMat.xy;
if (aMat.z > 0.5 && aMat.z < 1.5) vColor.rgb *= iCloth;
else if (aMat.z > 1.5 && aMat.z < 2.5) vColor.rgb *= iVar.rgb;
else if (aMat.z > 2.5 && aMat.z < 3.5) {
  vec3 c0 = vec3(0.20, 0.09, 0.04), c1 = vec3(0.07, 0.04, 0.025), c2 = vec3(0.36, 0.22, 0.11), c3 = vec3(0.52, 0.5, 0.47);
  float w = iVar.w * 3.0;
  vColor.rgb *= w < 1. ? mix(c0, c1, w) : (w < 2. ? mix(c1, c2, w - 1.) : mix(c2, c3, w - 2.));
}
else if (aMat.z > 3.5 && aMat.z < 6.5) vColor.rgb *= iHair.rgb;
`;

export function makeUnitMaterial(rig, atkMode) {
  const uniforms = {
    uTime: sharedUniforms.uTime,
    uKind: { value: rig.kind },
    uAtkMode: { value: atkMode },
    uShR: { value: new THREE.Vector3(...rig.shR) },
    uShL: { value: new THREE.Vector3(...rig.shL) },
    uHipY: { value: rig.hipY }
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 1.0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEADER)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normal);\nvec3 animPos = animate(position, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = animPos;')
      .replace('#include <color_vertex>', COLOR);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMat;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.x;');
  };
  mat.customProgramCacheKey = () => 'warhost-unit';

  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEADER)
      .replace('#include <begin_vertex>', 'vec3 dn = vec3(0., 1., 0.);\nvec3 transformed = animate(position, dn);');
  };
  depth.customProgramCacheKey = () => 'warhost-unit-depth';
  return { mat, depth, uniforms };
}
