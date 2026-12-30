<h1 align="center">Rustfront</h1>

<p align="center"><b>Take the flags. Run the factories. Storm the fort.</b><br>
A fast, funny robot RTS that runs in your browser.</p>

<h3 align="center"><a href="https://rustfront.monkeysteam.com">▶ Play now in your browser</a></h3>

<p align="center"><b>English</b> · <a href="README.tr.md">Türkçe</a></p>

<p align="center">
<a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-ffb13b"></a>
<img alt="Made with three.js" src="https://img.shields.io/badge/three.js-WebGPU%20%2B%20WebGL%202-2f7ff0">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178c6">
<a href="#contributing"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-3fb950"></a>
</p>

![Cobalt robots and an Anvil tank hold the line against Crimson](docs/hero.jpg)

There is no gold, no wood and no mining. Two robot armies fight over thirteen territories, and every territory counts:
send a robot to the flag and the whole zone is yours, factory included. The more land you hold, the faster all your factories work.
Battles start in seconds and usually end in minutes.

Rustfront is a tribute to the pace and humour of *Z* (1996), with original characters, models, map, music and code.

**Built entirely with AI.** The code, 3D models, map, music and the Colonel's lines were all made by AI under human direction.

## Highlights

- **Territory is the economy.** Capture a zone and production speeds up. Lose one and it slows down, sometimes mid-battle.
- **Steal anything with wheels.** Empty vehicles are up for grabs. Snipe a driver and the tank is anyone's.
- **Colonel Piston.** An animated 3D robot commander who talks, lip-syncs, panics and has 84 lines of unhelpful advice.
- **An opponent that plays fair.** The AI uses the same commands you do. It raids empty zones, retreats, hijacks vehicles and storms forts, at three difficulty levels.
- **Browser graphics, pushed.** WebGPU rendering with ambient occlusion, soft shadows, bloom, procedural machines, wrecks and collapsing bridges.
- **Desktop and touch.** Mouse, keyboard and phone layouts.

