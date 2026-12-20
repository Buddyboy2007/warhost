// Sound settings: Master, Music and Effects sliders plus a mute toggle.
// One panel for the whole app; the menu shows a corner button for it and the
// battle HUD opens it from its ♪ button. M mutes everywhere.

const SLIDERS = [
  ['master', 'Master'],
  ['music', 'Music'],
  ['sfx', 'Battle & weather']
];

const pct = (v) => Math.round(v * 100);

/** Panel markup for the given settings (pure, so it can be tested without a DOM). */
export function audioPanelHTML(s) {
  return `
    <div class="audio-head">
      <b>Sound</b>
      <button class="audio-mute${s.muted ? ' on' : ''}" data-mute aria-pressed="${s.muted}" title="Mute all (M)">${s.muted ? 'Muted' : 'Mute'}</button>
    </div>
    ${SLIDERS.map(([k, label]) => `
    <label class="audio-row">
      <span>${label}</span>
      <input type="range" min="0" max="100" step="1" value="${pct(s[k])}" data-k="${k}" aria-label="${label} volume"${s.muted ? ' disabled' : ''} />
      <output data-out="${k}">${pct(s[k])}</output>
    </label>`).join('')}`;
}

export class AudioPanel {
  constructor(engine, parent = document.body) {
    this.engine = engine;
    this.el = document.createElement('div');
    this.el.className = 'audio-panel';
    this.el.hidden = true;
    this.btn = document.createElement('button');
    this.btn.className = 'audio-fab icon-btn';
    this.btn.title = 'Sound (M to mute)';
    this.btn.textContent = '♪';
    this.btn.addEventListener('click', () => this.toggle());
    parent.append(this.btn, this.el);
    this.render();
    this.el.addEventListener('input', (e) => {
      const k = e.target.dataset?.k;
      if (!k) return;
      const v = +e.target.value / 100;
      this.engine.update({ [k]: v });
      this.el.querySelector(`[data-out="${k}"]`).textContent = pct(v);
    });
    this.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-mute]')) this.toggleMute();
    });
    this.onDoc = (e) => {
      if (!this.el.hidden && !this.el.contains(e.target) && !e.target.closest?.('.audio-fab, [data-act="sound"]')) this.close();
    };
    document.addEventListener('pointerdown', this.onDoc);
  }

  render() {
    this.el.innerHTML = audioPanelHTML(this.engine.settings);
    this.btn.classList.toggle('off', this.engine.settings.muted);
  }

  get muted() { return this.engine.settings.muted; }

  toggleMute() {
    this.engine.toggleMute();
    this.render();
    this.onChange?.(this.muted);
    return this.muted;
  }

  toggle() { this.el.hidden ? this.open() : this.close(); }
  open() { this.render(); this.el.hidden = false; }
  close() { this.el.hidden = true; }
}
