// App shell: menu, the battle session (simulation + renderer) and the game loop.

import './style.css';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/800.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import * as THREE from 'three';
import { createBattle, tick, DT, ALIVE, ROUT, DEAD } from './game/sim.js';
import { makeHeight, makeHeightSampler } from './game/terrain.js';
import { BATTLEFIELDS, TIMES, GRAPHICS } from './data/maps.js';
import { WEATHERS } from './game/weather.js';
import { civById } from './data/civs.js';
import { createRenderer, World } from './render/scene.js';
import { UnitsView } from './render/units.js';
import { Effects } from './render/fx.js';
import { CameraRig } from './render/camera.js';
import { Menu, presetRegiments } from './ui/menu.js';
import { Hud } from './ui/hud.js';
import { WeatherFX } from './render/weather.js';
import { WeatherAudio } from './audio/weatherAudio.js';
import { getAudio } from './audio/engine.js';
import { MusicDirector } from './audio/music.js';
import { BattleAudio } from './audio/battleAudio.js';
import { AudioPanel } from './ui/audioPanel.js';

const canvas = document.getElementById('view');
const ui = document.getElementById('ui');
const loading = document.getElementById('loading');
const isElectron = navigator.userAgent.includes('Electron');

let renderer;
try {
  renderer = createRenderer(canvas);
} catch (err) {
  ui.innerHTML = `<div class="fatal"><h1>WebGL 2 is not available</h1><p>Warhost needs a GPU with WebGL 2. Update your graphics drivers and try again.</p><pre>${String(err)}</pre></div>`;
  throw err;
}

const SPEEDS = [0.25, 0.5, 1, 2, 4];
const audio = getAudio();
const music = new MusicDirector(audio);
const soundPanel = new AudioPanel(audio);
soundPanel.onChange = (m) => hud?.setMuted(m);
const _v = new THREE.Vector3();

/** One battle: the simulation and everything drawing it. */
class Session {
  constructor(setup, { demo = false } = {}) {
    this.setup = setup; this.demo = demo;
    for (const a of setup.armies) a.name = civById(a.civId).name;
    const field = BATTLEFIELDS[setup.field] || BATTLEFIELDS.plains;
    const time = TIMES[setup.time] || TIMES.golden;
    this.gfx = GRAPHICS[setup.graphics] || GRAPHICS.high;
    const heightAt = makeHeightSampler(makeHeight(field, 7 + ((setup.seed | 0) % 50)));
    this.B = createBattle(setup, heightAt);
    this.world = new World(renderer, field, time, this.gfx, heightAt, { lowDetail: false });
    this.units = new UnitsView(this.world.scene, this.B, setup.armies, this.gfx);
    this.fx = new Effects(this.world.scene, this.world);
    this.weather = new WeatherFX(this.world, setup.weather || 'clear', setup.seed, {
      audio: demo ? null : new WeatherAudio(),
      rainDrops: this.gfx.grass >= 150000 ? 16000 : 9000
    });
    this.sound = demo ? null : new BattleAudio(audio, this.B);
    this.heard = [];
    this.rig = new CameraRig(this.world.camera, canvas, heightAt);
    this.rig.onClick = (e) => this.pick(e);
    this.acc = 0; this.visTime = 0;
    this.speed = 1; this.paused = false; this.slowmo = false;
    this.endShown = false;
    if (demo) { this.rig.setMode('cinema'); this.speed = 1; }
    else {
      this.rig.target.dist = this.rig.dist = 260;
      this.rig.target.pitch = this.rig.pitch = 0.62;
    }
    this.world.resize();
  }

  get rate() { return this.paused ? 0 : this.slowmo ? 0.2 : this.speed; }

  frame(realDt) {
    const B = this.B;
    const simDt = realDt * this.rate;
    this.acc += simDt;
    let steps = 0;
    const heard = this.heard;
    heard.length = 0;
    while (this.acc >= DT && steps < 8) {
      tick(B, DT);
      this.fx.handleEvents(B, B.events);
      if (this.sound) for (const e of B.events) heard.push(e);
      for (const e of B.events) if (e.t === 'over') this.onOver?.(e);
      B.events.length = 0;
      this.acc -= DT; steps++;
    }
    if (steps === 8) this.acc = Math.min(this.acc, DT);
    const alpha = Math.min(1, this.acc / DT);
    this.visTime += simDt;
    this.fx.ambient(B, simDt);
    this.fx.update(simDt);
    this.rig.update(simDt, B, alpha, realDt);
    this.world.followShadow(this.shadowFocus(), this.rig.mode === 'rts' ? this.rig.dist : 120);
    this.units.update(alpha, this.world.camera, this.rig.follow);
    this.weather.update(simDt, this.visTime, this.world.camera);
    this.world.render(this.visTime);
    if (this.sound) {
      if (this.paused) this.sound.silence();
      else this.sound.update(heard, this.world.camera, steps * DT, realDt, this.rate);
      music.setIntensity(this.sound.intensity);
    }
  }

