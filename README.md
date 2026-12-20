# Warhost: Empires Battle Simulator

Build two armies from history's empires, then watch thousands of soldiers fight
it out under AI command. Warhost is a desktop app (Electron + Three.js). It also
runs in any WebGL2 browser.

![Title screen](docs/title.jpg)

| | |
|---|---|
| ![Roman legion against Celtic warbands](docs/battle-legion.jpg) | ![French knights charging Mongol cavalry](docs/battle-knights.jpg) |

## Features

- **Eight empires:** Roman Empire, Celtic Tribes, Mongol Empire, Mali Empire,
  Kingdom of France, Crusader States, Inca Empire and the Mapuche. Each has
  its own colours, armour, shields, emblem and unit names.
- **Territory map:** when you pick an empire, a world map highlights every
  modern country where it held land at its greatest extent, and lists them.
- **Nine unit types:** spearmen, swordsmen with shields, archers,
  crossbowmen, horsemen, horse archers, lancers (cavalry with spears),
  knights (cavalry with swords and shields) and cannons.
- **Counters:** spears beat cavalry, cavalry runs down archers, swords
  break spear lines, armour and armour-piercing weapons matter, and cannons hit
  everything.
- **Historical or Sandbox:** Historical limits each empire to the troops it
  actually fielded. Sandbox opens the full roster to every empire.
- **Morale and routing:** units that take heavy losses break and flee.
- **Up to 15,000 soldiers per army**, with instanced, animated models.
- **Graphics:** shadows, ambient occlusion, bloom, filmic tone mapping,
  wind-blown grass, dust, gunsmoke, arrow trails and blood. There are four
  presets, from Cinematic to Large battle.
- **Cameras:** Tactical (RTS), Free fly, Cinematic (automatic shots of the
  action), Follow and First person. Click any soldier to follow them.
- **Battle report:** losses, kills and routed men for every unit type.

## Running it

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
npm install
npm run app        # build and open the desktop app
```

Other commands:

| Command | What it does |
|---|---|
| `npm run dev` | Run in the browser at http://localhost:5173 with live reload |
| `npm run app:dev` | Desktop window loading the dev server (start `npm run dev` first) |
| `npm run dist` | Package a Linux AppImage into `release/` |
| `npm run dist:win` | Package a Windows installer into `release/` |
| `npm test` | Run the test suite |
| `node scripts/bench.js 5000` | Headless benchmark with 5,000 soldiers per side |
| `npm run smoke` | Launch the built app, save a screenshot, exit non-zero on errors |

If `npm run app` says Electron failed to install, run
`node node_modules/electron/install.js`. Some npm setups skip the step that
downloads Electron.

## Controls

| Key | Action |
|---|---|
| WASD / arrows | Pan the camera (Tactical) or fly (Free) |
| Q / E | Rotate the camera |
| Mouse wheel | Zoom |
| Right-drag | Rotate (Tactical) or look around (Free) |
| R / F | Up / down (Free) |
| Click a soldier | Follow them |
| 1 / 2 / 3 | Tactical / Free / Cinematic camera |
| V | Swap between Follow and First person |
| C | Cinematic camera |
| Space | Pause |
| [ / ] | Slower / faster (0.25x to 4x) |
| T | Slow motion |
| H | Hide the interface |
| F1 | Help |
| F11 | Full screen (desktop app) |
| Esc | Back to the Tactical camera |

## Project layout

```
src/data      empires, unit stats and counters, battlefields, graphics presets
src/game      battle simulation (deterministic, no rendering) and terrain
src/render    Three.js scene, procedural models, instanced units, effects, cameras
src/ui        menus, empire picker, world map, HUD, emblems
electron      desktop shell
test          vitest suite (data, simulation, presets, models)
```

All models, emblems and artwork are generated in code. Map data comes from
[Natural Earth](https://www.naturalearthdata.com/) through `world-atlas`, which is in the public domain.
Territory is approximate: a country is listed if the empire held part of it.

## License

MIT
