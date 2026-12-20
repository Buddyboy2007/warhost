// Battle sound: turns simulation events into positioned one-shots (clashes,
// shield knocks, bows, crossbows, cannon, death cries, war cries, horns) and
// keeps three ambient beds (melee din, galloping horses, marching feet)
// following what is happening near the camera.

import * as THREE from 'three';
import { ALIVE, BOLT, BALL } from '../game/sim.js';
import { UNIT_TYPES, UNIT_ORDER } from '../data/units.js';
import * as S from './synth.js';
import { selectEvents, panFor, distanceCutoff, distanceGain, RateLimiter } from './mix.js';
import { easeIntensity } from './theory.js';

const VARIANTS = 6;
const MOUNTED = UNIT_ORDER.map(t => !!UNIT_TYPES[t].mounted);

// voices per frame for each kind of sound
const PER_TYPE = { clash: 3, flesh: 2, block: 2, arrow: 2, bolt: 2, cannon: 2, impact: 2, thud: 1, death: 2, charge: 1 };
const MIN_GAP = { clash: 0.03, flesh: 0.06, block: 0.05, arrow: 0.05, bolt: 0.05, death: 0.12, charge: 2.2, volley: 0.7, thud: 0.08 };

const _right = new THREE.Vector3();

export class BattleAudio {
  constructor(engine, B) {
    this.e = engine; this.B = B;
    this.intensity = 0;
    this.limit = new RateLimiter(MIN_GAP);
    this.din = 0; this.mapped = [];
    if (!engine.ok) return;
    const buf = (k, f) => engine.buffer(k, f);
    const vars = (name, f) => Array.from({ length: VARIANTS }, (_, i) => buf(`${name}${i}`, (sr) => f(sr, 101 + i * 17)));
    this.snd = {
      clash: vars('clash', S.clash),
      flesh: vars('flesh', S.flesh),
      block: vars('block', S.shieldBlock),
      arrow: vars('bow', S.bowShot),
      bolt: vars('xbow', S.crossbowShot),
      cannon: [0, 1, 2].map(i => buf(`cannon${i}`, (sr) => S.cannonShot(sr, 300 + i))),
      impact: [0, 1, 2].map(i => buf(`impactBig${i}`, (sr) => S.earthImpact(sr, 400 + i, true))),
      thud: [0, 1, 2, 3].map(i => buf(`impactSmall${i}`, (sr) => S.earthImpact(sr, 450 + i, false))),
      death: vars('death', S.deathCry),
      charge: [0, 1, 2].map(i => buf(`warcry${i}`, (sr) => S.warCry(sr, 500 + i))),
      volley: [0, 1, 2].map(i => buf(`volley${i}`, (sr) => S.volley(sr, 600 + i))),
      horn: [buf('hornLow', (sr) => S.hornNote(sr, 110, 2.4, 1)), buf('hornHigh', (sr) => S.hornNote(sr, 164.8, 1.8, 2))]
    };
    // ambient beds: looping, gain follows the action near the camera
    this.beds = {
      din: this.bed(buf('bedDin', (sr) => S.meleeDin(sr, 9))),
      hooves: this.bed(buf('bedHooves', (sr) => S.hooves(sr, 10))),
      march: this.bed(buf('bedMarch', (sr) => S.march(sr, 11)))
    };
    // indices to sample for horses and foot movement
    this.mountedIdx = [];
    this.footIdx = [];
    for (let i = 0; i < B.N; i++) (MOUNTED[B.type[i]] ? this.mountedIdx : this.footIdx).push(i);
    this.started = false;
  }

  bed(b) {
    const ctx = this.e.ctx;
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(lp).connect(g).connect(this.e.sfx);
    src.start(0, Math.random() * b.duration);
    return { src, lp, g, level: 0 };
  }

  pick(list) { return list[(Math.random() * list.length) | 0]; }

