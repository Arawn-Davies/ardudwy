# Building Ardudwy on Windows, macOS and Linux

Ardudwy has two halves:

- **The data pipeline** (Python and GDAL) turns public map data into the
  world the game loads: terrain tiles, roads, buildings, water, trees, place
  names and the railway. It runs in **Docker**, so you never install GDAL or
  Python yourself.
- **The game** (TypeScript, Three.js, Vite) runs in the browser. You need
  **Node.js** to build and serve it.

A fresh clone does not include the built world (`public/regions/gogledd-cymru/` is
git-ignored), so the first build runs the pipeline once before the game will
load. After that you only rerun it when the source data changes.

## What you need

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| Git | [Git for Windows](https://git-scm.com/download/win), or git inside WSL | Xcode Command Line Tools (`xcode-select --install`) | your package manager |
| Docker with Compose v2 | [Docker Desktop](https://www.docker.com/products/docker-desktop/) with the WSL 2 back end | [Docker Desktop](https://www.docker.com/products/docker-desktop/), or OrbStack or Colima | Docker Engine and the `docker compose` plugin |
| Node.js | current LTS (20 or newer), from [nodejs.org](https://nodejs.org) or nvm inside WSL | current LTS (20 or newer), from [nodejs.org](https://nodejs.org) or nvm | current LTS (20 or newer), from [nodejs.org](https://nodejs.org), nvm or NodeSource |
| A browser | any current Chrome, Edge or Firefox with WebGL 2 | Chrome, Edge, Firefox or Safari 17+ | Chrome or Firefox |
| Disk | about 4 GB free (downloads ~500 MB, the tile cache ~2 GB, world ~220 MB, node_modules ~200 MB, the Docker image ~1 GB) | the same | the same |

CI uses the current Node LTS (`.github/workflows/ci.yml`), so that is what's tested.

Check you're ready:

```sh
git --version
docker compose version      # must say v2.x; the old "docker-compose" (v1) is not supported
node --version              # v20 or newer
npm --version
```

## The build, step by step

These are the same on every platform; the per-platform sections below cover
where to run them and the snags.

```sh
git clone https://github.com/Arawn-Davies/ardudwy.git
cd ardudwy

# 1. Build the pipeline's Docker image (GDAL, Python, NumPy). Once.
docker compose build pipeline

# 2. Download the source data: Welsh Government 1 m LiDAR (terrain and surface
#    models, read as small windows over HTTP) and OS Terrain 50. About 500 MB,
#    cached in data/cache/ and checked against the checksums in regions/gogledd-cymru/sources.toml.
docker compose run --rm pipeline python -m ardudwy_pipeline fetch

# 3. Build the world into public/regions/gogledd-cymru/: terrain tiles, roads, buildings, water,
#    barriers, trees and the land cover, from the cache and the committed
#    OpenStreetMap snapshot (regions/gogledd-cymru/osm/osm-harlech.json).
docker compose run --rm pipeline python -m ardudwy_pipeline build

# Every command works on one region pack, regions/<id>/ (its region.toml, sources.toml and osm/
# snapshots): gogledd-cymru unless `--region <id>` names another. Its world goes to public/regions/<id>/.

# 4. `build` also writes the place names, the railway and Llanbedr's runways from their
#    committed snapshots. Each has its own command (places, railway, airfield) to remake it alone.

# 5. The game
npm ci
npm run dev
```

`npm run dev` prints a local address, usually <http://localhost:5173/>. Open it
and click the page to start. `npm run dev -- --host` also serves it to other
machines on your network (a phone, another PC); it prints the network address
too.

### Playing from another device (a PC, an Xbox)

Browsers only let a page use a controller over a secure connection, so
other devices need HTTPS. Make a certificate once for this machine's network
address (replace the IP with yours) and serve the build with it:

```sh
mkdir -p .superpowers/certs && chmod 700 .superpowers/certs
openssl req -x509 -newkey rsa:2048 -nodes -days 825 -subj "/CN=Ardudwy (local)" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:192.168.1.20" \
  -keyout .superpowers/certs/key.pem -out .superpowers/certs/cert.pem
chmod 600 .superpowers/certs/key.pem

npm run build
node scripts/serve.mjs --port 5173                                  # http, for this machine
node scripts/serve.mjs --port 5443 --https .superpowers/certs       # https, for other devices
```

Open `https://<this machine's IP>:5443/` on the other device. The first time,
the browser warns that the certificate is self-made: choose Advanced, then
Continue. (`.superpowers/` is git-ignored, so the key never reaches the
repository.) On Edge for Xbox the controller drives the game directly.

With nothing saved, a console (Edge on Xbox) or a phone starts on the ultra
low preset, a tablet on low, a device reporting 2 GB of memory or less on
ultra low and 4 GB on low; anything else starts on high. If the graphics run out of memory mid-game, the game saves the next
lighter preset and restarts on it. If a page says the browser has switched
off 3D graphics, that happened too often: the browser blocks WebGL for the
site until it's restarted. Close it completely (on Xbox: the Xbox button,
highlight Edge, Menu, Quit) and open it again.

If a device shows the HUD and map but no world, open the menu (Escape or
Menu), Options, Video Settings and turn on "Rendering: direct
(compatibility)", which skips the effects pass some graphics hardware can't
run. The game also switches to it by itself if the effects pass errors.

### Tests and a production build

```sh
npm test                                                 # the game's unit tests (Vitest)
docker compose run --rm pipeline pytest pipeline/tests -q   # the pipeline's tests
npm run build                                            # type-check, then build into dist/
npm run preview                                          # serve dist/ to check it
```

`dist/` is a static site (the world and textures are copied in from
`public/`), built with relative paths, so any static web server can host it
from any folder: `npx serve dist`, nginx, GitHub Pages and so on.

### Refreshing the map data (optional)

The OpenStreetMap snapshots are committed so builds are repeatable and need
no network beyond step 2. To pull in newer map data, refresh a snapshot and
rebuild what depends on it. These talk to OpenStreetMap's Overpass API and
use the OSTN15 grid for an exact conversion to British National Grid, hence
`PROJ_NETWORK=ON`:

```sh
docker compose run --rm -e PROJ_NETWORK=ON pipeline python -m ardudwy_pipeline refresh-osm      # roads, buildings, water...
docker compose run --rm pipeline python -m ardudwy_pipeline build   # the world, the place names, the railway and the airfield

docker compose run --rm -e PROJ_NETWORK=ON pipeline python -m ardudwy_pipeline refresh-places   # place names
docker compose run --rm pipeline python -m ardudwy_pipeline places

docker compose run --rm -e PROJ_NETWORK=ON pipeline python -m ardudwy_pipeline refresh-railway  # the Cambrian Line
docker compose run --rm pipeline python -m ardudwy_pipeline railway
```

Overpass sometimes answers 502 or 504 when it's busy; wait a minute and run
the refresh again, or set `OVERPASS_URL` to a mirror (`-e OVERPASS_URL=…`). `coverage` reports how much of each tile the LiDAR covers.

## A new region

A region is a pack under `regions/<id>/`: `region.toml` (its origin, bounds and detailed areas), `sources.toml`
(its data), `osm/` (its OpenStreetMap snapshots) and `index.ts` (the game's side: its places, characters, look and
text, as a `Region`, `src/region/api.ts`). The starter kit makes one from national data alone, in Wales for now:

```sh
docker compose run --rm pipeline python -m ardudwy_pipeline new-region test-dolgellau --bounds 271500 317000 274000 319000
for c in refresh-osm refresh-places refresh-railway fetch build; do
  docker compose run --rm -e PROJ_NETWORK=ON pipeline python -m ardudwy_pipeline --region test-dolgellau $c
done
```

Its world is written to `public/regions/<id>/`; play it with `?region=<id>` on the address. Without that, the game
plays `gogledd-cymru`. A pack is never overwritten.

## Windows

Use **Docker Desktop with the WSL 2 back end** (the default on current
versions). Then pick one of two ways to work:

**Inside WSL (recommended).** Open your Linux distribution (Ubuntu, say),
clone into the Linux file system (`~/src/ardudwy`, not `/mnt/c/...`), install
Node there (nvm is easiest: `nvm install --lts`), and follow the steps above
exactly as on Linux. Docker Desktop's WSL integration makes `docker` work in
the distribution (Settings, Resources, WSL integration: switch it on for your
distribution). Files on the Linux side are far faster for both Docker and
Node than files under `/mnt/c`. Open the game in your Windows browser at
<http://localhost:5173/>; WSL forwards it.

**From PowerShell.** Install Node for Windows and run the same commands in
PowerShell from the cloned folder; `docker compose run` mounts the folder
into the container. It works, but the pipeline runs slower across the
Windows and Linux file systems.

Snags:

- **Line endings.** Git for Windows may turn line endings into CRLF on
  checkout. The pipeline's Python and the snapshots don't mind, but to keep
  your working copy identical to the repository, clone inside WSL or set
  `git config --global core.autocrlf input` before cloning.
- **The firewall.** The first time you run `npm run dev -- --host`, Windows
  asks whether Node may accept connections; allow private networks if you
  want to play from another device.
- **Long paths.** If a clone or `npm ci` fails on a long path, enable long
  paths (`git config --global core.longpaths true`, and the Windows
  "Enable Win32 long paths" policy), or clone nearer the drive root.
- **Docker isn't running.** "error during connect" or "cannot find the
  pipe" means Docker Desktop hasn't started; start it and wait for the whale
  icon to settle.

## macOS

Install Docker Desktop (or OrbStack, or Colima with `docker compose`) and
Node LTS, then follow the steps above in Terminal.

- **Apple Silicon (M-series) and Intel** both work: the pipeline's base image
  (`ghcr.io/osgeo/gdal:ubuntu-small`) is published for arm64 and amd64, so
  Docker uses the native one.
- Give Docker at least 4 GB of memory (Docker Desktop, Settings, Resources);
  the build holds a few tiles of LiDAR in memory at once.
- The first `docker compose build` downloads the GDAL image (several hundred
  MB); later builds reuse it.
- Safari 17 and newer run the game; Chrome gives the best frame rate.
- **Or play it as a Mac app**, faster than any browser: `ports/desktop/native.sh` builds `Ardudwy.app`.
  It needs Xcode (or its Command Line Tools), CMake and Node, the same Node the web game uses; SDL2 is
  built from source into the app, so playing it needs nothing at all. `ports/desktop/package.sh SHARE_DIR`
  zips it with the world. See `ports/README.md`, "The desktops".
- A Bluetooth controller paired with the Mac (Xbox, PlayStation, Switch Pro)
  works in Chrome and Safari; press a button on it once the game has loaded.

## Linux

Install Docker Engine and the Compose plugin from your distribution or
[docs.docker.com](https://docs.docker.com/engine/install/), and Node LTS.

- Add yourself to the `docker` group so you don't need `sudo`
  (`sudo usermod -aG docker "$USER"`, then log out and back in).
- **File ownership.** The pipeline container runs as root, so files it writes
  (`data/cache/`, `public/regions/gogledd-cymru/`) end up owned by root. Either run it as
  yourself:

  ```sh
  docker compose run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp pipeline python -m ardudwy_pipeline build
  ```

  or take the files back afterwards: `sudo chown -R "$USER" data public/regions`.
- Wayland and X11 both work. For a smooth frame rate, make sure the browser
  is using the GPU: `chrome://gpu` should show WebGL as "Hardware
  accelerated".

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| The game loads to a blank sky, or the corner shows "failed" for terrain or buildings | The world hasn't been built: run steps 2 and 3. |
| No district names under the map, or no railway | The build stopped before the end: run `build` again (or just `places` and `railway`). |
| `fetch` fails with a checksum mismatch | The upstream file changed; see `docs/data-sources.md` and update `regions/gogledd-cymru/sources.toml` deliberately. Don't just delete the checksum. |
| `refresh-*` fails with 429, 502 or 504 | Overpass is busy; wait and retry. |
| `port 5173 is in use` | Another dev server is running; stop it, or `npm run dev -- --port 5174`. |
| Low frame rate | Open the menu (Escape) and set Graphics to low, then reload; close other GPU-heavy tabs. |
| Textures missing (plain grey walls) | `public/textures/` didn't come down with the clone; check `git status` and `git lfs` isn't needed (the textures are ordinary files). |
| A controller does nothing | Pair it with the computer first, then press any button once the game has loaded (browsers only expose a controller after it's used); check Settings, Controller is on. |

## Where things live

- `src/`: the game. `src/main.ts` wires it together.
- `pipeline/ardudwy_pipeline/`: the pipeline; `python -m ardudwy_pipeline`
  with no argument lists its commands.
- `regions/gogledd-cymru/osm/`: committed OpenStreetMap snapshots.
- `regions/gogledd-cymru/sources.toml`: every downloaded dataset, with URL, checksum and licence.
- `data/cache/`: downloads (git-ignored).
- `public/regions/gogledd-cymru/`: the built world (git-ignored).
- `public/textures/`: photographed materials (CC0, credited in its README).
- `docs/data-sources.md`: where the data comes from and its licences.
