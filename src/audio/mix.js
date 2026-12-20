// Spatial mixing for battle sound: distance falloff, stereo position and
// voice limiting, so ten thousand soldiers make a battle, not white noise.

/** Volume for a sound `d` metres away: full inside ref, inverse falloff, silent past max. */
export function distanceGain(d, ref = 14, max = 700) {
  if (!(d >= 0)) return 0;
  if (d >= max) return 0;
  const inv = ref / Math.max(ref, d);
  const edge = d < max * 0.6 ? 1 : 1 - (d - max * 0.6) / (max * 0.4);
  return inv * edge;
}

/** Stereo pan -1..1 from a listener (position, right vector) to a point, softened near the centre. */
export function panFor(lx, lz, rx, rz, x, z) {
  const dx = x - lx, dz = z - lz;
  const d = Math.hypot(dx, dz);
  if (d < 1e-3) return 0;
  const p = (dx * rx + dz * rz) / d;
  return Math.max(-1, Math.min(1, p * 0.85));
}

/** Low-pass cutoff for distance: far sounds lose their top end. */
export function distanceCutoff(d) {
  return Math.max(700, 18000 * Math.exp(-Math.max(0, d) / 180));
}

/**
 * Pick which events of one frame get their own voice.
 * events: [{ t, x, y, z, ... }], listener at (lx, ly, lz); returns { picks: [{ e, d, g }], counts: { type: n } }.
 * At most perType[t] voices per type (loudest first) and `total` overall.
 */
export function selectEvents(events, lx, ly, lz, perType, total = 12) {
  const counts = {};
  const byType = {};
  for (const e of events) {
    counts[e.t] = (counts[e.t] || 0) + 1;
    if (!(e.t in perType) || e.x === undefined) continue;
    const d = Math.hypot(e.x - lx, (e.y ?? ly) - ly, e.z - lz);
    const g = distanceGain(d);
    if (g <= 0.002) continue;
    (byType[e.t] ||= []).push({ e, d, g });
  }
  let picks = [];
  for (const t in byType) {
    byType[t].sort((a, b) => b.g - a.g);
    picks.push(...byType[t].slice(0, perType[t]));
  }
  picks.sort((a, b) => b.g - a.g);
  if (picks.length > total) picks = picks.slice(0, total);
  return { picks, counts };
}

/** Per-type cooldown so the same sound cannot machine-gun every frame. */
export class RateLimiter {
  constructor(minGap) { this.minGap = minGap; this.last = {}; }
  allow(type, now) {
    const gap = this.minGap[type] ?? 0;
    if (now - (this.last[type] ?? -1e9) < gap) return false;
    this.last[type] = now;
    return true;
  }
}
