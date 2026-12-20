// In-battle interface: army strength bars, casualty counters, speed and camera
// controls, the followed-soldier card and the end-of-battle report.

import { civById } from '../data/civs.js';
import { UNIT_TYPES, UNIT_ORDER } from '../data/units.js';
import { emblemSVG } from './emblems.js';
import { UNIT_ICONS } from './icons.js';
import { isMuted } from '../audio/settings.js';

const SPEEDS = [0.25, 0.5, 1, 2, 4];
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class Hud {
  constructor(root, setup, handlers) {
    this.root = root; this.setup = setup; this.h = handlers;
    this.civs = setup.armies.map(a => civById(a.civId));
    const side = (t) => {
      const c = this.civs[t];
      return `<div class="hud-army t${t}" style="--civ:${c.colors.primary};--civ2:${c.colors.secondary}">
        <div class="civ-emblem sm">${emblemSVG(c)}</div>
        <div class="hud-army-body">
          <div class="hud-army-name">${esc(c.name)}</div>
          <div class="bar"><i class="alive"></i><i class="rout"></i></div>
          <div class="hud-nums"><span class="n-alive">0</span> standing · <span class="n-dead">0</span> fallen · <span class="n-rout">0</span> fleeing</div>
        </div>
      </div>`;
    };
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.innerHTML = `
      <div class="hud-top">
        ${side(0)}
        <div class="hud-center">
          <div class="hud-clock">0:00</div>
          <div class="hud-balance"><i></i></div>
        </div>
        ${side(1)}
      </div>
      <div class="hud-bottom">
        <div class="hud-group">
          <button class="icon-btn" data-act="pause" title="Pause (Space)">❚❚</button>
          ${SPEEDS.map(s => `<button class="spd" data-speed="${s}">${s}×</button>`).join('')}
          <button class="spd" data-act="slowmo" title="Slow motion (T)">Slow-mo</button>
        </div>
        <div class="hud-group">
          <button class="cam" data-cam="rts" title="Tactical camera (1)">Tactical</button>
          <button class="cam" data-cam="free" title="Free fly (2)">Free</button>
          <button class="cam" data-cam="cinema" title="Cinematic director (3)">Cinematic</button>
          <button class="cam" data-cam="first" title="First person (V), click a soldier first">First person</button>
        </div>
        <div class="hud-group">
          <button class="wx" data-act="weather" title="Change the weather (N)"><i class="wx-ico"></i><span class="wx-name">Clear</span></button>
          <button class="icon-btn${isMuted() ? ' off' : ''}" data-act="sound" title="Sound and music (M mutes)">♪</button>
          <button class="icon-btn" data-act="help" title="Controls (F1)">?</button>
          <button class="icon-btn" data-act="hide" title="Hide interface (H)">◐</button>
          <button class="btn btn-ghost sm" data-act="menu">End battle</button>
        </div>
      </div>
      <div class="hud-follow" hidden></div>
      <div class="hud-toast" hidden></div>
      <div class="hud-help" hidden>
        <b>Camera</b> WASD pan · Q/E rotate · R/F tilt · wheel zoom · right-drag orbit · Shift faster<br/>
        <b>Modes</b> 1 tactical · 2 free fly · 3 cinematic · click soldier to follow · V first person · Esc back<br/>
        <b>Time</b> Space pause · [ ] speed · T slow motion · H hide interface · F1 this help<br/>
        <b>Weather</b> N change weather<br/>
        <b>Sound</b> ♪ volume for music and battle · M mute all
      </div>
      <div class="hud-fps"></div>`;
    root.append(this.el);
    this.q = (s) => this.el.querySelector(s);
    this.parts = [0, 1].map(t => {
      const s = this.q(`.hud-army.t${t}`);
      return { alive: s.querySelector('.alive'), rout: s.querySelector('.rout'), nA: s.querySelector('.n-alive'), nD: s.querySelector('.n-dead'), nR: s.querySelector('.n-rout') };
    });
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.speed) this.h.setSpeed(+b.dataset.speed);
      else if (b.dataset.cam) this.h.setCamera(b.dataset.cam);
      else if (b.dataset.act === 'pause') this.h.togglePause();
      else if (b.dataset.act === 'slowmo') this.h.toggleSlowmo();
      else if (b.dataset.act === 'hide') this.setHidden(true);
      else if (b.dataset.act === 'help') this.toggleHelp();
      else if (b.dataset.act === 'menu') this.h.toMenu();
      else if (b.dataset.act === 'weather') this.h.cycleWeather?.();
      else if (b.dataset.act === 'sound') this.h.openSound?.();
      b.blur();
    });
    this.last = '';
  }

  toggleSound() {
    const muted = this.h.toggleSound?.();
    if (muted === undefined) return;
    this.setMuted(muted);
    this.toast(muted ? 'Sound muted' : 'Sound on');
  }

  setMuted(muted) { this.q('[data-act="sound"]').classList.toggle('off', muted); }

  toggleHelp() { const hp = this.q('.hud-help'); hp.hidden = !hp.hidden; }
  setHidden(v) { this.el.classList.toggle('hidden', v); this.hiddenUI = v; if (v) this.toast('Interface hidden. Press H to show it.'); }
  toggleHidden() { this.setHidden(!this.hiddenUI); }

  toast(msg, ms = 2200) {
    const t = this.q('.hud-toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => { t.hidden = true; }, ms);
  }

  setState({ speed, paused, slowmo, camMode, weather = '', weatherKind = '' }) {
    const key = `${speed}|${paused}|${slowmo}|${camMode}|${weather}`;
    if (key === this.last) return;
    this.last = key;
    this.el.querySelectorAll('[data-speed]').forEach(b => b.classList.toggle('on', +b.dataset.speed === speed && !slowmo));
    this.q('[data-act="slowmo"]').classList.toggle('on', slowmo);
    this.q('[data-act="pause"]').textContent = paused ? '▶' : '❚❚';
    this.q('[data-act="pause"]').classList.toggle('on', paused);
    this.el.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b.dataset.cam === camMode || (camMode === 'follow' && b.dataset.cam === 'first' && false)));
    if (weather) {
      this.q('.wx-name').textContent = weather;
      this.q('.wx').dataset.kind = weatherKind;
    }
  }

  update(B, fps) {
    this.q('.hud-clock').textContent = fmtTime(B.time);
    let tot = 0;
    const alive = [0, 0];
    B.stats.forEach((s, t) => {
      const p = this.parts[t];
      const start = Math.max(1, s.start);
      p.alive.style.width = (100 * s.alive / start).toFixed(1) + '%';
      p.rout.style.width = (100 * s.routed / start).toFixed(1) + '%';
      p.nA.textContent = s.alive.toLocaleString();
      p.nD.textContent = s.dead.toLocaleString();
      p.nR.textContent = s.routed.toLocaleString();
      alive[t] = s.alive; tot += s.alive;
    });
    this.q('.hud-balance i').style.width = (tot ? 100 * alive[0] / tot : 50).toFixed(1) + '%';
    if (fps != null) this.q('.hud-fps').textContent = `${fps.toFixed(0)} fps · ${B.N.toLocaleString()} soldiers`;
  }

  showFollow(B, i) {
    const f = this.q('.hud-follow');
    if (i < 0) { f.hidden = true; return; }
    const civ = this.civs[B.team[i]];
    const type = UNIT_ORDER[B.type[i]];
    const def = UNIT_TYPES[type];
    const st = ['Fighting', 'Fallen', 'Fleeing', 'Fallen'][B.state[i]];
    f.hidden = false;
    f.style.setProperty('--civ', civ.colors.primary);
    f.innerHTML = `<div class="reg-icon">${UNIT_ICONS[type]}</div>
      <div><b>${esc(civ.roster[type]?.name || def.label)}</b><small>${esc(civ.short)} · ${def.label}</small>
      <div class="hp"><i style="width:${Math.max(0, 100 * B.hp[i] / def.hp).toFixed(0)}%"></i></div>
      <small>${st} · ${B.kills[i]} kill${B.kills[i] === 1 ? '' : 's'} · V first person · Esc release</small></div>`;
  }

  showEnd(B, { onRematch, onSetup, onWatch }) {
    const w = B.winner;
    const civ = w >= 0 ? this.civs[w] : null;
    const rows = (t) => {
      const s = B.stats[t];
      return UNIT_ORDER.filter(ty => s.byType[ty]).map(ty => {
        const b = s.byType[ty];
        return `<tr><td><span class="reg-icon">${UNIT_ICONS[ty]}</span>${esc(this.civs[t].roster[ty]?.name || UNIT_TYPES[ty].label)}</td><td>${b.start.toLocaleString()}</td><td>${b.lost.toLocaleString()}</td><td>${b.kills.toLocaleString()}</td></tr>`;
      }).join('');
    };
    const col = (t) => {
      const c = this.civs[t], s = B.stats[t];
      return `<div class="end-col" style="--civ:${c.colors.primary};--civ2:${c.colors.secondary}">
        <div class="end-col-head"><div class="civ-emblem sm">${emblemSVG(c)}</div><div><b>${esc(c.name)}</b><small>${t === w ? 'Victorious' : w < 0 ? 'Draw' : 'Defeated'}</small></div></div>
        <div class="end-big"><div><b>${s.start.toLocaleString()}</b><small>fielded</small></div><div><b>${s.dead.toLocaleString()}</b><small>fallen</small></div><div><b>${s.routed.toLocaleString()}</b><small>fled</small></div><div><b>${s.kills.toLocaleString()}</b><small>kills</small></div></div>
        <table class="end-table"><thead><tr><th>Unit</th><th>Fielded</th><th>Lost</th><th>Kills</th></tr></thead><tbody>${rows(t)}</tbody></table>
      </div>`;
    };
    const el = document.createElement('div');
    el.className = 'end-screen';
    el.innerHTML = `<div class="end-card" ${civ ? `style="--civ:${civ.colors.primary};--civ2:${civ.colors.secondary}"` : ''}>
      <div class="end-kicker">Battle over · ${fmtTime(B.time)}</div>
      <h1>${civ ? `${esc(civ.name)} Victory` : 'Mutual Destruction'}</h1>
      <div class="end-cols">${col(0)}${col(1)}</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-a="watch">Keep watching</button>
        <button class="btn" data-a="setup">Back to setup</button>
        <button class="btn btn-primary" data-a="rematch">Rematch</button>
      </div></div>`;
    el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'watch') { el.remove(); onWatch?.(); }
      if (a === 'setup') onSetup();
      if (a === 'rematch') onRematch();
    });
    this.root.append(el);
    this.endEl = el;
  }

  dispose() { clearTimeout(this.toastT); this.el.remove(); this.endEl?.remove(); }
}
