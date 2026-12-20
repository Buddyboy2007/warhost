// Minimal glTF 2.0 reader for the offline model bake: JSON + external or
// embedded (.glb) buffers into typed arrays. No textures are decoded here.
import fs from 'node:fs';
import path from 'node:path';

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGltf(file) {
  let json, bin = null;
  const raw = fs.readFileSync(file);
  if (raw.readUInt32LE(0) === 0x46546c67) {
    let o = 12;
    while (o < raw.length) {
      const len = raw.readUInt32LE(o), type = raw.readUInt32LE(o + 4);
      const chunk = raw.subarray(o + 8, o + 8 + len);
      if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
      else if (type === 0x004e4942) bin = chunk;
      o += 8 + len;
    }
  } else json = JSON.parse(raw.toString('utf8'));
  const dir = path.dirname(file);
  const buffers = (json.buffers || []).map(b => b.uri ? fs.readFileSync(path.join(dir, decodeURIComponent(b.uri))) : bin);
  const cache = new Map();
  const accessor = (i) => {
    if (cache.has(i)) return cache.get(i);
    const a = json.accessors[i];
    const T = COMP[a.componentType], n = SIZE[a.type];
    const bv = json.bufferViews[a.bufferView];
    const buf = buffers[bv.buffer];
    const off = buf.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
    const out = new T(a.count * n);
    const dv = new DataView(buf.buffer);
    const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[get](off + k * stride + c * T.BYTES_PER_ELEMENT, true);
    let res = out;
    if (a.normalized) { const max = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType]; res = Float32Array.from(out, v => Math.max(v / max, -1)); }
    const r = { array: res, itemSize: n, count: a.count };
    cache.set(i, r);
    return r;
  };
  return { json, accessor, dir };
}
