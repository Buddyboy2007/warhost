// Procedural weather sound: rain hiss, wind and thunder, all synthesised with
// WebAudio from noise, so the game ships no audio files.

const MUTE_KEY = 'warhost.muted';

export function isMuted() {
  try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export class WeatherAudio {
  constructor() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { this.ok = false; return; }
    this.ok = true;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = isMuted() ? 0 : 0.9;
    this.master.connect(ctx.destination);
    this.noise = this.makeNoise(3);
    this.brown = this.makeNoise(6, true);

    // rain: bright filtered hiss plus a softer low patter
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    const hiss = this.loop(this.noise);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.5;
    const patter = this.loop(this.brown);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const pg = ctx.createGain(); pg.gain.value = 0.6;
    hiss.connect(bp).connect(this.rainGain);
    patter.connect(lp).connect(pg).connect(this.rainGain);
    this.rainGain.connect(this.master);

    // wind: low rumble with a slow gusting filter sweep
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    const wn = this.loop(this.brown, 0.37);
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 320; wf.Q.value = 2;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoG = ctx.createGain(); lfoG.gain.value = 180;
    lfo.connect(lfoG).connect(wf.frequency); lfo.start();
    wn.connect(wf).connect(this.windGain).connect(this.master);
  }

  makeNoise(seconds, brown = false) {
    const ctx = this.ctx, n = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  loop(buf, offset = 0) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true; s.start(0, offset * buf.duration);
    return s;
  }

  setLevels(rain, wind) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(rain * 0.32, t, 0.5);
    this.windGain.gain.setTargetAtTime(0.03 + wind * 0.22, t, 0.8);
  }

  /** Thunder for a strike dist metres away: sound arrives late, and far thunder only rumbles. */
  thunder(dist, sheet = false) {
    if (!this.ok) return;
    const ctx = this.ctx;
    const delay = Math.min(6, dist / 343);
    const t0 = ctx.currentTime + delay;
    const near = Math.max(0, 1 - dist / 1600);
    const vol = (sheet ? 0.35 : 0.6) * (0.35 + near * 0.9);
    const dur = 3.5 + Math.random() * 2.5;
    const src = ctx.createBufferSource(); src.buffer = this.brown;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(200 + near * 1800, t0);
    lp.frequency.exponentialRampToValueAtTime(90, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.03 + (1 - near) * 0.5);
    // rolling rumble: a few swells as the sound echoes off the land
    let t = t0 + 0.4;
    while (t < t0 + dur - 0.6) {
      g.gain.exponentialRampToValueAtTime(vol * (0.25 + Math.random() * 0.5), t);
      t += 0.3 + Math.random() * 0.6;
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t0, Math.random() * 3);
    src.stop(t0 + dur + 0.1);
    if (near > 0.5 && !sheet) {
      // close strikes crack before the rumble
      const c = ctx.createBufferSource(); c.buffer = this.noise;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(vol * 0.9, t0); cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      c.connect(hp).connect(cg).connect(this.master);
      c.start(t0); c.stop(t0 + 0.4);
    }
  }

  setMuted(m) {
    try { localStorage.setItem(MUTE_KEY, m ? '1' : '0'); } catch { /* storage off */ }
    if (this.ok) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  dispose() {
    if (this.ok) this.ctx.close();
    this.ok = false;
  }
}
