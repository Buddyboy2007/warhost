// SVG world map of modern borders that highlights the countries an empire
// held land in. Uses Natural Earth 1:50m data (world-atlas) and d3-geo.

import { geoNaturalEarth1, geoPath, geoGraticule10, geoArea, geoCentroid, geoDistance } from 'd3-geo';
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { displayCountry } from '../data/civs.js';

// Fixed frames [[west, south], [east, north]] for empires whose modern
// countries stretch far beyond the historic territory (e.g. all of Russia).
const MAP_FRAMES = {
  mongols: [[22, 18], [135, 60]]
};

let FEATURES = null;
function features() {
  if (!FEATURES) FEATURES = feature(world, world.objects.countries).features.filter(f => f.properties.name !== 'Antarctica');
  return FEATURES;
}

export function countryNames() { return new Set(features().map(f => f.properties.name)); }

/**
 * Render a map of `civ` into `el`. Countries in civ.countries (and smallStates)
 * are filled in the civ colour; the rest of the world is shown faintly.
 */
export function renderWorldMap(el, civ, { width = 640, height = 360, tooltip } = {}) {
  const held = new Set([...civ.countries, ...(civ.smallStates || [])]);
  const all = features();
  const heldF = all.filter(f => held.has(f.properties.name));
  const proj = geoNaturalEarth1();
  // fit to the empire, then zoom out for context
  // overseas territories (e.g. French Guiana) would stretch the frame
  const box = MAP_FRAMES[civ.id];
  const fitTo = box
    ? { type: 'MultiPoint', coordinates: [box[0], [box[1][0], box[0][1]], box[1], [box[0][0], box[1][1]]] }
    : clipOverseas({ type: 'FeatureCollection', features: heldF });
  proj.fitExtent([[width * 0.2, height * 0.16], [width * 0.8, height * 0.86]], fitTo);
  const s = proj.scale();
  proj.scale(Math.min(s, 1400));
  const path = geoPath(proj);
  const grat = path(geoGraticule10());
  const col = civ.colors.primary, sec = civ.colors.secondary;

  let svg = `<svg class="worldmap" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="sea" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#1c2a33"/><stop offset="1" stop-color="#0b1116"/></radialGradient>
      <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="${col}"/><line x1="0" y1="0" x2="0" y2="5" stroke="${sec}" stroke-opacity=".25" stroke-width="2"/></pattern>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#sea)"/>
    <path d="${grat}" fill="none" stroke="#ffffff" stroke-opacity=".05" stroke-width=".6"/>
    <g class="land">`;
  for (const f of all) {
    const d = path(f);
    if (!d) continue;
    const name = f.properties.name;
    const h = held.has(name);
    svg += `<path d="${d}" data-name="${escapeAttr(name)}" class="${h ? 'held' : 'other'}" fill="${h ? 'url(#hatch)' : '#2b3237'}" stroke="${h ? sec : '#46505a'}" stroke-width="${h ? 0.7 : 0.4}" stroke-opacity="${h ? 0.9 : 0.8}"/>`;
  }
  svg += `</g>`;
  const cap = proj([civ.capital.lon, civ.capital.lat]);
  if (cap) {
    svg += `<g class="capital" transform="translate(${cap[0].toFixed(1)} ${cap[1].toFixed(1)})">
      <circle r="9" fill="none" stroke="${sec}" stroke-width="1.5" opacity=".6"><animate attributeName="r" values="5;14;5" dur="2.6s" repeatCount="indefinite"/><animate attributeName="opacity" values=".8;0;.8" dur="2.6s" repeatCount="indefinite"/></circle>
      <path d="M0 -6 L1.8 -1.8 L6 0 L1.8 1.8 L0 6 L-1.8 1.8 L-6 0 L-1.8 -1.8Z" fill="#fff" stroke="${col}" stroke-width=".8" filter="url(#glow)"/>
      <text x="9" y="4" class="cap-label">${civ.capital.name}</text>
    </g>`;
  }
  svg += `</svg>`;
  el.innerHTML = svg;

  if (tooltip) {
    const svgEl = el.querySelector('svg');
    svgEl.addEventListener('mousemove', (e) => {
      const n = e.target?.dataset?.name;
      if (!n) { tooltip.hidden = true; return; }
      tooltip.hidden = false;
      tooltip.textContent = displayCountry(n) + (held.has(n) ? ' — held territory' : '');
      tooltip.classList.toggle('held', held.has(n));
      const r = el.getBoundingClientRect();
      tooltip.style.left = (e.clientX - r.left + 14) + 'px';
      tooltip.style.top = (e.clientY - r.top + 10) + 'px';
    });
    svgEl.addEventListener('mouseleave', () => { tooltip.hidden = true; });
  }
  return { held: heldF.map(f => f.properties.name) };
}

// Drop far-flung polygons (overseas territories) from the fitting set so the
// frame shows the heartland: keep parts within ~25 degrees of the largest one.
function clipOverseas(fc) {
  const out = fc.features.map(f => {
    if (f.geometry.type !== 'MultiPolygon') return f;
    const polys = f.geometry.coordinates.map(c => ({ type: 'Polygon', coordinates: c }));
    let main = polys[0], best = -1;
    for (const p of polys) { const a = geoArea(p); if (a > best) { best = a; main = p; } }
    const mc = geoCentroid(main);
    const keep = polys.filter(p => geoDistance(geoCentroid(p), mc) < 0.45).map(p => p.coordinates);
    return { ...f, geometry: { type: 'MultiPolygon', coordinates: keep } };
  });
  return { type: 'FeatureCollection', features: out };
}

function escapeAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
