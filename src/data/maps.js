// Battlefields and lighting presets. Colours are linear-ish sRGB hex.

export const BATTLEFIELDS = {
  plains: {
    name: 'European Plains', hills: 6, mountains: 90, trees: 0.6, treeKind: 'broadleaf', grass: 1.0, rocks: 0.3,
    ground: ['#4a6a2a', '#5d7a33', '#6f8a3c'], dirt: '#6b5a3f', rock: '#77756d', grassTip: '#a9b860', fog: 1.0
  },
  steppe: {
    name: 'Mongolian Steppe', hills: 9, mountains: 70, trees: 0.04, treeKind: 'pine', grass: 1.2, rocks: 0.5,
    ground: ['#7d8441', '#94954f', '#a8a45d'], dirt: '#80694a', rock: '#857d70', grassTip: '#d2c47a', fog: 0.8
  },
  highlands: {
    name: 'Andean Highlands', hills: 16, mountains: 260, trees: 0.08, treeKind: 'pine', grass: 0.8, rocks: 1.4,
    ground: ['#5f6a35', '#77783f', '#7f6f48'], dirt: '#6d573b', rock: '#6d655c', grassTip: '#c2b56d', fog: 0.7
  },
  sahel: {
    name: 'West African Sahel', hills: 4, mountains: 40, trees: 0.25, treeKind: 'acacia', grass: 0.7, rocks: 0.3,
    ground: ['#a7834a', '#b8935a', '#9a7a45'], dirt: '#a4703f', rock: '#8a6a4e', grassTip: '#d9c27a', fog: 1.3
  },
  levant: {
    name: 'Levantine Hills', hills: 11, mountains: 110, trees: 0.12, treeKind: 'olive', grass: 0.35, rocks: 1.0,
    ground: ['#b39a6c', '#c2a878', '#a38a5c'], dirt: '#9c7d55', rock: '#b0a38d', grassTip: '#c9bb84', fog: 1.2
  },
  forest: {
    name: 'Forest Clearing', hills: 7, mountains: 80, trees: 1.6, treeKind: 'mixed', grass: 1.1, rocks: 0.4,
    ground: ['#3f5c25', '#4d6b2c', '#5a7433'], dirt: '#5b4a33', rock: '#6d6b64', grassTip: '#94a854', fog: 1.4
  }
};

// sun: elevation/azimuth in degrees. sky: params for three's Sky shader.
export const TIMES = {
  morning: { name: 'Morning', elev: 14, azim: 110, sun: '#ffe1b8', sunI: 3.0, hemiSky: '#b9d2f0', hemiGround: '#6b5a40', hemiI: 0.7, turbidity: 6, rayleigh: 1.6, mie: 0.006, fog: '#c9d3d8', fogD: 0.0016, exposure: 0.75 },
  noon: { name: 'Midday', elev: 58, azim: 160, sun: '#fff6e8', sunI: 3.4, hemiSky: '#c3dcf7', hemiGround: '#6b6045', hemiI: 0.8, turbidity: 3, rayleigh: 1.0, mie: 0.004, fog: '#c8d8e6', fogD: 0.0011, exposure: 0.62 },
  golden: { name: 'Golden Hour', elev: 7, azim: 245, sun: '#ffc27a', sunI: 3.2, hemiSky: '#a9bfe0', hemiGround: '#6e5235', hemiI: 0.55, turbidity: 9, rayleigh: 2.4, mie: 0.01, fog: '#d8b48c', fogD: 0.0018, exposure: 0.8 },
  overcast: { name: 'Overcast', elev: 35, azim: 200, sun: '#e6e9ee', sunI: 1.0, hemiSky: '#c5ccd4', hemiGround: '#5d5a50', hemiI: 1.25, turbidity: 18, rayleigh: 0.4, mie: 0.02, fog: '#a9b0b6', fogD: 0.0032, exposure: 0.78 },
  dusk: { name: 'Dusk', elev: 1.5, azim: 265, sun: '#ff9a5a', sunI: 1.9, hemiSky: '#6f7fae', hemiGround: '#3e3230', hemiI: 0.5, turbidity: 10, rayleigh: 3.0, mie: 0.012, fog: '#8f7f88', fogD: 0.0024, exposure: 0.95 }
};

export const GRAPHICS = {
  cinematic: { name: 'Cinematic', shadow: 4096, ao: true, bloom: true, grass: 220000, msaa: 4, pixelRatio: 1.5, trees: 1.3, lod: 1.6 },
  ultra: { name: 'Ultra', shadow: 4096, ao: true, bloom: true, grass: 150000, msaa: 4, pixelRatio: 1, trees: 1, lod: 1.3 },
  high: { name: 'High', shadow: 2048, ao: false, bloom: true, grass: 80000, msaa: 4, pixelRatio: 1, trees: 0.8, lod: 1 },
  large: { name: 'Large Battle', shadow: 2048, ao: false, bloom: false, grass: 30000, msaa: 2, pixelRatio: 1, trees: 0.6, lod: 0.7 }
};
