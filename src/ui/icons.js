// Small line icons for unit types.
const S = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const horse = '<path d="M5 19v-5l2-4 6-1 3-4 2 1-1 3 2 2-2 1-2-1-1 3v5"/><path d="M9 14v5"/>';

export const UNIT_ICONS = {
  spearman: S('<path d="M5 21 19 3"/><path d="M19 3l-1 4-3-3z" fill="currentColor"/><path d="M4 15l5 5"/>'),
  swordsman: S('<path d="M14 4l6 0 0 6-9 9-3-3z"/><path d="M5 15l4 4"/><path d="M4 20l2-2"/><path d="M6.5 12.5l5 5"/>'),
  archer: S('<path d="M6 3c8 3 8 15 0 18"/><path d="M6 3v18"/><path d="M3 12h16"/><path d="M19 12l-3-2m3 2-3 2"/>'),
  crossbowman: S('<path d="M4 9c4-4 12-4 16 0"/><path d="M12 6v14"/><path d="M4 9l8 4 8-4"/><path d="M10 18h4"/>'),
  horseman: S(horse),
  horseArcher: S(horse + '<path d="M17 3c2 2 2 6 0 8"/>'),
  lancer: S(horse + '<path d="M2 6l20 2"/>'),
  knight: S(horse + '<path d="M3 4h4v4c0 2-2 3-2 3s-2-1-2-3z"/>'),
  cannon: S('<circle cx="8" cy="16" r="4"/><path d="M8 16l12-7"/><path d="M11 12l10-6 1 2-10 6"/><path d="M14 20h7"/>')
};
