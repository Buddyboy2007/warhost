// Pure terrain height function shared by the simulation and the renderer.
// The battlefield is the square |x|,|z| < FIELD; outside it the land rises
// into hills and mountains to frame the view.

export const FIELD = 320;      // half-size of the playable area (m)
export const WORLD = 1400;     // half-size of the rendered terrain (m)

function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t) { return t * t * (3 - 2 * t); }

export function valueNoise(x, y, seed = 1) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  const u = smooth(xf), v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, y, oct = 5, seed = 1) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += amp * valueNoise(x * f, y * f, seed + i * 17);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return s / norm;
}

/** Make a height function for a battlefield definition. */
export function makeHeight(field, seed = 7) {
  const hills = field.hills, mountains = field.mountains;
  return function height(x, z) {
    // gentle rolling ground inside the field
    let h = (fbm(x / 140, z / 140, 4, seed) - 0.5) * hills * 2;
    h += (fbm(x / 35, z / 35, 3, seed + 5) - 0.5) * hills * 0.18;
    // keep the central deployment band calmer
    // rising frame outside the field
    const r = Math.max(Math.abs(x), Math.abs(z));
    if (r > FIELD * 0.85) {
      const t = Math.min(1, (r - FIELD * 0.85) / (WORLD * 0.75));
      const ridge = fbm(x / 260, z / 260, 5, seed + 11);
      h += Math.pow(t, 1.6) * mountains * (0.5 + ridge);
    }
    return h;
  };
}

/** Cache a height function on a 2 m grid over the battlefield for fast lookups. */
export function makeHeightSampler(fn, step = 2) {
  const half = FIELD + 100;
  const n = Math.ceil((half * 2) / step) + 1;
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = fn(-half + i * step, -half + j * step);
  const sample = (x, z) => {
    const fx = (x + half) / step, fz = (z + half) / step;
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return fn(x, z);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const a = data[j * n + i], b = data[j * n + i + 1], c = data[(j + 1) * n + i], d = data[(j + 1) * n + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  sample.raw = fn;
  return sample;
}