<table>
<tr>
<td width="74%"><img src="docs/hud.jpg" alt="In battle: a Hopper guarding the island, factory timers and the radar"></td>
<td width="26%"><img src="docs/phone.jpg" alt="The same battle on a phone"></td>
</tr>
</table>

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
npm install
npm run dev
```

Open <http://localhost:5178>. The game is tested in Chrome; current versions of Edge, Safari and Firefox should work too. Browsers without WebGPU fall back to WebGL 2.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Type-check and build the static site into `dist/` |
| `npm run preview` | Serve the built site locally |
| `npm test` | Rule and determinism tests |

Add `?q=low`, `medium`, `high` or `ultra` to the address to force a graphics level, or `?gl` to force WebGL 2.

## How to play

Destroy the enemy headquarters, or batter it below half health and walk infantry in.

| Mouse and keyboard | Action |
| --- | --- |
| Drag | Select a group |
| Double-click | Select all of a kind |
| Right-click | Move, attack, capture, board or repair, depending on the target |
| `Shift` + right-click | Queue the order |
| `A` / `M` | Attack-move / move |
| `D` / `R` / `S` | Defend / retreat to repairs / stop |
| `G` | Get out of the vehicle |
| `Q` / `Tab` | Whole army / next idle unit |
| `Ctrl` + `1`-`9` | Save a control group. The number alone recalls it. |
| Arrows, screen edge, right-drag | Move the camera |
| Wheel, `[` and `]` | Zoom, rotate |
| `Space` / `H` | Jump to the last event / jump home |

| Touch | Action |
| --- | --- |
| Tap | Select a robot, then tap a target to give the order |
| Hold and drag | Select a group |
| Drag | Move the camera |
| Pinch and twist | Zoom and rotate |

## The army

| | Unit | Role | Factory | |
| :-: | --- | --- | --- | --- |
| <img src="docs/units/flea.png" width="56" alt=""> | **Flea** | Scout | HQ, Robot | Fast, nosy, made of tin foil. Grabs flags before anyone notices. |
| <img src="docs/units/bolt.png" width="56" alt=""> | **Bolt** | Light infantry | HQ, Robot | Cheap, cheerful and delivered in threes. |
| <img src="docs/units/sledge.png" width="56" alt=""> | **Sledge** | Heavy assault | HQ, Robot | Walking boiler with a rotary gun. Does not do stairs. |
| <img src="docs/units/scorch.png" width="56" alt=""> | **Scorch** | Flamethrower | Robot | Everyone invited to the barbecue. Nobody leaves. |
| <img src="docs/units/fuse.png" width="56" alt=""> | **Fuse** | Rocketeer | Robot | Tank problem? Fuse solution. Stand back. |
| <img src="docs/units/needle.png" width="56" alt=""> | **Needle** | Sniper | Robot | Evicts drivers from their vehicles. Very politely. |
| <img src="docs/units/spanner.png" width="56" alt=""> | **Spanner** | Engineer | HQ, Robot | Fixes tanks, bridges and other people's mistakes. |
| <img src="docs/units/hopper.png" width="56" alt=""> | **Hopper** | Light armour | Vehicle | Four wheels, one gun, zero brakes. |
| <img src="docs/units/bruiser.png" width="56" alt=""> | **Bruiser** | Battle tank | Vehicle | The answer to most questions, at 90 millimetres. |
| <img src="docs/units/anvil.png" width="56" alt=""> | **Anvil** | Heavy tank | Vehicle, Heavy | Twin cannons. Handles like a building, hits like one too. |
| <img src="docs/units/thumper.png" width="56" alt=""> | **Thumper** | Artillery | Heavy | Redecorates the next valley over. |
| <img src="docs/units/stinger.png" width="56" alt=""> | **Stinger** | Gatling turret | Heavy | Bolted down and furious about it. |
| <img src="docs/units/howler.png" width="56" alt=""> | **Howler** | Cannon turret | Heavy | Says one word. It is a loud word. |

## The Colonel

![Colonel Piston in seven moods, and his Crimson counterpart](docs/commander.jpg)

> "My cigar is a spark plug. You may ask why. I will not answer."

## Under the hood

| Path | Contents |
| --- | --- |
| `src/sim` | Deterministic 20 Hz simulation, pathfinding and AI. Knows nothing about rendering. |
| `src/data` | Units, map and voice lines |
| `src/render` | three.js scene, procedural models, TSL materials, effects, post-processing |
| `src/audio` | Synthesised effects and music, speech playback |
| `src/game` | Input, orders and the commander's logic |
| `src/ui` | HUD and radar |
| `tools` | Balance reports, sound check, voice builder |

Good places to start tinkering: unit stats in [`src/data/units.ts`](src/data/units.ts), the map in [`src/data/map.ts`](src/data/map.ts) and the Colonel's lines in [`src/data/voice-lines.json`](src/data/voice-lines.json).
After changing stats, let the AI play itself to check the balance:

```sh
npx vite-node tools/arena.ts 8 hard normal 1 -q   # 8 AI matches
npx vite-node tools/pressure.ts                   # how fast each difficulty overruns an idle player
python tools/voice.py <folder with Piper voices>  # rebuild the voice files
```

## Status

Playable from start to finish: one map, single player against the AI. There is no campaign, online play or map editor.

## Contributing

All pull requests are welcome: bug fixes, balance changes, new units, maps, jokes for the Colonel, translations, anything.

1. Fork the repository and create a branch.
2. Make your change, then run `npm test` and `npm run build`.
3. Open a pull request and say what changed. A screenshot helps if it is visible in the game.

If you add textures, sounds or fonts, use only openly licensed ones (CC0, public domain, OFL or MIT) and list them in [CREDITS.md](CREDITS.md). Please do not add anything taken from *Z* itself.

## License

The code and original assets are released under the [MIT License](LICENSE). Third-party textures, voices and fonts keep their own open licences, listed in [CREDITS.md](CREDITS.md).

Rustfront is an independent fan project. It is not affiliated with or endorsed by the owners of *Z*.