  shadowFocus() {
    if (this.rig.mode === 'rts' || this.rig.mode === 'follow') return this.rig.focus;
    const cam = this.world.camera;
    cam.getWorldDirection(_v);
    _v.y = 0; _v.normalize().multiplyScalar(70).add(cam.position);
    return _v;
  }

  /** Find the living soldier nearest the click on screen. */
  pick(e) {
    const B = this.B, cam = this.world.camera;
    const w = window.innerWidth, h = window.innerHeight;
    let best = -1, bd = 26 * 26;
    for (let i = 0; i < B.N; i++) {
      if (B.state[i] !== ALIVE && B.state[i] !== ROUT) continue;
      _v.set(B.x[i], B.y[i] + 1.1, B.z[i]).project(cam);
      if (_v.z > 1) continue;
      const sx = (_v.x * 0.5 + 0.5) * w, sy = (-_v.y * 0.5 + 0.5) * h;
      const d = (sx - e.clientX) ** 2 + (sy - e.clientY) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) this.followSoldier(best);
  }

  followSoldier(i) {
    this.rig.follow = i;
    this.rig.target.yaw = this.rig.yaw;
    if (this.rig.mode !== 'first') this.rig.setMode('follow');
  }

  dispose() {
    this.rig.dispose();
    this.fx.dispose();
    this.sound?.dispose();
    this.weather.dispose();
    this.units.dispose();
    this.world.dispose();
  }
}

// ---------------------------------------------------------------- app state
let session = null;
let hud = null;
let last = performance.now();
let fpsAcc = 0, fpsN = 0, fps = 60, fpsT = 0;

const menu = new Menu(ui, {
  onStart: (setup) => startBattle(setup),
  onQuickBattle: (setup) => startBattle(setup),
  onQuit: isElectron ? () => window.close() : null
});

function demoSetup() {
  const ids = ['romans', 'celts', 'mongols', 'crusaders', 'mali', 'french', 'incas', 'mapuche'];
  const a = ids[(Math.random() * ids.length) | 0];
  let b = ids[(Math.random() * ids.length) | 0];
  if (b === a) b = ids[(ids.indexOf(a) + 3) % ids.length];
  const fields = ['plains', 'highlands', 'steppe', 'forest'];
  return {
    armies: [
      { civId: a, regiments: presetRegiments(civById(a), 'balanced', 420, 'historical').filter(r => r.type !== 'cannon') },
      { civId: b, regiments: presetRegiments(civById(b), 'balanced', 420, 'historical').filter(r => r.type !== 'cannon') }
    ],
    field: fields[(Math.random() * fields.length) | 0], time: 'golden', weather: 'changing', mode: 'historical',
    graphics: 'high', morale: true, seed: (Math.random() * 1e6) | 0, distance: 0.6
  };
}

async function withLoading(text, fn) {
  loading.querySelector('.loading-text').textContent = text;
  loading.hidden = false;
  // let the overlay paint before the heavy build
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  try { return fn(); } finally { loading.hidden = true; }
}

function endSession() {
  hud?.dispose(); hud = null;
  session?.dispose(); session = null;
}

async function showMenu() {
  endSession();
  document.body.classList.add('in-menu');
  document.body.classList.remove('in-battle');
  await withLoading('Preparing the field…', () => {
    try {
      session = new Session(demoSetup(), { demo: true });
      session.onOver = () => setTimeout(() => { if (session?.demo) showMenuBackdropRestart(); }, 6000);
    } catch (err) { console.error(err); session = null; }
  });
  menu.showTitle();
  music.play('title');
}

function showMenuBackdropRestart() {
  // new demo battle behind the menu, without touching the menu DOM
  const old = session;
  try {
    session = new Session(demoSetup(), { demo: true });
    session.onOver = () => setTimeout(() => { if (session?.demo) showMenuBackdropRestart(); }, 6000);
  } catch (err) { console.error(err); session = null; }
  old?.dispose();
}

