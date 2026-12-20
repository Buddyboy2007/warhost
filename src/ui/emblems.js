// Original SVG emblems drawn from historical motifs (no game or brand art).

const wrap = (bg, fg, body, ring) => `
<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <radialGradient id="g" cx="50%" cy="38%" r="70%">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".25"/>
    </radialGradient>
  </defs>
  <path d="M50 3 L91 18 V52 C91 75 72 90 50 97 C28 90 9 75 9 52 V18 Z" fill="${bg}" stroke="${ring}" stroke-width="3"/>
  <path d="M50 3 L91 18 V52 C91 75 72 90 50 97 C28 90 9 75 9 52 V18 Z" fill="url(#g)"/>
  <g fill="${fg}" stroke="${fg}">${body}</g>
</svg>`;

const laurel = (() => {
  let s = '';
  for (let i = 0; i < 7; i++) {
    const a = (200 + i * 20) * Math.PI / 180, b = (-20 - i * 20) * Math.PI / 180;
    for (const [ang, flip] of [[a, 1], [b, -1]]) {
      const x = 50 + Math.cos(ang) * 24, y = 54 + Math.sin(ang) * 24;
      s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="3.2" ry="7" transform="rotate(${(ang * 180 / Math.PI + 90 * flip).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})" stroke="none"/>`;
    }
  }
  return s;
})();

function star(cx, cy, n, r1, r2, rot = -Math.PI / 2) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = rot + (i * Math.PI) / n;
    d += (i ? 'L' : 'M') + (cx + Math.cos(a) * r).toFixed(1) + ' ' + (cy + Math.sin(a) * r).toFixed(1);
  }
  return d + 'Z';
}

const sunRays = (() => {
  let s = '';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const w = i % 2 ? 26 : 30;
    s += `<path d="M${(50 + Math.cos(a - 0.09) * 15).toFixed(1)} ${(50 + Math.sin(a - 0.09) * 15).toFixed(1)} L${(50 + Math.cos(a) * w).toFixed(1)} ${(50 + Math.sin(a) * w).toFixed(1)} L${(50 + Math.cos(a + 0.09) * 15).toFixed(1)} ${(50 + Math.sin(a + 0.09) * 15).toFixed(1)}Z" stroke="none"/>`;
  }
  return s;
})();

export const EMBLEMS = {
  romans: (c) => wrap(c.primary, c.secondary, `
    ${laurel}
    <path d="M50 30 L56 44 L70 40 L60 52 L66 66 L50 58 L34 66 L40 52 L30 40 L44 44 Z" stroke="none"/>
    <circle cx="50" cy="50" r="5" fill="${c.primary}" stroke="none"/>`, c.secondary),
  celts: (c) => wrap(c.primary, c.secondary, `
    <g fill="none" stroke-width="5" stroke-linecap="round">
      <path d="M50 50 C50 34 66 30 70 42 C73 52 62 56 58 50"/>
      <path d="M50 50 C36 58 30 74 42 76 C52 77 52 66 46 64" />
      <path d="M50 50 C64 58 80 52 74 40" transform="rotate(240 50 50) translate(0 0)"/>
    </g>
    <circle cx="50" cy="50" r="4" stroke="none"/>
    <circle cx="50" cy="52" r="33" fill="none" stroke-width="2"/>`, c.secondary),
  mongols: (c) => wrap(c.primary, c.secondary, `
    <path d="M50 20 C54 28 58 30 56 36 C55 40 52 40 50 44 C48 40 45 40 44 36 C42 30 46 28 50 20Z" stroke="none"/>
    <circle cx="50" cy="54" r="8" stroke="none"/>
    <path d="M34 64 A16 16 0 0 0 66 64 A13 13 0 0 1 34 64Z" stroke="none"/>
    <rect x="30" y="72" width="40" height="5" stroke="none"/>
    <rect x="22" y="40" width="5" height="38" stroke="none"/><rect x="73" y="40" width="5" height="38" stroke="none"/>`, c.secondary),
  mali: (c) => wrap(c.primary, c.secondary, `
    ${sunRays}
    <circle cx="50" cy="50" r="13" stroke="none"/>
    <ellipse cx="50" cy="50" rx="5" ry="8" fill="${c.primary}" stroke="none"/>
    <path d="M50 44 V56" stroke="${c.secondary}" stroke-width="1.5"/>`, c.secondary),
  french: (c) => wrap(c.primary, c.secondary, `
    <path d="M50 18 C58 28 60 38 54 48 L56 50 C64 40 78 40 78 50 C78 58 70 62 64 56 C70 58 72 52 68 50 C64 48 58 52 56 56 L60 60 H40 L44 56 C42 52 36 48 32 50 C28 52 30 58 36 56 C30 62 22 58 22 50 C22 40 36 40 44 50 L46 48 C40 38 42 28 50 18Z" stroke="none"/>
    <rect x="34" y="60" width="32" height="5" rx="1" stroke="none"/>
    <path d="M46 65 L50 80 L54 65Z" stroke="none"/>`, c.secondary),
  crusaders: (c) => wrap(c.primary, c.secondary, `
    <path d="M44 20 H56 V44 H80 V56 H56 V82 H44 V56 H20 V44 H44Z" stroke="none"/>
    <path d="M40 20 H60 M40 82 H60 M20 40 V60 M80 40 V60" stroke-width="4"/>`, c.secondary),
  incas: (c) => wrap(c.primary, c.secondary, `
    ${sunRays}
    <circle cx="50" cy="50" r="15" stroke="none"/>
    <g fill="${c.primary}" stroke="none">
      <circle cx="44.5" cy="47" r="2.2"/><circle cx="55.5" cy="47" r="2.2"/>
      <path d="M49 49 h2 v5 h-2z"/><path d="M43 57 Q50 62 57 57 Q50 59 43 57Z"/>
    </g>`, c.secondary),
  mapuche: (c) => wrap(c.primary, c.secondary, `
    <path d="${star(50, 50, 8, 33, 18)}" stroke="none"/>
    <path d="${star(50, 50, 8, 14, 8, -Math.PI / 2 + Math.PI / 8)}" fill="${c.primary}" stroke="none"/>
    <circle cx="50" cy="50" r="4" stroke="none"/>`, c.secondary)
};

export function emblemSVG(civ) {
  return (EMBLEMS[civ.id] || EMBLEMS.romans)(civ.colors);
}
