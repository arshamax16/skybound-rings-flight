# ✈ Skybound Rings — a 3D flight game

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/arshamax16/skybound-rings-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/arshamax16/skybound-rings-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

Take off from runway 09 on Ember Island, thread **8 glowing rings** over the
lake, the harbour town, the lighthouse point and the snow peaks, then land
back on runway 09 to finish. A complete 3D flight game in plain WebGL —
no engine, no network, no build step: open `game/index.html` in a desktop
browser (or serve `game/` statically) and fly.

## What is in the game

- A hand-written WebGL renderer (flat-shaded meshes, sun + fog, gradient sky)
  drawing a procedural island: heightfield terrain with snow peaks, a lake,
  forests, a harbour town with lit windows, sailboats, a lighthouse,
  hangars, a control tower and a marked runway with edge lights.
- A red-and-white prop plane with spinning propeller, canopy, navigation
  lights and a ground shadow; chase and cockpit cameras.
- A real flight model: throttle, pitch, banked turns, rudder, boost and air
  brake, stall behaviour, ground roll, touchdown and crash rules.
- Instruments that stay readable at a glance: ALT / SPD / HDG gauges, compass
  strip, artificial horizon, throttle bar, vertical-speed readout, minimap
  with the ring course, and a next-ring direction arrow.
- Scoring for every ring (centre bonus), a landing bonus and a time bonus;
  start, pause, restart, mute and finish/crash screens.
- Procedural WebAudio engine sound and ring chimes — no audio files.

## Controls

| Input | Action |
| --- | --- |
| `W` / `S` or `↑` / `↓` | pitch nose down / up |
| `A` / `D` or `←` / `→` | bank and turn |
| `Q` / `E` | rudder yaw |
| `Shift` / `Ctrl` or mouse wheel | throttle up / down |
| `Space` (hold) | boost |
| `B` | air brake |
| Mouse drag | steer |
| `C` | chase / cockpit camera |
| `P` | pause |
| `R` | restart |
| `M` | mute |

Rotate at about 55 kt, follow the gold ring and its light beacon, and mind
the stall below 55 kt. Land gently on runway 09 after the last ring.
The screenshots show the ring run over the east coast, the cockpit view,
banking over the snow peaks, and the final approach to runway 09.

## Layout

- `game/` — the playable static game (`index.html`, `style.css`, `src/`)
- `screenshots/` — four real renders of the game
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes
  `dossier.json` via `vendor/makefun-game.ts`
- `vendor/makefun-game.ts` — the make.fun kit library, unchanged

MIT licensed. Original idea, art, names and sounds.