async function startBattle(setup) {
  endSession();
  ui.innerHTML = '';
  document.body.classList.remove('in-menu');
  document.body.classList.add('in-battle');
  const total = setup.armies.reduce((s, a) => s + a.regiments.reduce((t, r) => t + r.count, 0), 0);
  await withLoading(`Mustering ${total.toLocaleString()} soldiers…`, () => {
    session = new Session(structuredClone(setup));
  });
  const s = session;
  soundPanel.close();
  music.setIntensity(0);
  music.play('battle');
  hud = new Hud(ui, s.setup, {
    setSpeed: (v) => { s.speed = v; s.slowmo = false; s.paused = false; },
    togglePause: () => { s.paused = !s.paused; },
    toggleSlowmo: () => { s.slowmo = !s.slowmo; },
    setCamera: (m) => setCamera(m),
    toMenu: () => showMenu(),
    cycleWeather: () => cycleWeather(),
    toggleSound: () => soundPanel.toggleMute(),
    openSound: () => soundPanel.toggle()
  });
  s.onOver = () => {
    if (s.endShown) return;
    s.endShown = true;
    music.play('victory');
    setTimeout(() => {
      if (session !== s || !hud) return;
      hud.showEnd(s.B, {
        onRematch: () => startBattle({ ...setup, seed: (setup.seed | 0) + 1 }),
        onSetup: () => { showMenu().then(() => menu.showSetup()); },
        onWatch: () => {}
      });
    }, 3500);
  };
  hud.toast('Battle begins. Click a soldier to follow them. F1 for controls.', 4000);
}

const WEATHER_CYCLE = ['clear', 'cloudy', 'rain', 'storm', 'changing'];
function cycleWeather() {
  const s = session;
  if (!s) return;
  const next = WEATHER_CYCLE[(WEATHER_CYCLE.indexOf(s.weather.choice) + 1) % WEATHER_CYCLE.length];
  s.weather.setChoice(next);
  s.setup.weather = next;
  hud?.toast(`Weather: ${WEATHERS[next].name}`);
}

function setCamera(m) {
  const s = session;
  if (!s) return;
  if (m === 'first' || m === 'follow') {
    if (s.rig.follow < 0 || s.B.state[s.rig.follow] === DEAD) {
      // pick a random fighting soldier near the centre of the action
      let best = -1;
      for (let k = 0; k < 400; k++) {
        const i = (Math.random() * s.B.N) | 0;
        if (s.B.state[i] === ALIVE) { best = i; break; }
      }
      if (best < 0) return;
      s.rig.follow = best;
    }
  }
  s.rig.setMode(m);
}

// ---------------------------------------------------------------- input
window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, select, textarea')) return;
  if (e.code === 'F11' && isElectron) return; // handled by the shell
  if (e.code === 'KeyM') {
    const m = soundPanel.toggleMute();
    hud?.toast(m ? 'Sound muted' : 'Sound on');
    return;
  }
  const s = session;
  if (!s || s.demo) return;
  switch (e.code) {
    case 'Space': s.paused = !s.paused; e.preventDefault(); break;
    case 'BracketLeft': { const i = SPEEDS.indexOf(s.speed); s.speed = SPEEDS[Math.max(0, i - 1)]; s.slowmo = false; break; }
    case 'BracketRight': { const i = SPEEDS.indexOf(s.speed); s.speed = SPEEDS[Math.min(SPEEDS.length - 1, i + 1)]; s.slowmo = false; break; }
    case 'KeyT': s.slowmo = !s.slowmo; break;
    case 'KeyH': hud?.toggleHidden(); break;
    case 'KeyN': cycleWeather(); break;
    case 'F1': hud?.toggleHelp(); e.preventDefault(); break;
    case 'Digit1': setCamera('rts'); break;
    case 'Digit2': setCamera('free'); break;
    case 'Digit3': setCamera('cinema'); break;
    case 'KeyV': setCamera(s.rig.mode === 'first' ? 'follow' : 'first'); break;
    case 'KeyC': setCamera('cinema'); break;
    case 'Escape':
      if (s.rig.mode !== 'rts') { s.rig.follow = -1; s.rig.setMode('rts'); }
      break;
  }
});

window.addEventListener('resize', () => session?.world.resize());

// ---------------------------------------------------------------- loop
function loop(now) {
  requestAnimationFrame(loop);
  const realDt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (!session) return;
  try {
    session.frame(realDt);
  } catch (err) {
    console.error(err);
    session.paused = true;
  }
  fpsAcc += realDt; fpsN++;
  if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  fpsT += realDt;
  if (hud && session && !session.demo && fpsT > 0.15) {
    fpsT = 0;
    hud.update(session.B, fps);
    hud.setState({ speed: session.speed, paused: session.paused, slowmo: session.slowmo, camMode: session.rig.mode, weather: session.weather.label, weatherKind: session.weather.kind });
    hud.showFollow(session.B, session.rig.mode === 'follow' || session.rig.mode === 'first' ? session.rig.follow : -1);
  }
}

// expose for debugging and automated checks
window.__warhost = { get session() { return session; }, startBattle, showMenu, menu, audio, music };

showMenu();
requestAnimationFrame(loop);
