// Skeleton and clip sampling for the offline bake. Produces, for one pose,
// the 65 skinning matrices (jointWorld * inverseBind, in mesh space) packed as
// the top three rows of each 4x4 matrix: 12 floats per bone.
import * as THREE from 'three';

export function buildSkeleton(gltf) {
  const { json, accessor } = gltf;
  const skin = json.skins[0];
  const names = skin.joints.map(i => json.nodes[i].name);
  const objs = json.nodes.map(n => {
    const o = new THREE.Object3D();
    o.name = n.name || '';
    if (n.matrix) new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  json.nodes.forEach((n, i) => (n.children || []).forEach(c => objs[i].add(objs[c])));
  const rest = objs.map(o => ({ p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }));
  const ib = accessor(skin.inverseBindMatrices).array;
  const invBind = names.map((_, j) => new THREE.Matrix4().fromArray(ib, j * 16));
  const joints = skin.joints.map(i => objs[i]);
  const roots = objs.filter(o => !o.parent);
  // the skinned mesh node: assume one per file, identity in these exports
  const meshNode = json.nodes.findIndex(n => n.mesh !== undefined && n.skin !== undefined);
  return { names, objs, joints, rest, invBind, roots, meshNode };
}

export function resetPose(sk) {
  sk.objs.forEach((o, i) => { o.position.copy(sk.rest[i].p); o.quaternion.copy(sk.rest[i].q); o.scale.copy(sk.rest[i].s); });
}

// tracks: Map(boneName -> { translation?, rotation?, scale? } each { times, values, interp })
export function readClips(gltf) {
  const { json, accessor } = gltf;
  const out = new Map();
  for (const a of json.animations || []) {
    const tracks = new Map();
    let dur = 0;
    for (const c of a.channels) {
      const s = a.samplers[c.sampler];
      const times = accessor(s.input).array, values = accessor(s.output).array;
      dur = Math.max(dur, times[times.length - 1]);
      const name = json.nodes[c.target.node].name;
      if (!tracks.has(name)) tracks.set(name, {});
      tracks.get(name)[c.target.path] = { times, values, interp: s.interpolation || 'LINEAR' };
    }
    out.set(a.name, { name: a.name, duration: dur, tracks });
  }
  return out;
}

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
function sampleTrack(tr, t, size, target) {
  const { times, values, interp } = tr;
  const n = times.length;
  if (t <= times[0] || n === 1) return target.fromArray(values, 0);
  if (t >= times[n - 1]) return target.fromArray(values, (n - 1) * size);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m; else hi = m; }
  if (interp === 'STEP') return target.fromArray(values, lo * size);
  const k = (t - times[lo]) / (times[hi] - times[lo]);
  if (size === 4) { _qa.fromArray(values, lo * 4); _qb.fromArray(values, hi * 4); return target.copy(_qa.slerp(_qb, k)); }
  for (let c = 0; c < size; c++) target.setComponent(c, values[lo * size + c] * (1 - k) + values[hi * size + c] * k);
  return target;
}

const _m = new THREE.Matrix4();
// pose the skeleton with clip at time t (null clip = bind pose), return Float32Array(bones*12)
export function poseMatrices(sk, clip, t, out = new Float32Array(sk.joints.length * 12)) {
  resetPose(sk);
  if (clip) {
    for (const o of sk.objs) {
      const tr = clip.tracks.get(o.name);
      if (!tr) continue;
      if (tr.rotation) sampleTrack(tr.rotation, t, 4, o.quaternion);
      if (tr.translation) sampleTrack(tr.translation, t, 3, o.position);
      if (tr.scale) sampleTrack(tr.scale, t, 3, o.scale);
    }
  }
  for (const r of sk.roots) r.updateMatrixWorld(true);
  const meshInv = sk.meshNode >= 0 ? sk.objs[sk.meshNode].matrixWorld.clone().invert() : new THREE.Matrix4();
  sk.joints.forEach((j, b) => {
    _m.multiplyMatrices(meshInv, j.matrixWorld).multiply(sk.invBind[b]);
    const e = _m.elements; // column-major
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[b * 12 + r * 4 + c] = e[c * 4 + r];
  });
  return out;
}

// bind-pose world matrix of every bone in mesh space (inverse of inverseBind)
export function bindMatrices(sk) {
  return sk.invBind.map(m => m.clone().invert());
}

/**
 * Bake clips to one frame table. spec: [{ key, src, loop }], fps.
 * Loops drop their last frame so playback wraps seamlessly.
 */
export function bakeClips(sk, clips, spec, fps = 30) {
  const meta = {};
  const frames = [];
  let row = 0;
  for (const s of spec) {
    const clip = clips.get(s.src);
    if (!clip) throw new Error(`missing clip ${s.src}`);
    const n = s.loop ? Math.max(1, Math.round(clip.duration * fps)) : Math.round(clip.duration * fps) + 1;
    for (let f = 0; f < n; f++) frames.push(poseMatrices(sk, clip, s.loop ? (f / n) * clip.duration : Math.min(clip.duration, f / fps)));
    meta[s.key] = { start: row, frames: n, duration: clip.duration, loop: !!s.loop, src: s.src };
    row += n;
  }
  const bones = sk.joints.length;
  const data = new Float32Array(row * bones * 12);
  frames.forEach((f, i) => data.set(f, i * bones * 12));
  return { meta, data, rows: row, bones };
}
