// Title screen, battle setup (Army I vs Army II), civilization picker with the
// territory map, and settings. Calls onStart(setup) when the user begins.

import { CIVS, civById, availableUnits, displayCountry } from '../data/civs.js';
import { UNIT_TYPES, UNIT_ORDER } from '../data/units.js';
import { BATTLEFIELDS, TIMES, GRAPHICS } from '../data/maps.js';
import { WEATHERS } from '../game/weather.js';
import { emblemSVG } from './emblems.js';
import { UNIT_ICONS } from './icons.js';
import { renderWorldMap } from './worldmap.js';

const STORE = 'warhost.setup.v1';
export const MAX_PER_ARMY = 15000;

const PRESETS = {
  balanced: { label: 'Balanced', mix: { spearman: 0.22, swordsman: 0.26, archer: 0.16, crossbowman: 0.08, horseman: 0.08, lancer: 0.06, knight: 0.08, horseArcher: 0.04, cannon: 0.02 } },
  infantry: { label: 'Shield Wall', mix: { spearman: 0.35, swordsman: 0.4, archer: 0.15, crossbowman: 0.1 } },
  cavalry: { label: 'Cavalry Host', mix: { horseman: 0.25, horseArcher: 0.25, lancer: 0.2, knight: 0.2, spearman: 0.1 } },
  ranged: { label: 'Missile Army', mix: { archer: 0.35, crossbowman: 0.25, swordsman: 0.2, spearman: 0.15, cannon: 0.05 } },
  random: { label: 'Random' }
};

export function defaultSetup() {
  return {
    armies: [
      { civId: 'romans', regiments: presetRegiments(civById('romans'), 'balanced', 1600, 'historical') },
      { civId: 'celts', regiments: presetRegiments(civById('celts'), 'balanced', 1600, 'historical') }
    ],
    field: 'plains', time: 'golden', weather: 'clear', mode: 'historical', graphics: 'ultra', morale: true, seed: 1
  };
}

export function presetRegiments(civ, preset, total, mode) {
  const avail = new Set(availableUnits(civ, mode));
  let mix = PRESETS[preset]?.mix;
  if (!mix) {
    mix = {};
    for (const t of avail) if (Math.random() < 0.65) mix[t] = Math.random();
  }
  const entries = Object.entries(mix).filter(([t]) => avail.has(t));
  if (!entries.length) entries.push([[...avail][0], 1]);
  const sum = entries.reduce((s, [, w]) => s + w, 0);
  const regs = [];
  for (const [type, w] of entries) {
    let count = Math.round((total * w / sum) / 10) * 10;
    if (type === 'cannon') count = Math.max(4, Math.min(40, Math.round(count / 10)));
    if (count > 0) regs.push({ type, count });
  }
  return regs.sort((a, b) => UNIT_ORDER.indexOf(a.type) - UNIT_ORDER.indexOf(b.type));
}

export function loadSetup() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.armies?.length === 2 && s.armies.every(a => civById(a.civId))) return { ...defaultSetup(), ...s };
  } catch { /* fall through */ }
  return defaultSetup();
}
function saveSetup(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* ignore */ } }

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const total = (army) => army.regiments.reduce((s, r) => s + r.count, 0);

export class Menu {
  constructor(root, { onStart, onQuickBattle, onQuit }) {
    this.root = root; this.onStart = onStart; this.onQuickBattle = onQuickBattle; this.onQuit = onQuit;
    this.setup = loadSetup();
  }

