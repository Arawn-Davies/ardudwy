<p align="center"><img src="docs/brand/logo-512.png" alt="Ardudwy" width="200"></p>

# Ardudwy

**An open-world sandbox game set on the real coast of north-west Wales, playable in your browser.**

Thirty kilometres of the Gwynedd coast: from Fairbourne over Barmouth Bridge to Abermaw, up through
Tal-y-bont, Dyffryn Ardudwy and Llanbedr and its airfield, into Cwm Nantcol and Cwm Bychan, through
Harlech and its castle, over Pont Briwet to Portmeirion, Porthmadog and Tremadog, and up the Vale of
Ffestiniog to Maentwrog. Inland, on their own, Bala, Llyn Tegid and Llyn Celyn. Built from 1 m LiDAR terrain and OpenStreetMap, with
every road, building, wall, railway line and wood where it really is. Drive it, fly it, ride the
late-running Cambrian Coast line, take a boat out, or just wander about.

![Harlech castle and Tremadog Bay in the afternoon](docs/screenshots/hero.jpg)

| | |
|---|---|
| ![Harlech castle floodlit at night, the streets lit below](docs/screenshots/night.jpg) | ![A street in Harlech, below the castle](docs/screenshots/street.jpg) |
| ![Airliners and light aircraft on the apron at Llanbedr airfield](docs/screenshots/airfield.jpg) | ![Flying a light aircraft over Llanbedr airfield and the coast](docs/screenshots/flying.jpg) |
| ![The map of Harlech, with pubs, dealers and weapons marked](docs/screenshots/map.jpg) | ![The pause menu](docs/screenshots/menu.jpg) |

## What's in it

- **The real place.** Fairbourne, Abermaw, Llanaber, Tal-y-bont, Dyffryn Ardudwy, Llanbedr, Cwm Nantcol,
  Cwm Bychan, Llandanwg, Llanfair, Harlech, Ynys, Talsarnau, Penrhyndeudraeth, Portmeirion, Porthmadog,
  Tremadog and Maentwrog; and Bala, Llyn Tegid, Llanuwchllyn, Frongoch and Llyn Celyn, streamed as you travel. Real terrain, roads, buildings, rail and water, with a day and
  night, weather, haze and fog that lie as real ones do (in the valleys and over the bay, the hilltops
  standing clear), and the moon's real phase.
- **Drive, ride, sail and fly.** Hatchbacks and SUVs, bicycles, the trains and their replacement coaches,
  boats (a rowing boat, dinghies, a motor launch, a yacht and jet skis), and aircraft from Llanbedr: light aircraft, twin-jet airliners and tri-jet wide-bodies.
- **A living town.** 1,400 people on the streets, traffic that follows the rush hour, pubs with
  regulars, people indoors to talk to, and rooms you can walk into.
- **Trouble.** Weapons from a pistol to a frozen leek, a wanted level and the Heddlu, cars to take,
  and things to buy that you probably shouldn't.
- **Cheats.** A God Mode menu and a command console (`` ` ``) to spawn vehicles, teleport, and change
  the time, the weather and the rules.
- **In English or Welsh.** Switch the interface to Cymraeg under Options.
- **Keyboard and mouse, a controller, or a touch screen.** It also runs in Edge on an Xbox, and in
  Safari or Chrome on a phone or tablet, with controls on the screen.
- **On a Switch, too.** A homebrew port runs the same game code natively (see
  [ports/switch/README.md](ports/switch/README.md)).

## Play it

You need Docker, Node and npm (the geodata tools run in a container; nothing else is installed).

```sh
docker compose run --rm pipeline python -m ardudwy_pipeline fetch     # source data, about 500 MB
docker compose run --rm pipeline python -m ardudwy_pipeline build     # the world, into public/regions/gogledd-cymru/ (with the place names, railway and airfield)
npm ci
npm run dev
```

Open the address Vite prints and click the view. Full instructions for Windows, macOS and Linux,
including serving it to other devices on your network, are in [docs/building.md](docs/building.md).

## Controls

| | Keyboard and mouse | Controller |
|---|---|---|
| Move, look | W A S D, mouse | left stick, right stick |
| Run / jump | Shift / Space | L3 / A |
| Use (doors, cars, bikes, aircraft, trains) | E | Y |
| Shoot / aim | click / hold right button | RT / LT |
| Choose what to take / take it | T / G | RB / X (X reloads a gun in hand, unless RB has just chosen) |
| Bring your car | V | R3 |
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
- [Native ports](ports/README.md): the Switch (homebrew) port, and how the ports share the web game's code.
- [Handoff](docs/handoff.md): where the project stands, how it's put together, and what's next.

```sh
npm test                                                  # the game's tests
docker compose run --rm pipeline pytest pipeline/tests -q  # the pipeline's tests
```

## Credits and licence

The code is MIT licensed (see [LICENSE](LICENSE)). The data keeps its own licences:

- Contains public sector information licensed under the Open Government Licence v3.0 (Welsh
  Government 1 m LiDAR, DataMapWales).
- Contains OS data © Crown copyright and database right 2026.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available
  under the [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/). The OSM
  snapshot in `regions/gogledd-cymru/osm/` and the roads, buildings, water and vegetation generated from it are
  ODbL data.
- Photographed surface textures are CC0, from ambientCG (see `public/textures/README.md`).

Sources, licences and checksums for every dataset are in `regions/gogledd-cymru/sources.toml`. The pubs in
the game have made-up names.
