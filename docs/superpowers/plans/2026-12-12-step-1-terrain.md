# Ardudwy Step 1 (Real Terrain Fly-Over) Implementation Plan

> **Status, 2026-12-25:** Done (#1), 2026-12-12. A record, not instructions: the world has since moved to region packs (`regions/<id>/`). Its boxes were never ticked as the work went in.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fly a camera in the browser over the real terrain of Harlech, built from NRW 1 m LiDAR, with the Eryri/Llŷn skyline behind it from OS Terrain 50.

**Architecture:** An offline, deterministic Python/GDAL pipeline (run in Docker) cuts LiDAR into 256 m tiles of raw 16-bit heights plus one low-resolution backdrop, and writes a manifest. A static TypeScript/Three.js page reads the manifest, builds one mesh per tile and a backdrop mesh, and flies a free camera over them.

**Tech Stack:** Python 3.11+, GDAL, NumPy, pytest (all inside Docker Compose service `pipeline`); TypeScript, Vite, Three.js, Vitest (host Node, project-local `npm install` only).

**Spec:** `docs/superpowers/specs/2026-12-12-harlech-open-world-design.md`

This plan covers build-order step 1 of the spec only. Steps 2–7 (walking and streaming, roads and buildings, the car, land cover and atmosphere, landmarks, HUD) each get their own plan after the author has reviewed the step before.

## Global Constraints

- Desktop browsers, WebGL 2.
- Target 60 fps in Chrome on the author's machine (M1 Pro, 32 GB) at a 1920 × 1080 render resolution; never render the Retina panel at native resolution.
- First load under about 50 MB.
- Static hosting only; no game server.
- Open data only: NRW LiDAR (OGL v3), OpenStreetMap (ODbL), OS OpenData (OGL v3). Attribution shown on screen.
- No tooling installed on the host. Host has Docker, Node, npm, git. GDAL and Python run in Docker. `npm install` inside the project is fine; nothing global.
- The repo is treated as public from the first commit: no secrets, no personal details, no absolute home paths.
- Downloaded data and built tiles are git-ignored, never committed.
- Same inputs give byte-identical outputs.
- World units are metres. X east, Y up, Z south. Origin E 258100, N 331250 (British National Grid, EPSG:27700).
- Tiles are 256 m square.
- Commits use the existing global git identity and carry no co-author or tool attribution lines. Nothing is pushed.
- Nothing from any existing game; working title "Ardudwy".

## Review Focus

1. A tile file is missing or truncated: the page names the tile in an on-screen error and still draws the other tiles. (Tasks 6, 7)
2. LiDAR voids over the sea or gaps in coverage: filled from OS Terrain 50, then sea level; no spikes or holes. (Task 2)
3. A download is corrupt, partial, or changed upstream: fetch fails with the source name and leaves no bad file in the cache. (Task 3)
4. Tiles west and north of the origin (negative indices) and positions exactly on a tile edge resolve to the right tile. (Tasks 1, 6)
5. The browser has no WebGL 2: a plain message instead of a blank page. (Task 7)

---

## File Structure

```
.gitignore                      data/, public/world/, node_modules/, dist/
LICENSE                         MIT
README.md                       what it is, how to build, data attribution
compose.yaml                    service `pipeline` (repo mounted at /work)
world.toml                      origin, bounds, tile size, backdrop size
pipeline/Dockerfile             GDAL image + numpy + pytest
pipeline/sources.toml           every download: url, sha256, licence, attribution
pipeline/ardudwy_pipeline/
  config.py                     WorldConfig, load_config
  grid.py                       BNG <-> world, tile maths
  terrain.py                    height encoding, raster sampling, void fill, tile build
  fetch.py                      checksum-verified downloads, VRT assembly
  backdrop.py                   OS Terrain 50 backdrop grid
  build.py                      writes tiles, backdrop, manifest.json
  __main__.py                   CLI: fetch | build | coverage
pipeline/tests/                 one test file per module, synthetic GeoTIFF fixtures
docs/data-sources.md            where each dataset comes from and its licence text
index.html, package.json, tsconfig.json, vite.config.ts
src/world/coords.ts             BNG <-> world
src/world/tileGrid.ts           tile maths
src/world/manifest.ts           manifest type, parse, load
src/world/heightmap.ts          decode height.bin
src/world/terrainMesh.ts        heights -> BufferGeometry
src/world/world.ts              loads all tiles + backdrop into a scene
src/camera/flyCamera.ts         free-fly controls
src/debug/overlay.ts            fps, position, attribution, errors
src/main.ts                     bootstrap
```

## Shared formats (every task relies on these)

**Height encoding.** `uint16 = round((metres + 100) / 0.02)`, clamped to 0..65535; `metres = uint16 * 0.02 - 100`. Global constants, so neighbouring tiles agree exactly on shared edges.

**Tile file** `public/world/tiles/{tx}_{tz}/height.bin`: 257 × 257 little-endian uint16, row-major. Sample (row `j`, column `i`) is at world X = `tx*256 + i`, Z = `tz*256 + j`, i.e. E = `258100 + X`, N = `331250 - Z`. Row 256 and column 256 duplicate the neighbour's row 0 and column 0.

**Backdrop file** `public/world/backdrop/height.bin`: 801 × 801 little-endian uint16, same encoding, 50 m spacing. Sample (`j`, `i`) is at X = `(i-400)*50`, Z = `(j-400)*50`. Samples that fall strictly inside the slice bounds are lowered by 10 m so the backdrop never pokes through the detailed tiles.

**Manifest** `public/world/manifest.json` (keys sorted, 2-space indent, trailing newline):

```json
{
  "attribution": ["<one string per source, from sources.toml>"],
  "backdrop": {"file": "backdrop/height.bin", "samples": 801, "spacing": 50},
  "height": {"offset": -100, "scale": 0.02},
  "origin": {"e": 258100, "n": 331250},
  "samples": 257,
  "tileSize": 256,
  "tiles": [{"file": "tiles/-6_-5/height.bin", "tx": -6, "tz": -5}],
  "version": 1
}
```

Tiles are listed sorted by `tz` then `tx`.

**`world.toml`:**

```toml
origin_e = 258100
origin_n = 331250
tile_size = 256
bounds_e = [256800, 259200]
bounds_n = [330200, 332400]
backdrop_spacing = 50
backdrop_samples = 801
```

---

### Task 1: Repository, pipeline container, grid maths

**Files:**
- Create: `.gitignore`, `LICENSE`, `README.md`, `compose.yaml`, `world.toml`, `pipeline/Dockerfile`, `pipeline/ardudwy_pipeline/__init__.py`, `pipeline/ardudwy_pipeline/config.py`, `pipeline/ardudwy_pipeline/grid.py`
- Test: `pipeline/tests/test_grid.py`

**Interfaces:**
- Produces:
  - `config.WorldConfig` (frozen dataclass): `origin_e: int, origin_n: int, tile_size: int, bounds_e: tuple[int, int], bounds_n: tuple[int, int], backdrop_spacing: int, backdrop_samples: int`
  - `config.load_config(path: Path) -> WorldConfig`
  - `grid.bng_to_world(e: float, n: float, cfg: WorldConfig) -> tuple[float, float]` returns `(x, z)`
  - `grid.world_to_bng(x: float, z: float, cfg: WorldConfig) -> tuple[float, float]` returns `(e, n)`
  - `grid.tile_of(x: float, z: float, tile_size: int) -> tuple[int, int]`
  - `grid.slice_tiles(cfg: WorldConfig) -> list[tuple[int, int]]` — every tile touching the bounds, sorted by `tz` then `tx`
  - `grid.tile_origin_bng(tx: int, tz: int, cfg: WorldConfig) -> tuple[int, int]` — `(e, n)` of sample (0, 0), the tile's north-west corner
  - Command to run pipeline tests: `docker compose run --rm pipeline pytest pipeline/tests -q`

- [ ] **Step 1: Scaffold.** `git init` in the repo root (the `docs/` folder already exists; keep it). Write `.gitignore` (`data/`, `public/world/`, `node_modules/`, `dist/`, `__pycache__/`, `.pytest_cache/`), MIT `LICENSE` (copyright holder: "Ardudwy contributors"), a short `README.md`, and `world.toml` exactly as above. `pipeline/Dockerfile` starts from the official `ghcr.io/osgeo/gdal` `ubuntu-small` image pinned to a specific 3.x tag, adds `numpy` and `pytest`, sets `WORKDIR /work` and `PYTHONPATH=/work/pipeline`. `compose.yaml` defines service `pipeline` building that Dockerfile with the repo mounted at `/work`.

- [ ] **Step 2: Write the failing tests**

```python
CFG = load_config(Path("world.toml"))

def test_origin_maps_to_zero():
    assert bng_to_world(258100, 331250, CFG) == (0.0, 0.0)

def test_north_is_negative_z_east_is_positive_x():
    assert bng_to_world(258200, 331350, CFG) == (100.0, -100.0)

def test_round_trip():
    assert world_to_bng(*bng_to_world(257123.5, 330999.25, CFG), CFG) == (257123.5, 330999.25)

def test_tile_of_negative_and_edges():
    assert tile_of(0.0, 0.0, 256) == (0, 0)
    assert tile_of(-0.5, -0.5, 256) == (-1, -1)
    assert tile_of(256.0, 255.999, 256) == (1, 0)
    assert tile_of(-256.0, -257.0, 256) == (-1, -2)

def test_slice_tiles_cover_bounds():
    tiles = slice_tiles(CFG)
    assert len(tiles) == 110
    assert tiles[0] == (-6, -5)
    assert tiles[-1] == (4, 4)
    assert tiles[1] == (-5, -5)

def test_tile_origin_bng():
    assert tile_origin_bng(0, 0, CFG) == (258100, 331250)
    assert tile_origin_bng(-6, -5, CFG) == (256564, 332530)
```

- [ ] **Step 3: Run to verify failure.** `docker compose run --rm pipeline pytest pipeline/tests -q` — expect import errors.
- [ ] **Step 4: Implement `config.py` and `grid.py`** to the signatures above. `load_config` uses `tomllib`. `tile_of` uses floor division, not truncation.
- [ ] **Step 5: Run tests** — expect 6 passed.
- [ ] **Step 6: Commit** — `chore: repo scaffold, pipeline container, grid maths`.

### Task 2: Height encoding, raster sampling, void fill, tile build

**Files:**
- Create: `pipeline/ardudwy_pipeline/terrain.py`, `pipeline/tests/fixtures.py`
- Test: `pipeline/tests/test_terrain.py`

**Interfaces:**
- Consumes: `WorldConfig`, `tile_origin_bng`
- Produces:
  - `terrain.encode_heights(metres: np.ndarray) -> np.ndarray` (uint16)
  - `terrain.decode_heights(values: np.ndarray) -> np.ndarray` (float32)
  - `terrain.sample_grid(raster: Path, e0: float, n0: float, spacing: float, cols: int, rows: int) -> np.ndarray` — float32 `(rows, cols)`; sample `(j, i)` is the bilinear value at E = `e0 + i*spacing`, N = `n0 - j*spacing`; NaN where the raster is nodata or absent
  - `terrain.fill_voids(primary: np.ndarray, fallback: np.ndarray) -> np.ndarray` — NaN in primary takes fallback; NaN in both becomes `0.0`
  - `terrain.build_tile(tx: int, tz: int, cfg: WorldConfig, dtm: Path, fallback: Path) -> np.ndarray` — uint16 `(257, 257)`
  - `fixtures.write_geotiff(path: Path, e_west: float, n_north: float, pixel: float, data: np.ndarray, nodata: float = -9999.0) -> Path` — EPSG:27700 GeoTIFF whose top-left pixel *edge* is at `(e_west, n_north)`

- [ ] **Step 1: Write `fixtures.write_geotiff`** using GDAL's Python bindings.
- [ ] **Step 2: Write the failing tests.** Fixtures: `plane` is a 1 m GeoTIFF covering E 257900–258500, N 331100–331400 whose pixel-centre value is `0.1 * (E - 258100)`; `flat50` is a 50 m GeoTIFF covering E 257800–258700, N 330800–331500 with value `7.0` everywhere.

```python
def test_encode_decode_round_trip_within_1cm():
    m = np.array([-100.0, 0.0, 12.34, 1085.0], dtype=np.float32)
    assert np.allclose(decode_heights(encode_heights(m)), m, atol=0.01)

def test_encode_clamps():
    assert encode_heights(np.array([-500.0, 5000.0])).tolist() == [0, 65535]

def test_encode_zero_is_5000():
    assert encode_heights(np.array([0.0])).tolist() == [5000]

def test_sample_grid_hits_integer_coordinates(plane):
    g = sample_grid(plane, 258100, 331250, 1.0, 3, 2)
    assert g.shape == (2, 3)
    assert np.allclose(g[0], [0.0, 0.1, 0.2], atol=1e-4)

def test_sample_grid_outside_raster_is_nan(plane):
    assert np.isnan(sample_grid(plane, 100000, 100000, 1.0, 2, 2)).all()

def test_sample_grid_nodata_is_nan(tmp_path):
    data = np.full((10, 10), -9999.0, dtype=np.float32)
    r = write_geotiff(tmp_path / "void.tif", 258095, 331255, 1.0, data)
    assert np.isnan(sample_grid(r, 258100, 331250, 1.0, 2, 2)).all()

def test_fill_voids_order():
    p = np.array([1.0, np.nan, np.nan], dtype=np.float32)
    f = np.array([9.0, 7.0, np.nan], dtype=np.float32)
    assert fill_voids(p, f).tolist() == [1.0, 7.0, 0.0]

def test_build_tile_shape_and_values(plane, flat50):
    t = build_tile(0, 0, CFG, plane, flat50)
    assert t.shape == (257, 257) and t.dtype == np.uint16
    assert t[0, 0] == 5000            # 0.0 m at the origin
    assert t[0, 200] == 6000          # 20.0 m, 200 m east

def test_build_tile_falls_back_where_lidar_missing(plane, flat50):
    t = build_tile(0, 0, CFG, plane, flat50)
    assert t[256, 0] == 5350          # 256 m south is outside `plane`; 7.0 m from flat50

def test_neighbouring_tiles_share_edge(plane, flat50):
    a = build_tile(0, 0, CFG, plane, flat50)
    b = build_tile(1, 0, CFG, plane, flat50)
    assert (a[:, 256] == b[:, 0]).all()
```

- [ ] **Step 3: Run to verify failure.**
- [ ] **Step 4: Implement `terrain.py`.** `sample_grid` uses `gdal.Warp` to an in-memory raster whose pixel *centres* land on the requested coordinates (output bounds are the sample extent grown by half a spacing on every side), bilinear resampling, destination nodata mapped to NaN. `build_tile` samples the DTM at 1 m and the fallback at the same 257 × 257 points, fills, encodes.
- [ ] **Step 5: Run tests** — all pass.
- [ ] **Step 6: Commit** — `feat: terrain tile builder with void fill`.

### Task 3: Sources, checksum-verified fetch, coverage report

**Files:**
- Create: `pipeline/sources.toml`, `pipeline/ardudwy_pipeline/fetch.py`, `docs/data-sources.md`
- Test: `pipeline/tests/test_fetch.py`

**Interfaces:**
- Produces:
  - `fetch.Source` (frozen dataclass): `name: str, url: str, sha256: str, licence: str, attribution: str, kind: str` where `kind` is `"dtm"` or `"terrain50"`
  - `fetch.load_sources(path: Path) -> list[Source]` — in file order
  - `fetch.ChecksumError(Exception)`
  - `fetch.fetch(source: Source, cache_dir: Path) -> Path` — returns the cached file; skips the download when a cached file already matches
  - `fetch.build_vrt(kind: str, files: list[Path], out: Path) -> Path` — files sorted by name before assembly
  - After `fetch` has run: `data/cache/dtm.vrt` and `data/cache/terrain50.vrt`

- [ ] **Step 1: Write the failing tests** (downloads use `file://` URLs to files in `tmp_path`):

```python
def test_fetch_downloads_and_verifies(tmp_path): ...
    # returned path exists, its sha256 equals source.sha256

def test_fetch_is_idempotent(tmp_path): ...
    # second call does not re-download: delete the origin file first, call again, still succeeds

def test_fetch_checksum_mismatch_raises_and_leaves_no_file(tmp_path):
    with pytest.raises(ChecksumError, match="demo"):
        fetch(Source("demo", url, "0" * 64, "OGL-3.0", "x", "dtm"), cache)
    assert list(cache.iterdir()) == []

def test_fetch_replaces_corrupt_cached_file(tmp_path): ...
    # cached file with wrong bytes is re-downloaded and then matches

def test_load_sources_requires_every_field(tmp_path):
    # a [[source]] entry without `sha256` raises ValueError naming the entry
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement `fetch.py`.** Download to a temporary name in the cache directory, hash, then rename into place; delete the temporary file on any failure.
- [ ] **Step 4: Run tests** — all pass.
- [ ] **Step 5: Record the real sources.** Find the official download locations for (a) the NRW 1 m LiDAR DTM tiles covering E 256500–259500, N 330000–332700, published through DataMapWales, and (b) the OS Terrain 50 tiles covering a 40 km square centred on E 258100, N 331250, from the OS OpenData download service. Add one `[[source]]` per file to `pipeline/sources.toml` with its URL, the sha256 of the file as downloaded, licence id, and the attribution statement copied verbatim from the publisher's licence page. Write `docs/data-sources.md` listing each dataset, where it was found, its licence and that statement. If a dataset is offered only as an archive, `fetch` unpacks it after verifying the archive's checksum; add a test for that path if it is needed.
- [ ] **Step 6: Add `coverage`.** `python -m ardudwy_pipeline coverage` prints, for each slice tile, the percentage of its 257 × 257 samples that are void in the LiDAR DTM before filling, and a total. Test with the Task 2 fixtures: a tile fully inside `plane` reports `0.0`, a tile outside reports `100.0`.
- [ ] **Step 7: Run it for real.** `docker compose run --rm pipeline python -m ardudwy_pipeline fetch` then `... coverage`. Save the coverage table into `docs/data-sources.md`. Land tiles are expected near 0 % void and open-sea tiles near 100 %. **If any tile over the town or castle is more than 5 % void, stop and report it to the author before continuing** — this is the spec's first known risk.
- [ ] **Step 8: Commit** — `feat: verified data fetch and LiDAR coverage report`.

### Task 4: Backdrop

**Files:**
- Create: `pipeline/ardudwy_pipeline/backdrop.py`
- Test: `pipeline/tests/test_backdrop.py`

**Interfaces:**
- Consumes: `sample_grid`, `fill_voids`, `encode_heights`, `bng_to_world`, `WorldConfig`
- Produces: `backdrop.build_backdrop(cfg: WorldConfig, terrain50: Path) -> np.ndarray` — uint16 `(801, 801)`

- [ ] **Step 1: Write the failing tests.** Fixture `hills50`: a 50 m GeoTIFF covering the whole 40 km square with value `100.0` everywhere.

```python
def test_backdrop_shape(hills50):
    b = build_backdrop(CFG, hills50)
    assert b.shape == (801, 801) and b.dtype == np.uint16

def test_backdrop_outside_slice_is_true_height(hills50):
    assert build_backdrop(CFG, hills50)[0, 0] == 10000        # 100.0 m

def test_backdrop_inside_slice_is_sunk_10m(hills50):
    assert build_backdrop(CFG, hills50)[400, 400] == 9500     # origin: 90.0 m

def test_backdrop_just_outside_slice_is_not_sunk(hills50):
    # sample (400, 426) is X = 1300, outside bounds_e max (X = 1100)
    assert build_backdrop(CFG, hills50)[400, 426] == 10000

def test_backdrop_void_is_sea_level(tmp_path):
    # raster of all nodata -> every sample outside the slice encodes 0.0 m (5000)
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement.** "Inside the slice" means strictly inside `bounds_e` and `bounds_n` from the config (not the snapped tile extent).
- [ ] **Step 4: Run tests** — all pass.
- [ ] **Step 5: Commit** — `feat: OS Terrain 50 backdrop`.

### Task 5: World build, manifest, determinism

**Files:**
- Create: `pipeline/ardudwy_pipeline/build.py`, `pipeline/ardudwy_pipeline/__main__.py`
- Test: `pipeline/tests/test_build.py`

**Interfaces:**
- Consumes: everything above
- Produces:
  - `build.build_world(cfg: WorldConfig, dtm: Path, terrain50: Path, sources: list[Source], out_dir: Path) -> None`
  - CLI `python -m ardudwy_pipeline build` reads `world.toml`, `pipeline/sources.toml`, `data/cache/*.vrt`, writes `public/world/`
  - Output layout and manifest exactly as in "Shared formats"

- [ ] **Step 1: Write the failing tests** (small config: 2 × 2 tiles, backdrop 5 × 5, synthetic rasters):

```python
def test_build_writes_every_tile_and_backdrop(out): ...
    # 4 height.bin files of 257*257*2 bytes; backdrop/height.bin of 5*5*2 bytes

def test_manifest_matches_format(out):
    m = json.loads((out / "manifest.json").read_text())
    assert m["version"] == 1 and m["tileSize"] == 256 and m["samples"] == 257
    assert m["height"] == {"offset": -100, "scale": 0.02}
    assert m["tiles"][0] == {"file": "tiles/-1_-1/height.bin", "tx": -1, "tz": -1}
    assert m["attribution"] == ["Attribution A", "Attribution B"]

def test_attribution_is_deduplicated_in_source_order(out): ...

def test_files_are_little_endian(out):
    raw = (out / "tiles/0_0/height.bin").read_bytes()
    assert int.from_bytes(raw[:2], "little") == 5000

def test_build_is_deterministic(tmp_path):
    # build twice into two directories; sha256 of every file, keyed by relative path, is identical

def test_all_shared_edges_agree(out):
    # for every pair of neighbouring tiles, east/west and north/south edge rows are equal
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement `build.py` and the CLI** (`fetch`, `build`, `coverage` subcommands). `build` clears `out_dir` first so stale tiles never survive.
- [ ] **Step 4: Run tests** — all pass.
- [ ] **Step 5: Build the real world.** `docker compose run --rm pipeline python -m ardudwy_pipeline build`. Expect 110 tile files, total size of `public/world/` under 20 MB.
- [ ] **Step 6: Commit** — `feat: world build and manifest`.

### Task 6: Web scaffold and world data modules

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/world/coords.ts`, `src/world/tileGrid.ts`, `src/world/manifest.ts`, `src/world/heightmap.ts`
- Test: `src/world/coords.test.ts`, `src/world/tileGrid.test.ts`, `src/world/manifest.test.ts`, `src/world/heightmap.test.ts`

**Interfaces:**
- Produces:
  - `coords.ts`: `type Origin = { e: number; n: number }`; `bngToWorld(e: number, n: number, o: Origin): { x: number; z: number }`; `worldToBng(x: number, z: number, o: Origin): { e: number; n: number }`
  - `tileGrid.ts`: `tileOf(x: number, z: number, tileSize: number): { tx: number; tz: number }`; `tileOrigin(tx: number, tz: number, tileSize: number): { x: number; z: number }`; `tileKey(tx: number, tz: number): string` → `"-6_-5"`
  - `manifest.ts`: `type HeightEncoding = { scale: number; offset: number }`; `type TileEntry = { tx: number; tz: number; file: string }`; `type WorldManifest = { version: 1; origin: Origin; tileSize: number; samples: number; height: HeightEncoding; tiles: TileEntry[]; backdrop: { file: string; samples: number; spacing: number }; attribution: string[] }`; `parseManifest(json: unknown): WorldManifest` (throws `Error` naming the bad field); `loadManifest(baseUrl: string): Promise<WorldManifest>`
  - `heightmap.ts`: `decodeHeights(buf: ArrayBuffer, samples: number, enc: HeightEncoding): Float32Array` (throws `Error` if `buf.byteLength !== samples * samples * 2`); `sampleHeight(heights: Float32Array, samples: number, spacing: number, localX: number, localZ: number): number` (bilinear, clamped to the grid)
  - Commands: `npm test` (Vitest, run once), `npm run dev`, `npm run build`

- [ ] **Step 1: Scaffold.** `package.json` with dependencies `three`; dev dependencies `typescript`, `vite`, `vitest`, `@types/three`. Scripts `dev`, `build`, `test` (`vitest run`). `npm install` in the project directory. Strict TypeScript.
- [ ] **Step 2: Write the failing tests**

```ts
const O = { e: 258100, n: 331250 };
test("origin", () => expect(bngToWorld(258100, 331250, O)).toEqual({ x: 0, z: 0 }));
test("north is -z", () => expect(bngToWorld(258200, 331350, O)).toEqual({ x: 100, z: -100 }));
test("round trip", () => expect(worldToBng(-12.5, 40.25, O)).toEqual({ e: 258087.5, n: 331209.75 }));

test("tileOf handles negatives and edges", () => {
  expect(tileOf(-0.5, -0.5, 256)).toEqual({ tx: -1, tz: -1 });
  expect(tileOf(256, 255.999, 256)).toEqual({ tx: 1, tz: 0 });
});
test("tileOrigin", () => expect(tileOrigin(-6, -5, 256)).toEqual({ x: -1536, z: -1280 }));
test("tileKey", () => expect(tileKey(-6, -5)).toBe("-6_-5"));

test("parseManifest accepts the pipeline format", () => { /* the JSON from Shared formats parses */ });
test("parseManifest rejects wrong version", () => expect(() => parseManifest({ ...good, version: 2 })).toThrow(/version/));
test("parseManifest rejects missing tiles", () => expect(() => parseManifest({ ...good, tiles: undefined })).toThrow(/tiles/));

test("decodeHeights", () => {
  const buf = new Uint16Array([5000, 6000, 0, 65535]).buffer;
  const h = decodeHeights(buf, 2, { scale: 0.02, offset: -100 });
  expect(Array.from(h).map((v) => +v.toFixed(2))).toEqual([0, 20, -100, 1210.7]);
});
test("decodeHeights rejects truncated file", () =>
  expect(() => decodeHeights(new ArrayBuffer(6), 2, { scale: 0.02, offset: -100 })).toThrow(/expected 8 bytes, got 6/));
test("sampleHeight interpolates and clamps", () => {
  const h = new Float32Array([0, 10, 20, 30]);            // 2x2, spacing 1
  expect(sampleHeight(h, 2, 1, 0.5, 0.5)).toBeCloseTo(15);
  expect(sampleHeight(h, 2, 1, -5, -5)).toBe(0);
});
```

- [ ] **Step 3: Run to verify failure** — `npm test`.
- [ ] **Step 4: Implement the four modules.** `decodeHeights` reads with `DataView` as little-endian regardless of host byte order.
- [ ] **Step 5: Run tests** — all pass.
- [ ] **Step 6: Commit** — `feat: web scaffold and world data modules`.

### Task 7: Terrain meshes, scene, fly camera, overlay

**Files:**
- Create: `src/world/terrainMesh.ts`, `src/world/world.ts`, `src/camera/flyCamera.ts`, `src/debug/overlay.ts`, `src/main.ts`
- Test: `src/world/terrainMesh.test.ts`, `src/world/world.test.ts`, `src/camera/flyCamera.test.ts`

**Interfaces:**
- Consumes: Task 6 modules
- Produces:
  - `terrainMesh.ts`: `buildTerrainGeometry(heights: Float32Array, samples: number, spacing: number, stride: number): THREE.BufferGeometry` — vertices at local `(i*spacing, h, j*spacing)` for every `stride`-th sample, indexed triangles facing +Y, vertex normals computed
  - `world.ts`: `type LoadResult = { group: THREE.Group; failed: { key: string; reason: string }[] }`; `loadWorld(manifest: WorldManifest, baseUrl: string, fetchBuf: (url: string) => Promise<ArrayBuffer>): Promise<LoadResult>`
  - `flyCamera.ts`: `type FlyInput = { forward: number; right: number; up: number; boost: boolean }`; `stepFly(pos: THREE.Vector3, yaw: number, pitch: number, input: FlyInput, dt: number): void` (mutates `pos`); `attachFlyControls(camera: THREE.PerspectiveCamera, dom: HTMLElement): { update(dt: number): void }`
  - `overlay.ts`: `createOverlay(attribution: string[]): { setStats(fps: number, ms: number, e: number, n: number, height: number): void; showError(message: string): void }`

- [ ] **Step 1: Write the failing tests**

```ts
test("geometry vertex and triangle counts at stride 2", () => {
  const g = buildTerrainGeometry(new Float32Array(257 * 257), 257, 1, 2);
  expect(g.getAttribute("position").count).toBe(129 * 129);
  expect(g.getIndex()!.count).toBe(128 * 128 * 6);
});
test("geometry places heights on Y and spans the full tile", () => {
  const h = new Float32Array(9).fill(5);                    // 3x3
  const p = buildTerrainGeometry(h, 3, 128, 1).getAttribute("position");
  expect([p.getX(8), p.getY(8), p.getZ(8)]).toEqual([256, 5, 256]);
});
test("flat terrain normals point up", () => { /* every normal is (0, 1, 0) */ });
test("stride that does not divide samples-1 throws", () =>
  expect(() => buildTerrainGeometry(new Float32Array(257 * 257), 257, 1, 3)).toThrow(/stride/));

test("loadWorld positions each tile at its origin", async () => {
  /* 2 tiles from a fake fetchBuf; mesh named "tile:-1_0" has position.x === -256, position.z === 0 */
});
test("loadWorld reports a failed tile and still loads the rest", async () => {
  /* fetchBuf rejects for one tile and returns a short buffer for another:
     failed has both keys with reasons; the third tile's mesh is in the group */
});
test("loadWorld adds the backdrop centred on the origin", async () => {
  /* mesh named "backdrop"; position.x === -(samples-1)/2 * spacing, same for z */
});

test("stepFly moves forward along yaw", () => {
  const p = new THREE.Vector3();
  stepFly(p, 0, 0, { forward: 1, right: 0, up: 0, boost: false }, 1);
  expect(p.z).toBeCloseTo(-30);                              // 30 m/s, yaw 0 looks north
});
test("stepFly boost is 10x", () => { /* 300 m in 1 s */ });
```

- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement `terrainMesh.ts`, `world.ts`, `flyCamera.ts`.** Detailed tiles use `stride = 2`; the backdrop uses `stride = 1`. One shared `MeshStandardMaterial` for tiles, one for the backdrop. Fly controls: click to capture the pointer, mouse looks, W/S/A/D move, Space/C up/down, Shift boosts.
- [ ] **Step 4: Run tests** — all pass.
- [ ] **Step 5: Implement `overlay.ts` and `main.ts`.** `main.ts`: if `canvas.getContext("webgl2")` is null, show "This game needs WebGL 2, which this browser does not provide." and stop. Otherwise load the manifest from `world/`, call `loadWorld`, show one overlay error line per failed tile ("Tile -6_-5 failed to load: <reason>"), and if the manifest itself fails show that error full-screen. Renderer pixel ratio is chosen so the drawing buffer never exceeds 1920 × 1080. Camera starts at world (0, 150 m above the terrain, 0) looking north, far plane 60 km, sky-coloured clear colour with matching distance fog, one directional light and a hemisphere light. The overlay shows fps, frame time in ms, E and N to the metre, camera height, and the manifest's attribution strings along the bottom edge.
- [ ] **Step 6: Verify in the browser.** `npm run dev`, open the page in Chrome. Expected: terrain of Harlech with the castle rock and the scarp visible, flat sea to the west, mountains on the northern horizon, no gaps between tiles, no backdrop poking through, overlay updating. Rename one tile directory under `public/world/tiles/` and reload: the page names that tile in an error and draws the rest. Restore it.
- [ ] **Step 7: Commit** — `feat: fly over real Harlech terrain`.

### Task 8: Performance check and author review

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Measure.** `npm run build`, serve `dist/` with `npx vite preview`, open in Chrome on the author's machine at a 1920 × 1080 window. Record fps and frame time from the overlay at three positions: over the castle (E 258100, N 331250), over the beach (about E 257000, N 331300), and 1 km up looking north. Target: 60 fps at all three. Record total transferred size on first load from the Network panel; target under 50 MB.
- [ ] **Step 2: If a target is missed,** raise the tile stride to 4 for tiles further than 768 m from the camera (re-evaluated when the camera crosses a tile boundary) and measure again. Do not add anything else; streaming and proper levels of detail belong to step 2 of the spec.
- [ ] **Step 3: Write the README** build instructions (`docker compose run --rm pipeline python -m ardudwy_pipeline fetch`, `... build`, `npm install`, `npm run dev`) and the data attribution statements.
- [ ] **Step 4: Run everything once more.** `docker compose run --rm pipeline pytest pipeline/tests -q` and `npm test` — all pass.
- [ ] **Step 5: Commit** — `docs: build instructions and measurements`.
- [ ] **Step 6: Hand to the author.** They fly it and say whether the lie of the land is right: the castle rock, the drop to the lower town and the morfa, the dunes, the skyline to the north. Record what they say is wrong. Step 1 is not done until they say it looks right.