  /** Horn calls from both sides as the armies advance. */
  sound(camera) {
    if (!this.e.running || this.started) return;
    this.started = true;
    const t = this.e.now + 0.6;
    const L = this.listener(camera);
    [-1, 1].forEach((side, k) => {
      const z = side * 120;
      const pan = panFor(L.x, L.z, L.rx, L.rz, 0, z) * 0.8;
      this.e.play(this.snd.horn[0], { at: t + k * 2.6, gain: 0.5, pan, verb: 0.5 });
      this.e.play(this.snd.horn[1], { at: t + k * 2.6 + 0.9, gain: 0.42, pan, verb: 0.5 });
    });
  }

  listener(camera) {
    _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const p = camera.position;
    return { x: p.x, y: p.y, z: p.z, rx: _right.x, rz: _right.z };
  }

  /** Map raw sim events to sound kinds, with positions. */
  mapEvents(events) {
    const B = this.B, out = this.mapped;
    out.length = 0;
    for (const ev of events) {
      switch (ev.t) {
        case 'hit': out.push({ t: Math.random() < 0.62 ? 'clash' : 'flesh', x: ev.x, y: ev.y, z: ev.z, big: ev.big }); break;
        case 'block': out.push({ t: 'block', x: ev.x, y: ev.y, z: ev.z }); break;
        case 'fire': out.push({ t: ev.kind === BALL ? 'cannon' : ev.kind === BOLT ? 'bolt' : 'arrow', x: ev.x, y: ev.y, z: ev.z }); break;
        case 'impact': out.push({ t: ev.big ? 'impact' : 'thud', x: ev.x, y: ev.y, z: ev.z }); break;
        case 'death': if (ev.i >= 0) out.push({ t: 'death', x: B.x[ev.i], y: B.y[ev.i] + 1.4, z: B.z[ev.i] }); break;
        case 'charge': out.push({ t: 'charge', x: ev.x, y: ev.y, z: ev.z }); break;
        case 'rout': out.push({ t: 'rout' }); break;
      }
    }
    return out;
  }

  /**
   * Per frame. events: this frame's sim events; simDt: simulated seconds this frame;
   * rate: time scale (slow motion lowers pitch for a cinematic feel).
   */
  update(events, camera, simDt, realDt, rate = 1) {
    // battle intensity for the music, from blows and deaths everywhere on the field
    let blows = 0;
    for (const ev of events) if (ev.t === 'hit' || ev.t === 'death' || ev.t === 'block') blows++;
    if (simDt > 0) this.intensity = easeIntensity(this.intensity, blows / simDt, simDt);
    if (!this.e.running || !this.snd) return;
    if (!this.started && events.length) this.sound(camera);

    const L = this.listener(camera);
    const now = this.e.now;
    const pitch = rate < 0.9 ? 0.62 + rate * 0.4 : 1;
    const mapped = this.mapEvents(events);
    const { picks, counts } = selectEvents(mapped, L.x, L.y, L.z, PER_TYPE, 12);

    for (const { e: ev, d, g } of picks) {
      if (!this.limit.allow(ev.t, now)) continue;
      const list = this.snd[ev.t];
      if (!list) continue;
      const base = { clash: 0.55, flesh: 0.5, block: 0.5, arrow: 0.35, bolt: 0.45, cannon: 1.0, impact: 0.9, thud: 0.3, death: 0.42, charge: 0.75 }[ev.t];
      // cannon and big impacts carry much further than a sword
      const far = ev.t === 'cannon' || ev.t === 'impact' ? distanceGain(d * 0.35) : g;
      this.e.play(this.pick(list), {
        gain: base * far * (ev.big ? 1.25 : 1),
        pan: panFor(L.x, L.z, L.rx, L.rz, ev.x, ev.z),
        rate: pitch * (0.9 + Math.random() * 0.2),
        cutoff: distanceCutoff(ev.t === 'cannon' ? d * 0.4 : d),
        // sound takes time to cross the field
        at: now + Math.min(1.5, d / 343),
        verb: Math.min(0.9, 0.1 + d / 400)
      });
    }

    // massed archery: one wide volley instead of a hundred twangs
    if ((counts.arrow || 0) + (counts.bolt || 0) >= 6 && this.limit.allow('volley', now)) {
      let sx = 0, sz = 0, n = 0;
      for (const m of mapped) if (m.t === 'arrow' || m.t === 'bolt') { sx += m.x; sz += m.z; n++; }
      if (n) {
        const cx = sx / n, cz = sz / n, d = Math.hypot(cx - L.x, L.y, cz - L.z);
        const g = distanceGain(d * 0.5) * Math.min(1, 0.35 + Math.log2(n) * 0.12);
        this.e.play(this.pick(this.snd.volley), { gain: 0.55 * g, pan: panFor(L.x, L.z, L.rx, L.rz, cx, cz), rate: pitch, cutoff: distanceCutoff(d * 0.6), verb: 0.4 });
      }
    }

    // a regiment breaking: a distant horn sounds the retreat
    if (counts.rout && this.limit.allow('charge', now)) {
      this.e.play(this.snd.horn[1], { gain: 0.3, rate: 0.89, verb: 0.8, pan: (Math.random() - 0.5) * 0.8 });
    }

    this.updateBeds(L, simDt, realDt, mapped, pitch);
  }

