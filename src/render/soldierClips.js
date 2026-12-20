// Animation clips of the rigged near-camera soldier and the mapping from a
// soldier's simulation state to (clip, normalised time). Shared by the
// offline bake (scripts/bake-models.mjs) and the renderer, and pure so it is
// unit-tested.

// Clips baked from the Universal Animation Library (CC0). key -> source clip.
export const CLIP_SPEC = [
  { key: 'idle', src: 'Idle_Loop', loop: true },
  { key: 'guard', src: 'Sword_Idle', loop: true },
  { key: 'walk', src: 'Walk_Loop', loop: true },
  { key: 'jog', src: 'Jog_Fwd_Loop', loop: true },
  { key: 'run', src: 'Sprint_Loop', loop: true },
  { key: 'swing', src: 'Sword_Attack', loop: false },
  { key: 'thrust', src: 'Punch_Jab', loop: false },
  { key: 'aim', src: 'Spell_Simple_Idle_Loop', loop: true },
  { key: 'shoot', src: 'Spell_Simple_Shoot', loop: false },
  { key: 'xbowIdle', src: 'Pistol_Idle_Loop', loop: true },
  { key: 'xbowShoot', src: 'Pistol_Shoot', loop: false },
  { key: 'death', src: 'Death01', loop: false }
];

// vertex region codes written by the bake; the renderer tints by region
export const REGION = { TUNIC: 1, SLEEVE: 2, LEGS: 3, FEET: 4, SKIN: 5, EYES: 6, PROP: 7 };

// sim states (mirrors src/game/sim.js; kept literal so the bake needs no sim import)
const DEAD = 1;

// attack type -> [strike clip, ready clip, window of the strike clip used]
export const ATTACK_CLIPS = {
  swing: { strike: 'swing', ready: 'guard', from: 0.1, to: 0.75 },
  thrust: { strike: 'thrust', ready: 'guard', from: 0.0, to: 1.0 },
  bow: { strike: 'shoot', ready: 'aim', from: 0.0, to: 1.0 },
  crossbow: { strike: 'xbowShoot', ready: 'xbowIdle', from: 0.0, to: 1.0 }
};

const TAU = Math.PI * 2;
// clip cycles per sim stride radian / (1 / 2pi)
export const STRIDE = { walk: 0.85, jog: 0.75, run: 0.62 };
const fract = (x) => x - Math.floor(x);

/**
 * Pick the clip for one soldier.
 * s: { state, speed (0..1 of run speed), phase (radians of stride),
 *      atkT (0..1, 1 = not attacking), deathT (0..1), engaged (bool), attack }
 * time: seconds (for idle loops), seed: 0..1 per soldier
 * Returns { clip, t } with t in 0..1 of the clip.
 */
export function clipFor(s, time, seed = 0) {
  if (s.state === DEAD) return { clip: 'death', t: Math.min(1, Math.max(0, s.deathT)) };
  const a = ATTACK_CLIPS[s.attack] || ATTACK_CLIPS.swing;
  if (s.atkT < 1) return { clip: a.strike, t: a.from + (a.to - a.from) * Math.max(0, s.atkT) };
  if (s.speed > 0.08) {
    // the sim's stride phase runs faster than the baked jog/sprint cycles,
    // so those are scaled to keep the feet roughly planted
    if (s.speed > 0.8) return { clip: 'run', t: fract(s.phase * STRIDE.run / TAU) };
    if (s.speed > 0.45) return { clip: 'jog', t: fract(s.phase * STRIDE.jog / TAU) };
    return { clip: 'walk', t: fract(s.phase * STRIDE.walk / TAU) };
  }
  const ready = s.engaged ? a.ready : 'idle';
  return { clip: ready, t: fract(time / (ready === 'idle' ? 2.5 : 1.67) + seed) };
}
