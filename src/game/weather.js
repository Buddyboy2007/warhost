// Weather: presets and the schedule for "changing" weather. Pure and
// deterministic (seeded), so a rematch replays the same sky. The renderer
// eases towards the state returned here, so changes roll in gradually.

import { mulberry32 } from './sim.js';

// cloud: sky cover 0..1, rain: 0..1, storm: lightning and darkness 0..1,
// wind: 0..1, clarity: how far you can see (1 = crystal clear)
export const WEATHERS = {
  clear: { name: 'Clear', cloud: 0.12, rain: 0, storm: 0, wind: 0.25, clarity: 1 },
  cloudy: { name: 'Cloudy', cloud: 0.68, rain: 0, storm: 0, wind: 0.5, clarity: 0.8 },
  rain: { name: 'Rain', cloud: 0.92, rain: 0.65, storm: 0, wind: 0.65, clarity: 0.5 },
  storm: { name: 'Thunderstorm', cloud: 1, rain: 1, storm: 1, wind: 1, clarity: 0.35 },
  changing: { name: 'Changing' }
};

export const FIXED_WEATHERS = ['clear', 'cloudy', 'rain', 'storm'];

// "changing" walks between neighbouring kinds (clear <-> cloudy <-> rain <-> storm),
// so a storm builds through cloud and rain rather than appearing from nothing.
const SCHEDULE_SPAN = 4 * 3600;
const cache = new Map();

export function weatherSchedule(seed = 1) {
  if (cache.has(seed)) return cache.get(seed);
  const rnd = mulberry32((seed * 2654435761) >>> 0 ^ 0x5eed);
  const list = [];
  let k = rnd() < 0.6 ? 0 : 1, t = 0;
  while (t < SCHEDULE_SPAN) {
    const kind = FIXED_WEATHERS[k];
    // storms pass faster than clear spells
    const dur = (kind === 'storm' ? 35 : kind === 'rain' ? 50 : 60) + rnd() * 60;
    list.push({ kind, start: t, end: t + dur });
    t += dur;
    const r = rnd();
    if (k === 0) k = 1;
    else if (k === 3) k = 2;
    else k = r < 0.45 ? k - 1 : k + 1;
  }
  cache.set(seed, list);
  return list;
}

/** Weather kind in force at battle time t (seconds) for a setup's weather choice. */
export function weatherKindAt(choice, t, seed = 1) {
  if (choice !== 'changing') return FIXED_WEATHERS.includes(choice) ? choice : 'clear';
  const list = weatherSchedule(seed);
  const tt = ((t % SCHEDULE_SPAN) + SCHEDULE_SPAN) % SCHEDULE_SPAN;
  let lo = 0, hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid].start <= tt) lo = mid; else hi = mid - 1;
  }
  return list[lo].kind;
}

export function weatherParams(kind) {
  const w = WEATHERS[FIXED_WEATHERS.includes(kind) ? kind : 'clear'];
  return { cloud: w.cloud, rain: w.rain, storm: w.storm, wind: w.wind, clarity: w.clarity };
}

/** Move state towards target: exponential ease with time constant tau seconds. */
export function easeWeather(state, target, dt, tau = 12) {
  const k = 1 - Math.exp(-Math.max(0, dt) / tau);
  for (const key of Object.keys(target)) state[key] += (target[key] - state[key]) * k;
  return state;
}
