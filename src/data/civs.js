// Civilizations. `countries` uses the names in world-atlas countries-50m.json
// so the selection map can highlight them; `smallStates` lists modern states
// too small to appear on that map. Territory means "contained part of the
// empire at its greatest extent", not "the whole modern country".
//
// face: hair colours and style, chance of a moustache or full beard, chance
// and kind of face paint, and small adjustments to eye, nose and cheek shape.
//
// roster: unit type -> { name, historical }. historical:false units are only
// available in Sandbox mode.

export const DISPLAY_NAMES = {
  'Bosnia and Herz.': 'Bosnia and Herzegovina',
  'Macedonia': 'North Macedonia',
  "Côte d'Ivoire": "Côte d'Ivoire (Ivory Coast)",
  'United Kingdom': 'United Kingdom',
  'Czechia': 'Czech Republic'
};

export const CIVS = [
  {
    id: 'romans', name: 'Roman Empire', short: 'Romans',
    era: 'Imperial Rome', period: '27 BC – 476 AD', peak: 'Greatest extent, 117 AD under Trajan',
    capital: { name: 'Rome', lon: 12.5, lat: 41.9 },
    desc: 'Drilled legions of armoured swordsmen behind the curved scutum, supported by auxiliary archers, cavalry and field artillery.',
    countries: ['Italy', 'France', 'Spain', 'Portugal', 'United Kingdom', 'Belgium', 'Netherlands', 'Luxembourg', 'Switzerland', 'Austria', 'Germany', 'Hungary', 'Slovenia', 'Croatia', 'Bosnia and Herz.', 'Serbia', 'Montenegro', 'Kosovo', 'Albania', 'Macedonia', 'Greece', 'Bulgaria', 'Romania', 'Turkey', 'Cyprus', 'N. Cyprus', 'Syria', 'Lebanon', 'Israel', 'Palestine', 'Jordan', 'Iraq', 'Egypt', 'Libya', 'Tunisia', 'Algeria', 'Morocco', 'Armenia', 'Georgia', 'Azerbaijan', 'Saudi Arabia', 'Ukraine'],
    smallStates: ['Malta', 'San Marino', 'Monaco', 'Vatican City', 'Andorra', 'Liechtenstein'],
    colors: { primary: '#9e1b1b', secondary: '#d9a521', metal: '#b8b2a6', leather: '#6b4a2b', skin: ['#c99a76', '#b98563', '#d6ab88', '#a97a58', '#dcb594'] },
    style: { helmet: 'galea', shield: 'scutum', body: 'lorica', horseBarding: 'cloth' },
    face: { hair: ['#1e1712', '#2b1f16', '#3a2a1c', '#140f0b'], hairStyle: 'cropped', moustache: 'trim', moustacheP: 0.05, beardP: 0.2, paintP: 0, paint: null, shape: { eye: 1, nose: 1, cheek: 1 } },
    roster: {
      spearman: { name: 'Triarii', historical: true },
      swordsman: { name: 'Legionaries', historical: true },
      archer: { name: 'Sagittarii', historical: true },
      crossbowman: { name: 'Manuballistarii', historical: true },
      horseman: { name: 'Equites Alae', historical: true },
      horseArcher: { name: 'Equites Sagittarii', historical: true },
      lancer: { name: 'Contarii', historical: true },
      knight: { name: 'Cataphractarii', historical: true },
      cannon: { name: 'Bronze Cannons', historical: false }
    }
  },
  {
    id: 'celts', name: 'Celtic Tribes', short: 'Celts',
    era: 'Iron Age (La Tène)', period: 'c. 450 BC – 50 BC', peak: 'Greatest spread, c. 275 BC',
    capital: { name: 'Bibracte', lon: 4.03, lat: 46.92 },
    desc: 'Proud warrior bands with long iron swords, oval shields and chariot-age nobles. Ferocious at the charge, loose in formation.',
    countries: ['Ireland', 'United Kingdom', 'France', 'Belgium', 'Netherlands', 'Luxembourg', 'Switzerland', 'Germany', 'Austria', 'Czechia', 'Slovakia', 'Hungary', 'Slovenia', 'Croatia', 'Serbia', 'Bosnia and Herz.', 'Italy', 'Spain', 'Portugal', 'Poland', 'Romania', 'Bulgaria', 'Turkey'],
    smallStates: ['Liechtenstein', 'Andorra'],
    colors: { primary: '#2e6b3c', secondary: '#c8b26a', metal: '#a8a090', leather: '#5a3e25', skin: ['#e0bfa3', '#d6af8f', '#ebcdb4', '#e6c2a4', '#cfa585'] },
    style: { helmet: 'montefortino', shield: 'oval', body: 'tunic', horseBarding: 'none' },
    face: { hair: ['#b58a4a', '#c9a15e', '#8a4a22', '#a3602c', '#6b4a2a', '#d8bf86'], hairStyle: 'long', moustache: 'droop', moustacheP: 0.6, beardP: 0.2, paintP: 0.4, paint: { color: '#2c4f9e', pattern: 'woad' }, shape: { eye: 1, nose: 0.95, cheek: 1 } },
    roster: {
      spearman: { name: 'Spear Warband', historical: true },
      swordsman: { name: 'Oathsworn Swordsmen', historical: true },
      archer: { name: 'Hunters', historical: true },
      crossbowman: { name: 'Crossbowmen', historical: false },
      horseman: { name: 'Mounted Raiders', historical: true },
      horseArcher: { name: 'Horse Skirmishers', historical: false },
      lancer: { name: 'Noble Lancers', historical: true },
      knight: { name: 'Chieftain Guard', historical: true },
      cannon: { name: 'Cannons', historical: false }
    }
  },
  {
    id: 'mongols', name: 'Mongol Empire', short: 'Mongols',
    era: 'High Middle Ages', period: '1206 – 1368', peak: 'Greatest extent, 1279',
    capital: { name: 'Karakorum', lon: 102.8, lat: 47.2 },
    desc: 'The largest contiguous land empire in history. Horse archers by the thousand, heavy lancers to finish the job, and siege engineers taken from every conquered land.',
    countries: ['Mongolia', 'China', 'Russia', 'Kazakhstan', 'Kyrgyzstan', 'Uzbekistan', 'Turkmenistan', 'Tajikistan', 'Afghanistan', 'Pakistan', 'Iran', 'Iraq', 'Turkey', 'Georgia', 'Armenia', 'Azerbaijan', 'Ukraine', 'Belarus', 'Moldova', 'North Korea', 'South Korea', 'Syria'],
    smallStates: [],
    colors: { primary: '#22457f', secondary: '#c9a24a', metal: '#8d8a82', leather: '#5b3a22', skin: ['#c9a27c', '#b88f6a', '#d4ae88', '#a67e5c', '#c19670'] },
    style: { helmet: 'mongol', shield: 'roundSmall', body: 'lamellar', horseBarding: 'none' },
    face: { hair: ['#0e0b09', '#17120e', '#1f1914'], hairStyle: 'braids', moustache: 'thin', moustacheP: 0.55, beardP: 0.15, paintP: 0, paint: null, shape: { eye: 0.7, nose: 0.9, cheek: 1.08 } },
    roster: {
      spearman: { name: 'Militia Spearmen', historical: true },
      swordsman: { name: 'Sabre Infantry', historical: true },
      archer: { name: 'Foot Archers', historical: true },
      crossbowman: { name: 'Han Crossbowmen', historical: true },
      horseman: { name: 'Light Horse', historical: true },
      horseArcher: { name: 'Mangudai', historical: true },
      lancer: { name: 'Heavy Lancers', historical: true },
      knight: { name: 'Keshig Guard', historical: true },
      cannon: { name: 'Hand Bombards', historical: false }
    }
  },
  {
    id: 'mali', name: 'Mali Empire', short: 'Malians',
    era: 'Medieval West Africa', period: '1235 – 1670', peak: 'Greatest extent, c. 1350 under Mansa Musa’s successors',
    capital: { name: 'Niani', lon: -8.4, lat: 11.4 },
    desc: 'The empire of the Mansas. Mounted aristocrats with lances, disciplined spear and bow infantry, and enormous armies raised from the Sahel.',
    countries: ['Mali', 'Senegal', 'Gambia', 'Guinea', 'Guinea-Bissau', 'Mauritania', 'Niger', 'Burkina Faso', "Côte d'Ivoire"],
    smallStates: [],
    colors: { primary: '#c48a1a', secondary: '#f2ead7', metal: '#a89a80', leather: '#6a3f1f', skin: ['#5b3a24', '#6e4529', '#4a2e1c', '#3d2618', '#7a4e30'] },
    style: { helmet: 'wrap', shield: 'hide', body: 'robe', horseBarding: 'cloth' },
    face: { hair: ['#0b0807', '#14100c', '#1b1611'], hairStyle: 'wrapped', moustache: 'trim', moustacheP: 0.15, beardP: 0.45, paintP: 0, paint: null, shape: { eye: 1, nose: 1.15, cheek: 1 } },
    roster: {
      spearman: { name: 'Sofa Spearmen', historical: true },
      swordsman: { name: 'Donso Warriors', historical: true },
      archer: { name: 'Mandinka Archers', historical: true },
      crossbowman: { name: 'Crossbowmen', historical: false },
      horseman: { name: 'Farari Horsemen', historical: true },
      horseArcher: { name: 'Mounted Bowmen', historical: true },
      lancer: { name: 'Mansa Lancers', historical: true },
      knight: { name: 'Farima Royal Guard', historical: true },
      cannon: { name: 'Cannons', historical: false }
    }
  },
  {
    id: 'french', name: 'Kingdom of France', short: 'French',
    era: 'Late Middle Ages', period: '987 – 1515', peak: 'Royal domain c. 1490',
    capital: { name: 'Paris', lon: 2.35, lat: 48.86 },
    desc: 'Heavy plate knights and gendarmes, Genoese crossbowmen and the first great royal artillery train of Europe.',
    countries: ['France', 'Belgium'],
    smallStates: ['Monaco', 'Andorra (co-principality)'],
    colors: { primary: '#1d3a94', secondary: '#e2c044', metal: '#c3c6c9', leather: '#5e4026', skin: ['#e3c1a5', '#d8b293', '#eccbb1', '#cfa283', '#e8c6a8'] },
    style: { helmet: 'bascinet', shield: 'heater', body: 'plate', horseBarding: 'caparison' },
    face: { hair: ['#3b2a1b', '#5a4027', '#7d5a35', '#24190f', '#8a4a22'], hairStyle: 'bowl', moustache: 'trim', moustacheP: 0.15, beardP: 0.3, paintP: 0, paint: null, shape: { eye: 1, nose: 1, cheek: 1 } },
    roster: {
      spearman: { name: 'Pikemen', historical: true },
      swordsman: { name: 'Men-at-Arms', historical: true },
      archer: { name: 'Archers', historical: true },
      crossbowman: { name: 'Genoese Crossbowmen', historical: true },
      horseman: { name: 'Coustilliers', historical: true },
      horseArcher: { name: 'Mounted Archers', historical: false },
      lancer: { name: 'Gendarmes', historical: true },
      knight: { name: 'Royal Knights', historical: true },
      cannon: { name: 'Royal Culverins', historical: true }
    }
  },
  {
    id: 'crusaders', name: 'Crusader States', short: 'Crusaders',
    era: 'Crusades', period: '1099 – 1291', peak: 'Kingdom of Jerusalem and northern states, c. 1140',
    capital: { name: 'Jerusalem', lon: 35.23, lat: 31.78 },
    desc: 'Military orders in mail and great helms, sergeant spearmen and Italian crossbowmen holding the Levant against all comers.',
    countries: ['Israel', 'Palestine', 'Lebanon', 'Syria', 'Jordan', 'Turkey', 'Cyprus', 'N. Cyprus'],
    smallStates: [],
    colors: { primary: '#e6e1d4', secondary: '#a5161b', metal: '#9fa3a6', leather: '#5e4026', skin: ['#d9b796', '#c9a27f', '#e3c3a5', '#b98b66', '#a87a56'] },
    style: { helmet: 'greathelm', shield: 'kite', body: 'mail', horseBarding: 'caparison' },
    face: { hair: ['#3b2a1b', '#5a4027', '#24190f', '#8d6a3e', '#6e3a1e'], hairStyle: 'cropped', moustache: 'trim', moustacheP: 0.1, beardP: 0.7, paintP: 0, paint: null, shape: { eye: 1, nose: 1.05, cheek: 1 } },
    roster: {
      spearman: { name: 'Sergeant Spearmen', historical: true },
      swordsman: { name: 'Men-at-Arms', historical: true },
      archer: { name: 'Archers', historical: true },
      crossbowman: { name: 'Pisan Crossbowmen', historical: true },
      horseman: { name: 'Turcopoles', historical: true },
      horseArcher: { name: 'Turcopole Archers', historical: true },
      lancer: { name: 'Hospitaller Lancers', historical: true },
      knight: { name: 'Templar Knights', historical: true },
      cannon: { name: 'Cannons', historical: false }
    }
  },
  {
    id: 'incas', name: 'Inca Empire', short: 'Incas',
    era: 'Tawantinsuyu', period: '1438 – 1533', peak: 'Greatest extent, c. 1525',
    capital: { name: 'Cusco', lon: -71.97, lat: -13.53 },
    desc: 'Tawantinsuyu, the realm of the four quarters. Massed spear and mace infantry, slingers and archers from the Antisuyu, moving on the finest road network in the Americas.',
    countries: ['Peru', 'Bolivia', 'Ecuador', 'Chile', 'Argentina', 'Colombia'],
    smallStates: [],
    colors: { primary: '#b5402a', secondary: '#e8b730', metal: '#c99a3a', leather: '#6b4628', skin: ['#a8724e', '#9a6544', '#b57d57', '#8c5a3c', '#bf8862'] },
    style: { helmet: 'inca', shield: 'squareSmall', body: 'unku', horseBarding: 'none' },
    face: { hair: ['#0b0908', '#120e0b', '#18130f'], hairStyle: 'bob', moustache: 'thin', moustacheP: 0, beardP: 0, paintP: 0, paint: null, shape: { eye: 0.85, nose: 1.05, cheek: 1.05 } },
    roster: {
      spearman: { name: 'Hatun Runa Spearmen', historical: true },
      swordsman: { name: 'Champi Macemen', historical: true },
      archer: { name: 'Antisuyu Archers', historical: true },
      crossbowman: { name: 'Crossbowmen', historical: false },
      horseman: { name: 'Riders', historical: false },
      horseArcher: { name: 'Horse Archers', historical: false },
      lancer: { name: 'Lancers', historical: false },
      knight: { name: 'Knights', historical: false },
      cannon: { name: 'Cannons', historical: false }
    }
  },
  {
    id: 'mapuche', name: 'Mapuche', short: 'Mapuche',
    era: 'Arauco War', period: '1550 – 1883', peak: 'Free Araucanía and Puelmapu, c. 1700',
    capital: { name: 'Araucanía', lon: -72.6, lat: -38.7 },
    desc: 'Never conquered by the Inca or Spain for three centuries. Long-lance infantry, clubmen and some of the finest light cavalry of the Americas.',
    countries: ['Chile', 'Argentina'],
    smallStates: [],
    colors: { primary: '#1c2c55', secondary: '#c8ccd4', metal: '#b9bdc4', leather: '#4e3420', skin: ['#a87652', '#9b6a48', '#b4815d', '#8e5e40', '#b98a64'] },
    style: { helmet: 'band', shield: 'round', body: 'poncho', horseBarding: 'none' },
    face: { hair: ['#0b0908', '#120e0b', '#18130f'], hairStyle: 'long', moustache: 'thin', moustacheP: 0.08, beardP: 0, paintP: 0.3, paint: { color: '#8e1f1a', pattern: 'band' }, shape: { eye: 0.85, nose: 1.05, cheek: 1.05 } },
    roster: {
      spearman: { name: 'Weichafe Lancemen', historical: true },
      swordsman: { name: 'Macana Warriors', historical: true },
      archer: { name: 'Archers', historical: true },
      crossbowman: { name: 'Crossbowmen', historical: false },
      horseman: { name: 'Mapuche Riders', historical: true },
      horseArcher: { name: 'Horse Archers', historical: false },
      lancer: { name: 'Lancer Cavalry', historical: true },
      knight: { name: 'Toqui Guard', historical: false },
      cannon: { name: 'Cannons', historical: false }
    }
  }
];

export const civById = id => CIVS.find(c => c.id === id);

export function availableUnits(civ, mode) {
  return Object.entries(civ.roster)
    .filter(([, r]) => mode === 'sandbox' || r.historical)
    .map(([type]) => type);
}

export const displayCountry = n => DISPLAY_NAMES[n] || n;