  updateBeds(L, simDt, realDt, mapped, pitch) {
    const B = this.B;
    // melee din: how much fighting is going on close by (decays over ~1 s)
    let near = 0;
    for (const m of mapped) if (m.t === 'clash' || m.t === 'flesh' || m.t === 'block') near += distanceGain(Math.hypot(m.x - L.x, m.y - L.y, m.z - L.z), 25, 600);
    this.din = this.din * Math.exp(-realDt / 0.9) + near * 0.25;
    const dinLevel = simDt > 0 ? Math.min(1, this.din / 6) : 0;

    const sample = (idx, minSpeed) => {
      if (!idx.length) return 0;
      const step = Math.max(1, Math.floor(idx.length / 300)), off = (Math.random() * step) | 0;
      let sum = 0, n = 0;
      for (let k = off; k < idx.length; k += step) {
        const i = idx[k]; n++;
        if (B.state[i] !== ALIVE) continue;
        if (Math.hypot(B.vx[i], B.vz[i]) < minSpeed) continue;
        sum += distanceGain(Math.hypot(B.x[i] - L.x, B.y[i] - L.y, B.z[i] - L.z), 20, 450);
      }
      return n ? (sum * step) : 0;
    };
    const moving = simDt > 0;
    const hoof = moving ? 1 - Math.exp(-sample(this.mountedIdx, 3) / 120) : 0;
    const feet = moving ? 1 - Math.exp(-sample(this.footIdx, 0.8) / 110) : 0;

    const t = this.e.now;
    const set = (b, level, gain) => {
      b.level = level;
      b.g.gain.setTargetAtTime(level * gain, t, 0.35);
      b.src.playbackRate.setTargetAtTime(pitch, t, 0.2);
      b.lp.frequency.setTargetAtTime(1200 + level * 9000, t, 0.4);
    };
    set(this.beds.din, dinLevel, 0.5);
    set(this.beds.hooves, hoof, 0.55);
    set(this.beds.march, feet, 0.35);
  }

  /** Fade the battle out (paused, menu). */
  silence() {
    if (!this.beds) return;
    for (const b of Object.values(this.beds)) b.g.gain.setTargetAtTime(0, this.e.now, 0.3);
  }

  dispose() {
    if (!this.beds) return;
    for (const b of Object.values(this.beds)) {
      b.g.gain.setTargetAtTime(0, this.e.now, 0.15);
      try { b.src.stop(this.e.now + 0.6); } catch { /* already stopped */ }
    }
    this.beds = null; this.snd = null;
  }
}
