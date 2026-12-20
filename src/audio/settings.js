// Audio settings: master, music and effects volume plus a mute switch,
// kept in localStorage. Pure helpers so they can be tested.

const KEY = 'warhost.audio';
const OLD_MUTE_KEY = 'warhost.muted';

export const AUDIO_DEFAULTS = Object.freeze({ master: 0.8, music: 0.55, sfx: 0.85, muted: false });

const clamp01 = (v, d) => (Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : d);

/** Fill in and clamp any settings object (bad or missing values fall back to defaults). */
export function sanitizeAudio(s = {}) {
  const o = s && typeof s === 'object' ? s : {};
  return {
    master: clamp01(o.master, AUDIO_DEFAULTS.master),
    music: clamp01(o.music, AUDIO_DEFAULTS.music),
    sfx: clamp01(o.sfx, AUDIO_DEFAULTS.sfx),
    muted: o.muted === true
  };
}

function store() { try { return globalThis.localStorage ?? null; } catch { return null; } }

export function loadAudioSettings(storage = store()) {
  if (!storage) return sanitizeAudio();
  let raw = null;
  try { raw = JSON.parse(storage.getItem(KEY) || 'null'); } catch { raw = null; }
  const s = sanitizeAudio(raw ?? {});
  // carry over the older weather-only mute switch
  if (!raw && storage.getItem(OLD_MUTE_KEY) === '1') s.muted = true;
  return s;
}

export function saveAudioSettings(s, storage = store()) {
  const clean = sanitizeAudio(s);
  try { storage?.setItem(KEY, JSON.stringify(clean)); } catch { /* storage off */ }
  return clean;
}

export function isMuted(storage = store()) { return loadAudioSettings(storage).muted; }

/** Effective gains for each bus after master and mute. */
export function busGains(s) {
  const c = sanitizeAudio(s);
  const m = c.muted ? 0 : c.master;
  return { master: m, music: c.music, sfx: c.sfx };
}
