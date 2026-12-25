<p align="center"><img src="docs/brand/logo-512.png" alt="Annwn" width="200"></p>

# Annwn

**An open-world sandbox game set in real places: all of North Wales, the Marches and Leicestershire. Play it in
your browser, or as a native app on a Mac or a homebrew Switch.**

About 16,700 square kilometres of 1 m LiDAR ground, with the roads, buildings, walls, railways, woods and water where
OpenStreetMap has them: some 1.5 million buildings. It began as Harlech and the Ardudwy coast, and that's still the
part made with most care: the castle to its real plan, the late-running Cambrian Coast line, Llanbedr airfield. From
there it runs to Ynys Môn, Wrexham and Chester, down through Powys to Welshpool and Shrewsbury, and along the A5 to
Leicester. Drive it, fly it, take the train or a boat, or just wander about.

![Harlech castle over the rooftops, with Tremadog Bay behind](docs/screenshots/hero.jpg)

| | |
|---|---|
| ![A street in Harlech, with the player and their car](docs/screenshots/street.jpg) | ![The Clock Tower in the middle of Leicester](docs/screenshots/leicester.jpg) |
| ![Driving below Harlech, beside the railway](docs/screenshots/driving.jpg) | ![A light aircraft over Llanbedr, the hills behind](docs/screenshots/flying.jpg) |
| ![Airliners, a jump jet and a light aircraft on the apron at Llanbedr airfield](docs/screenshots/airfield.jpg) | ![The same street after dark, its windows and lamps lit](docs/screenshots/night.jpg) |
| ![The map of Harlech, with its streets, pubs and paths named](docs/screenshots/map.jpg) | ![The game menu](docs/screenshots/menu.jpg) |

*Taken in the native Mac game with [ERYRI](docs/eryri.md) switched on.*

## What's in it

- **Real places.** Three maps from open data:

  | | What it covers | 1 m ground |
  |---|---|---|
  | Gogledd Cymru | all six counties of North Wales: Ynys Môn, Gwynedd, Conwy, Sir Ddinbych, Sir y Fflint, Wrecsam | 9,100 km² |
  | Y Gororau (the Marches) | Powys round Newtown and Welshpool, Shropshire to Shrewsbury, Chester and the Wirral | 4,200 km² |
  | Leicestershire | Leicester and its county | 3,400 km² |

  They're **one map**, in the browser and the native game alike, side by side and joined by the A5. Trains run on the
  Cambrian coast line alone.
- **Buildings as they are there.** Brick, stone, render, slate and tile by place and age, from real scans; windows set
  into the walls with rooms behind them; kerbs, pavements and road markings. Go in: a surgery has a reception and
  couches, a school has classrooms, a shop has aisles.
- **You.** One continuous body with a wardrobe to match: men and women, five builds, and every top, coat, skirt and
  pair of trousers cut from the body that wears it.
- **Drive, ride, sail and fly.** Cars, bicycles, motorbikes, buses, trains you sit inside, boats, light aircraft,
  airliners, a fighter, a jump jet and a jetpack. Bail out of any of them at any speed.
- **A living town.** 1,400 people on the streets, traffic that follows the rush hour, pubs with regulars, people
  indoors to talk to, sheep in the fields.
- **Trouble.** Weapons from a pistol to a frozen leek, a wanted level and the Heddlu, cars to take, and things to buy
  that you probably shouldn't.
- **Sound.** Engines that rev and change gear, traffic, trains, the wind and the sea, birds, footsteps and gunshots, each
  from where it is.
- **Weather, day and night.** Haze and fog that lie as real ones do (in the valleys and over the bay, the hilltops
  standing clear), and the moon's real phase.
- **Creative or Survival.** Start with everything or with £100; God Mode and a command console (`` ` ``) bend the rules.
- **In English or Welsh.** Switch the interface to Cymraeg under Options.
- **Keyboard and mouse, a controller, or a touch screen.** It also runs in Edge on an Xbox, and in Safari or Chrome on
  a phone or tablet.

### Where it runs

| | |
|---|---|
| Browser | the whole joined map |
| macOS app | the whole joined map, and the fastest way to play |
| Switch (homebrew) | the same game code; not yet tried on a console with the newest maps, buildings and figures ([details](ports/switch/README.md)) |
| Windows and Linux | the native code is written to build there too (Linux does, in Docker), but Windows isn't checked and nothing is packaged |

## Play it

You need Docker, Node and npm (the geodata tools run in a container; nothing else is installed).

**Try it on a small piece first.** All of North Wales is tens of gigabytes to download and hours to build. The repo has
a 5 km² pack of Dolgellau that downloads about 200 MB and builds in minutes:

```sh
docker compose build pipeline
docker compose run --rm pipeline python -m ardudwy_pipeline --region test-dolgellau fetch
docker compose run --rm pipeline python -m ardudwy_pipeline --region test-dolgellau build
npm ci
npm run dev          # then open the address it prints, with ?region=test-dolgellau on the end
```

**The whole of North Wales** is the same without `--region`. Sizes, other regions, the Mac app, and full instructions
for Windows, macOS and Linux are in [docs/building.md](docs/building.md).

## Controls

| | Keyboard and mouse | Controller |
|---|---|---|
| Move, look | W A S D, mouse | left stick, right stick |
| Run / jump | Shift / Space | L3 / A |
| Use (doors, cars, bikes, boats, aircraft, trains), and get or bail out | E | Y |
| Shoot / aim | click / hold right button | RT / LT |
| Choose what to take / take it (not while flying) | T / G | RB / X (X reloads a gun in hand, unless RB has just chosen) |
| Bring your car | V | R3 |
| Jetpack on or off | B | God Mode |
| Map | M | D-pad up |
| Walk or fly the free camera | F | View |
| Pause menu | Esc | Menu |
| Command console | `` ` `` or / | |

Every control, for each vehicle, is in [docs/controls.md](docs/controls.md) and in the pause menu.

## More

- [How to play](docs/gameplay.md): everything the game does, in detail.
- [Controls](docs/controls.md): every key and button, and the console's commands.
- [Building and running](docs/building.md): setup on each platform and the data pipeline.
- [Data sources](docs/data-sources.md): where every piece of the world comes from.
- [Native ports](ports/README.md): the desktop app and the Switch, and how they share the web game's code.
- [Incremental builds](ports/INCREMENTAL.md): what gets rebuilt when something changes.
- [Handoff](docs/handoff.md): where the project stands, how it's put together, and what's next.
- [Roadmap](docs/superpowers/specs/2026-12-15-regions-toolkit-roadmap.md): the regions, done and to come.

```sh
npm test                                                  # the game's tests
docker compose run --rm pipeline pytest pipeline/tests -q  # the pipeline's tests
```

## Credits and licence

The code is MIT licensed (see [LICENSE](LICENSE)). The data keeps its own licences:

- Contains public sector information licensed under the Open Government Licence v3.0 (Welsh
  Government 1 m LiDAR, DataMapWales; Environment Agency 1 m LiDAR Composite).
- Contains OS data © Crown copyright and database right 2026.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available
  under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). The OSM
  snapshots in `regions/*/osm/` and the roads, buildings, water and vegetation generated from them are
  ODbL data.
- Photographed surfaces are CC0, from ambientCG and Poly Haven (see `public/textures/README.md`).
- The player's body, head and hands are derived from MakeHuman's CC0 mesh (see `LICENSES/MakeHuman.md`).

Sources, licences and checksums for every dataset are in each region's `sources.toml`. The pubs in
the game have made-up names.
