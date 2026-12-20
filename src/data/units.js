// Unit archetypes shared by every civilization. Civs rename and restyle them
// (see civs.js) but the combat numbers live here so balance stays in one place.
//
// cls drives the counter matrix: spear, sword, ranged, cav, siege.
// Distances are metres, times seconds, speeds metres/second.

export const UNIT_TYPES = {
  spearman: {
    label: 'Spearmen', cls: 'spear', mounted: false,
    hp: 100, armor: 3, skill: 0.55, damage: 14, ap: 0.15, reach: 2.4, cooldown: 1.1,
    walk: 1.6, run: 4.2, radius: 0.42, mass: 1, morale: 70, shield: 0.15,
    brace: 2.6, // multiplier vs. a cavalry charge hitting their front
    attack: 'thrust', weapon: 'spear',
    blurb: 'Anti-cavalry line infantry. Braced spears wreck charging horses.'
  },
  swordsman: {
    label: 'Sword & Shield', cls: 'sword', mounted: false,
    hp: 115, armor: 6, skill: 0.62, damage: 19, ap: 0.2, reach: 1.5, cooldown: 0.9,
    walk: 1.5, run: 4.0, radius: 0.42, mass: 1.05, morale: 78, shield: 0.45,
    attack: 'swing', weapon: 'sword',
    blurb: 'Armoured frontline. Shields stop arrows and spear points.'
  },
  archer: {
    label: 'Archers', cls: 'ranged', mounted: false,
    hp: 70, armor: 1, skill: 0.4, damage: 7, ap: 0.05, reach: 1.2, cooldown: 1.0,
    walk: 1.6, run: 4.4, radius: 0.4, mass: 0.9, morale: 55, shield: 0,
    ranged: { damage: 17, ap: 0.15, range: 85, cooldown: 2.4, speed: 48, spread: 0.035, arc: 'high', projectile: 'arrow', ammo: 40 },
    attack: 'bow', weapon: 'bow',
    blurb: 'Long range volleys that thin out infantry before contact.'
  },
  crossbowman: {
    label: 'Crossbowmen', cls: 'ranged', mounted: false,
    hp: 85, armor: 3, skill: 0.42, damage: 8, ap: 0.05, reach: 1.2, cooldown: 1.0,
    walk: 1.5, run: 4.0, radius: 0.4, mass: 0.95, morale: 60, shield: 0,
    ranged: { damage: 34, ap: 0.65, range: 70, cooldown: 4.6, speed: 72, spread: 0.02, arc: 'low', projectile: 'bolt', ammo: 30 },
    attack: 'crossbow', weapon: 'crossbow',
    blurb: 'Slow to reload, but bolts punch through heavy armour.'
  },
  horseman: {
    label: 'Light Cavalry', cls: 'cav', mounted: true,
    hp: 165, armor: 3, skill: 0.55, damage: 15, ap: 0.15, reach: 1.9, cooldown: 1.0,
    walk: 3.2, run: 12.5, radius: 0.95, mass: 4, morale: 62, shield: 0.1,
    charge: 32, attack: 'swing', weapon: 'sword', cycle: true,
    blurb: 'Fast raiders. Run down archers, hit-and-run the flanks.'
  },
  horseArcher: {
    label: 'Horse Archers', cls: 'cav', mounted: true,
    hp: 150, armor: 2, skill: 0.5, damage: 10, ap: 0.1, reach: 1.8, cooldown: 1.0,
    walk: 3.2, run: 12.5, radius: 0.95, mass: 4, morale: 60, shield: 0,
    ranged: { damage: 14, ap: 0.15, range: 65, cooldown: 2.2, speed: 46, spread: 0.05, arc: 'low', projectile: 'arrow', ammo: 35 },
    charge: 12, attack: 'bow', weapon: 'bow', skirmish: true,
    blurb: 'Shoots on the move and refuses to stand and fight.'
  },
  lancer: {
    label: 'Lance Cavalry', cls: 'cav', mounted: true,
    hp: 185, armor: 5, skill: 0.58, damage: 16, ap: 0.3, reach: 2.9, cooldown: 1.15,
    walk: 3.0, run: 11.5, radius: 1.0, mass: 4.4, morale: 72, shield: 0.15,
    charge: 60, attack: 'thrust', weapon: 'lance', cycle: true,
    blurb: 'Devastating couched-lance charge, then wheels away to charge again.'
  },
  knight: {
    label: 'Knights', cls: 'cav', mounted: true,
    hp: 240, armor: 10, skill: 0.7, damage: 23, ap: 0.35, reach: 1.9, cooldown: 0.95,
    walk: 2.8, run: 10.5, radius: 1.0, mass: 5, morale: 88, shield: 0.4,
    charge: 45, attack: 'swing', weapon: 'sword',
    blurb: 'Heavy armoured cavalry with sword and shield. Holds the melee.'
  },
  cannon: {
    label: 'Cannons', cls: 'siege', mounted: false,
    hp: 260, armor: 6, skill: 0.2, damage: 6, ap: 0, reach: 1.5, cooldown: 1.4,
    walk: 0.9, run: 1.2, radius: 1.3, mass: 8, morale: 65, shield: 0,
    ranged: { damage: 120, ap: 0.9, range: 240, cooldown: 11, speed: 105, spread: 0.012, arc: 'cannon', projectile: 'ball', ammo: 60, splash: 1.1 },
    attack: 'cannon', weapon: 'cannon',
    blurb: 'Iron shot ploughs through ranks. Helpless if caught up close.'
  }
};

export const UNIT_ORDER = ['spearman', 'swordsman', 'archer', 'crossbowman', 'horseman', 'horseArcher', 'lancer', 'knight', 'cannon'];

// Counter matrix: damage multiplier for ATTACKER class (row) vs DEFENDER class (col).
// Strong = 1.5, Neutral = 1, Weak = 0.7. Siege hits everything hard.
const S = 1.5, N = 1, W = 0.7;
export const COUNTER = {
  spear:  { spear: N, sword: W, ranged: N, cav: 2.0, siege: S },
  sword:  { spear: S, sword: N, ranged: S, cav: W, siege: S },
  ranged: { spear: S, sword: N, ranged: N, cav: W, siege: N },
  cav:    { spear: W, sword: N, ranged: 2.0, cav: N, siege: S },
  siege:  { spear: S, sword: S, ranged: S, cav: S, siege: N }
};

/** Damage one hit does after counters, armour and armour piercing. Pure, so it is tested. */
export function computeDamage(base, ap, attackerCls, defender, rand = 0.5) {
  const mult = COUNTER[attackerCls][defender.cls];
  const armor = defender.armor * (1 - ap);
  const raw = Math.max(base * 0.15, base - armor * 1.6);
  return raw * mult * (0.8 + rand * 0.4);
}