  showTitle() {
    this.root.innerHTML = '';
    const el = h(`
      <div class="screen title-screen">
        <div class="title-block">
          <div class="title-kicker">Empires Battle Simulator</div>
          <h1 class="title-logo">WARHOST</h1>
          <div class="title-rule"></div>
          <nav class="title-menu">
            <button class="btn btn-primary" data-act="setup">Battle Setup</button>
            <button class="btn" data-act="quick">Quick Battle</button>
            <button class="btn" data-act="help">How to Play</button>
            ${this.onQuit ? '<button class="btn btn-ghost" data-act="quit">Quit</button>' : ''}
          </nav>
        </div>
        <div class="title-foot">Eight empires · nine unit types · battles of tens of thousands</div>
      </div>`);
    el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'setup') this.showSetup();
      else if (a === 'quick') this.onQuickBattle?.(this.quickSetup());
      else if (a === 'help') this.showHelp();
      else if (a === 'quit') this.onQuit?.();
    });
    this.root.append(el);
  }

  quickSetup() {
    const pick = () => CIVS[(Math.random() * CIVS.length) | 0];
    let a = pick(), b = pick();
    while (b.id === a.id) b = pick();
    const n = 1200 + Math.round(Math.random() * 8) * 100;
    const presets = ['balanced', 'balanced', 'infantry', 'cavalry', 'ranged'];
    const fields = Object.keys(BATTLEFIELDS), times = Object.keys(TIMES);
    return {
      armies: [
        { civId: a.id, regiments: presetRegiments(a, presets[(Math.random() * 5) | 0], n, 'historical') },
        { civId: b.id, regiments: presetRegiments(b, presets[(Math.random() * 5) | 0], n, 'historical') }
      ],
      field: fields[(Math.random() * fields.length) | 0], time: times[(Math.random() * times.length) | 0],
      weather: Object.keys(WEATHERS)[(Math.random() * Object.keys(WEATHERS).length) | 0],
      mode: 'historical', graphics: this.setup.graphics, morale: true, seed: (Math.random() * 1e6) | 0
    };
  }

  showHelp() {
    const el = h(`
      <div class="modal-backdrop">
        <div class="modal help-modal">
          <h2>How to Play</h2>
          <p>Warhost is a spectator battle simulator. Choose two empires, build their armies, pick a battlefield and watch the commanders fight it out.</p>
          <div class="help-grid">
            <div><h3>Camera</h3>
              <ul>
                <li><kbd>W A S D</kbd> pan · <kbd>Q</kbd>/<kbd>E</kbd> rotate · <kbd>R</kbd>/<kbd>F</kbd> tilt</li>
                <li>Mouse wheel zoom · right-drag orbit · left-drag pan</li>
                <li><kbd>Shift</kbd> move faster</li>
                <li><kbd>1</kbd> tactical · <kbd>2</kbd> free fly · <kbd>3</kbd> cinematic</li>
                <li>Click a soldier to follow · <kbd>V</kbd> first-person · <kbd>Esc</kbd> back</li>
              </ul></div>
            <div><h3>Battle</h3>
              <ul>
                <li><kbd>Space</kbd> pause · <kbd>[</kbd> <kbd>]</kbd> change speed · <kbd>T</kbd> slow motion</li>
                <li><kbd>H</kbd> hide the interface for screenshots</li>
                <li><kbd>F1</kbd> controls overlay</li>
              </ul></div>
            <div><h3>Counters</h3>
              <ul>
                <li>Spears beat cavalry, especially when braced against a charge</li>
                <li>Cavalry beat archers and crossbowmen</li>
                <li>Swordsmen beat spearmen and missile troops</li>
                <li>Crossbows pierce armour; shields stop arrows from the front</li>
                <li>Cannons hit everything hard but die fast up close</li>
              </ul></div>
          </div>
          <div class="modal-actions"><button class="btn btn-primary" data-close>Close</button></div>
        </div>
      </div>`);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) el.remove(); });
    this.root.append(el);
  }

  showSetup() {
    this.root.innerHTML = '';
    const s = this.setup;
    const el = h(`
      <div class="screen setup-screen">
        <header class="setup-head">
          <button class="btn btn-ghost" data-act="back">‹ Back</button>
          <h2>Battle Setup</h2>
          <div class="head-spacer"></div>
        </header>
        <div class="setup-body">
          <section class="army-col" data-team="0"></section>
          <section class="settings-col">
            <div class="versus">VS</div>
            <label class="field"><span>Battlefield</span><select data-set="field">${opts(BATTLEFIELDS, s.field)}</select></label>
            <label class="field"><span>Time of day</span><select data-set="time">${opts(TIMES, s.time)}</select></label>
            <label class="field"><span>Weather</span><select data-set="weather">${opts(WEATHERS, s.weather || 'clear')}</select></label>
            <div class="field"><span>Rules</span>
              <div class="seg" data-seg="mode">
                <button data-v="historical" class="${s.mode === 'historical' ? 'on' : ''}">Historical</button>
                <button data-v="sandbox" class="${s.mode === 'sandbox' ? 'on' : ''}">Sandbox</button>
              </div>
              <small class="hint">${s.mode === 'historical' ? 'Only units each empire actually fielded.' : 'Any empire may field any unit.'}</small>
            </div>
            <label class="field"><span>Graphics</span><select data-set="graphics">${opts(GRAPHICS, s.graphics)}</select></label>
            <label class="check"><input type="checkbox" data-set="morale" ${s.morale ? 'checked' : ''}/> <span>Morale and routing</span></label>
            <label class="field"><span>Seed</span><input type="number" data-set="seed" value="${s.seed}" min="0" step="1"/></label>
            <div class="total-line"></div>
            <button class="btn btn-primary btn-big" data-act="start">Begin Battle</button>
          </section>
          <section class="army-col" data-team="1"></section>
        </div>
      </div>`);
    this.root.append(el);
    this.el = el;
    for (const t of [0, 1]) this.renderArmy(t);
    this.updateTotals();

    el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]')?.dataset.act;
      if (a === 'back') this.showTitle();
      if (a === 'start') { saveSetup(this.setup); this.onStart(structuredClone(this.setup)); }
      const segBtn = e.target.closest('[data-seg] button');
      if (segBtn) {
        s.mode = segBtn.dataset.v;
        // drop units the empire cannot field in historical mode
        if (s.mode === 'historical') for (const a of s.armies) {
          const ok = new Set(availableUnits(civById(a.civId), 'historical'));
          a.regiments = a.regiments.filter(r => ok.has(r.type));
        }
        saveSetup(s);
        this.showSetup();
      }
    });
    el.addEventListener('change', (e) => {
      const k = e.target.dataset.set;
      if (!k) return;
      s[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? (parseInt(e.target.value, 10) || 0) : e.target.value;
      saveSetup(s);
    });
  }

  renderArmy(team) {
    const s = this.setup, army = s.armies[team], civ = civById(army.civId);
    const col = this.el.querySelector(`.army-col[data-team="${team}"]`);
    const avail = availableUnits(civ, s.mode);
    col.style.setProperty('--civ', civ.colors.primary);
    col.style.setProperty('--civ2', civ.colors.secondary);
    col.innerHTML = `
      <div class="army-label">Army ${team ? 'II' : 'I'}</div>
      <button class="civ-card" data-act="pick">
        <div class="civ-emblem">${emblemSVG(civ)}</div>
        <div class="civ-card-text">
          <div class="civ-name">${esc(civ.name)}</div>
          <div class="civ-era">${esc(civ.era)} · ${esc(civ.period)}</div>
          <div class="civ-change">Change empire ›</div>
        </div>
      </button>
      <div class="presets">${Object.entries(PRESETS).map(([k, p]) => `<button class="chip" data-preset="${k}">${p.label}</button>`).join('')}</div>
      <div class="roster">
        ${army.regiments.map((r, i) => {
          const def = UNIT_TYPES[r.type];
          return `<div class="reg-row" data-i="${i}">
            <div class="reg-icon">${UNIT_ICONS[r.type]}</div>
            <div class="reg-text"><div class="reg-name">${esc(civ.roster[r.type]?.name || def.label)}</div><div class="reg-type">${def.label}</div></div>
            <div class="stepper">
              <button data-step="-1" aria-label="Fewer">−</button>
              <input type="number" value="${r.count}" min="1" max="${MAX_PER_ARMY}" step="${r.type === 'cannon' ? 1 : 10}" aria-label="Soldiers"/>
              <button data-step="1" aria-label="More">+</button>
            </div>
            <button class="reg-del" data-del aria-label="Remove">✕</button>
          </div>`;
        }).join('') || '<div class="empty">No troops. Add a regiment below.</div>'}
      </div>
      <div class="add-row">
        <select class="add-type">${avail.map(t => `<option value="${t}">${esc(civ.roster[t].name)} (${UNIT_TYPES[t].label})</option>`).join('')}</select>
        <button class="btn" data-act="add">Add regiment</button>
      </div>
      <div class="army-total"><span>${total(army).toLocaleString()}</span> soldiers</div>`;

    col.onclick = (e) => {
      if (e.target.closest('[data-act="pick"]')) return this.showCivPicker(team);
      const preset = e.target.closest('[data-preset]')?.dataset.preset;
      if (preset) { army.regiments = presetRegiments(civ, preset, Math.max(200, total(army)), s.mode); return this.changed(team); }
      if (e.target.closest('[data-act="add"]')) {
        const type = col.querySelector('.add-type').value;
        const ex = army.regiments.find(r => r.type === type);
        const add = type === 'cannon' ? 10 : 200;
        if (ex) ex.count = Math.min(MAX_PER_ARMY, ex.count + add);
        else army.regiments.push({ type, count: add });
        army.regiments.sort((a, b) => UNIT_ORDER.indexOf(a.type) - UNIT_ORDER.indexOf(b.type));
        return this.changed(team);
      }
      const row = e.target.closest('.reg-row');
      if (!row) return;
      const r = army.regiments[+row.dataset.i];
      if (e.target.closest('[data-del]')) { army.regiments.splice(+row.dataset.i, 1); return this.changed(team); }
      const st = e.target.closest('[data-step]');
      if (st) {
        const big = r.type === 'cannon' ? 2 : (r.count >= 1000 ? 100 : 50);
        r.count = Math.max(1, Math.min(MAX_PER_ARMY, r.count + big * +st.dataset.step));
        return this.changed(team);
      }
    };
    col.onchange = (e) => {
      const row = e.target.closest('.reg-row');
      if (!row || e.target.type !== 'number') return;
      const r = army.regiments[+row.dataset.i];
      r.count = Math.max(1, Math.min(MAX_PER_ARMY, parseInt(e.target.value, 10) || 1));
      this.changed(team);
    };
  }

  changed(team) { saveSetup(this.setup); this.renderArmy(team); this.updateTotals(); }

  updateTotals() {
    const [a, b] = this.setup.armies.map(total);
    const n = a + b;
    const line = this.el.querySelector('.total-line');
    const warn = n > 24000 ? 'Huge battle: use the Large Battle graphics preset for smooth play.' : '';
    line.innerHTML = `<b>${n.toLocaleString()}</b> soldiers on the field${warn ? `<small class="warn">${warn}</small>` : ''}`;
    const start = this.el.querySelector('[data-act="start"]');
    const over = a > MAX_PER_ARMY || b > MAX_PER_ARMY;
    start.disabled = !a || !b || over;
    start.title = over ? `At most ${MAX_PER_ARMY.toLocaleString()} soldiers per army.` : (!a || !b ? 'Both armies need at least one regiment.' : '');
  }

  showCivPicker(team) {
    const s = this.setup;
    let sel = civById(s.armies[team].civId);
    const el = h(`
      <div class="modal-backdrop">
        <div class="modal civ-modal" role="dialog" aria-label="Choose an empire">
          <div class="civ-grid">
            ${CIVS.map(c => `<button class="civ-tile" data-civ="${c.id}" style="--civ:${c.colors.primary};--civ2:${c.colors.secondary}">
              <div class="civ-emblem">${emblemSVG(c)}</div><div class="civ-tile-name">${esc(c.short)}</div></button>`).join('')}
          </div>
          <div class="civ-detail"></div>
        </div>
      </div>`);
    const detail = el.querySelector('.civ-detail');
    const show = (civ) => {
      sel = civ;
      el.querySelectorAll('.civ-tile').forEach(t => t.classList.toggle('on', t.dataset.civ === civ.id));
      const units = Object.entries(civ.roster);
      detail.style.setProperty('--civ', civ.colors.primary);
      detail.style.setProperty('--civ2', civ.colors.secondary);
      const countries = [...civ.countries].map(displayCountry).sort((a, b) => a.localeCompare(b));
      detail.innerHTML = `
        <div class="detail-head">
          <div class="civ-emblem big">${emblemSVG(civ)}</div>
          <div><h2>${esc(civ.name)}</h2><div class="civ-era">${esc(civ.era)} · ${esc(civ.period)}</div><div class="civ-peak">${esc(civ.peak)}</div></div>
        </div>
        <div class="map-wrap"><div class="map"></div><div class="map-tip" hidden></div>
          <div class="map-legend"><i></i> Territory held at greatest extent, shown on modern borders</div></div>
        <p class="civ-desc">${esc(civ.desc)}</p>
        <h3>Modern countries with former territory <span class="count">${countries.length + (civ.smallStates?.length || 0)}</span></h3>
        <div class="country-chips">${countries.map(c => `<span class="chip country">${esc(c)}</span>`).join('')}${(civ.smallStates || []).map(c => `<span class="chip country small">${esc(c)}</span>`).join('')}</div>
        <h3>Roster</h3>
        <div class="roster-preview">${units.map(([t, r]) => `<div class="unit-mini ${r.historical || s.mode === 'sandbox' ? '' : 'off'}" title="${esc(UNIT_TYPES[t].blurb)}">
          <span class="reg-icon">${UNIT_ICONS[t]}</span><span><b>${esc(r.name)}</b><small>${UNIT_TYPES[t].label}${r.historical ? '' : ' · sandbox only'}</small></span></div>`).join('')}</div>
        <div class="modal-actions"><button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-choose>Lead the ${esc(civ.short)}</button></div>`;
      renderWorldMap(detail.querySelector('.map'), civ, { width: 640, height: 340, tooltip: detail.querySelector('.map-tip') });
    };
    show(sel);
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-civ]');
      if (t) return show(civById(t.dataset.civ));
      if (e.target === el || e.target.closest('[data-close]')) return el.remove();
      if (e.target.closest('[data-choose]')) {
        const army = s.armies[team];
        if (army.civId !== sel.id) {
          army.civId = sel.id;
          const ok = new Set(availableUnits(sel, s.mode));
          const n = total(army);
          army.regiments = army.regiments.filter(r => ok.has(r.type));
          if (!army.regiments.length) army.regiments = presetRegiments(sel, 'balanced', n || 1600, s.mode);
        }
        el.remove();
        this.changed(team);
      }
    });
    const onKey = (e) => { if (e.key === 'Escape') { el.remove(); window.removeEventListener('keydown', onKey); } };
    window.addEventListener('keydown', onKey);
    this.root.append(el);
  }
}

export function opts(obj, cur) {
  return Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(v.name)}</option>`).join('');
}
