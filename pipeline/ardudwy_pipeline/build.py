"""Write the world: terrain tiles, backdrop and manifest."""

import json
import shutil

import numpy as np
from pathlib import Path

from .backdrop import build_backdrop
from .barriers import build_barriers
from .buildings import build_buildings
from .config import WorldConfig
from .fetch import Source
from .grid import slice_tiles, tile_index, tile_near, tile_origin_bng, world_to_bng
from .landcover import CLASSES, STEP, area_index, areas_on_tile, build_landcover, prepare_areas
from .parallel import LIGHT, parallel_map, workers_wanted
from .osm import load_snapshot
from .levelling import level_tile, road_corridors, smooth_centres
from .roads import build_roads, fit_roads
from .structures import CELL, build_structure, castle_polygon, structure_window
from .vegetation import PLANT_BYTES, packed_vegetation
from .water import build_water
from .tilecache import CODE_KEYS, TileCache, key as cache_key
from .terrain import HEIGHT_OFFSET, HEIGHT_SCALE, SEA_BED, build_tile, decode_heights, ease_under, encode_heights

MANIFEST_VERSION = 1
BACKDROP_FILE = "backdrop/height.bin"
ROADS_FILE = "roads.json"
CASTLE_FILE = "structures/castle.bin"
BUILDINGS_FILE = "buildings.json"
WATER_FILE = "water.json"
BARRIERS_FILE = "barriers.json"
OSM_LICENCE = "ODbL-1.0 https://opendatacommons.org/licenses/odbl/1-0/"
OSM_SOURCE = "© OpenStreetMap contributors https://www.openstreetmap.org/copyright"


COARSE_FILE = "coarse.bin"
COARSE_STRIDE = 4
# the coarse level's land cover: every 4th cover sample (8 m), on every other coarse height sample, which is
# all the distant stand-ins use; without it they were one flat green, paler than the grass beside them
COARSE_COVER_STRIDE = 4
COARSE_COVER_FILE = "coarse_cover.bin"


def _bilinear(metres, x: float, z: float) -> float:
    """A tile's height (metres, (j, i) at (i, j) from its corner) between its samples at (x, z) from its corner."""
    n = metres.shape[0] - 1
    x, z = min(max(x, 0.0), float(n)), min(max(z, 0.0), float(n))
    i, j = min(int(x), n - 1), min(int(z), n - 1)
    fx, fz = x - i, z - j
    top = metres[j, i] * (1 - fx) + metres[j, i + 1] * fx
    bottom = metres[j + 1, i] * (1 - fx) + metres[j + 1, i + 1] * fx
    return float(top * (1 - fz) + bottom * fz)


def _read_heights(path: Path, samples: int) -> np.ndarray:
    return decode_heights(np.fromfile(path, dtype="<u2").reshape(samples, samples))


def _write_heights(path: Path, values) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(values.astype("<u2").tobytes())


def build_world(
    cfg: WorldConfig,
    dtm: Path,
    terrain50: Path,
    sources: list[Source],
    out_dir: Path,
    osm: Path | None = None,
    dsm: Path | None = None,
    cache: Path | None = None,
) -> None:
    """Build into a temporary directory and swap it in, so a failed build
    never destroys the world that was there before. With `cache`, tiles whose inputs
    haven't changed are copied from it instead of being built again (tilecache.py)."""
    for src in (dtm, terrain50, osm, dsm):
        if src is not None and not Path(src).exists():
            raise FileNotFoundError(f"{src} is missing: run `fetch` before `build`")
    final_dir = out_dir
    out_dir = final_dir.with_name(f".{final_dir.name}.building")
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)
    try:
        _write_world(cfg, dtm, terrain50, sources, out_dir, osm, dsm, TileCache(cache))
    except BaseException:
        shutil.rmtree(out_dir, ignore_errors=True)
        raise
    if final_dir.exists():
        # what the other stages wrote into the world (`places`, `railway`, `airfield`) isn't this build's: carried
        # over, or a rebuild alone left the game with no runways, no track and no place names (`build` from the
        # command line then makes them again from the same snapshot and origin; this is the backstop)
        for name in KEPT_FROM_OTHER_STAGES:
            if (final_dir / name).exists() and not (out_dir / name).exists():
                shutil.copy2(final_dir / name, out_dir / name)
        shutil.rmtree(final_dir)
    out_dir.rename(final_dir)


KEPT_FROM_OTHER_STAGES = ("places.json", "railway.json", "airfield.json")


RASTER_KINDS = ("dtm", "terrain50")
WINDOW_MARGIN = 16  # metres round a tile whose rasters it depends on (sampling reaches a little past its edge)


def _rasters_under(tx: int, tz: int, cfg: WorldConfig, sources: list[Source], dtm: Path | None = None) -> list[str]:
    """The checksums of the height rasters a tile is made from: each LiDAR window over it, and
    every raster without a window (OS Terrain 50, which fills voids anywhere)."""
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    e1, n1 = e0 + cfg.tile_size, n0 - cfg.tile_size
    out = []
    for s in sources:
        if s.kind not in RASTER_KINDS:
            continue
        if s.window is not None:
            we0, wn0, we1, wn1 = s.window
            if we1 < e0 - WINDOW_MARGIN or we0 > e1 + WINDOW_MARGIN or wn1 < n1 - WINDOW_MARGIN or wn0 > n0 + WINDOW_MARGIN:
                continue
        out.append(f"{s.kind}:{s.sha256}")
    eased = ease_under(dtm, e0 - WINDOW_MARGIN, n1 - WINDOW_MARGIN, e1 + WINDOW_MARGIN, n0 + WINDOW_MARGIN) if dtm is not None else None
    return out + ([f"ease:{eased}"] if eased else [])


def _carve_on_tile(tx: int, tz: int, cfg: WorldConfig, carve: list, index: dict | None = None) -> list:
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    n = cfg.tile_size
    pool = carve if index is None else [carve[k] for k in index.get((tx, tz), ())]
    return [
        entry for entry in pool
        for outline in [entry[0]]
        if not (max(p[0] for p in outline) < e0 or min(p[0] for p in outline) > e0 + n
                or min(p[1] for p in outline) > n0 or max(p[1] for p in outline) < n0 - n)
    ]


# the read-only context the tile workers are forked with (_write_world sets it before each pool)
_TILES: dict = {}


def _carve_index(carve: list, cfg: WorldConfig) -> dict:
    """The water to carve by the tiles it reaches (grid.tile_index)."""
    boxes = []
    for entry in carve:
        es, ns = [p[0] for p in entry[0]], [p[1] for p in entry[0]]
        boxes.append((min(es) - cfg.origin_e, cfg.origin_n - max(ns), max(es) - cfg.origin_e, cfg.origin_n - min(ns)))
    return tile_index(boxes, cfg.tile_size)


# what each kind of tile is made by, and nothing else: a change to one of these, or to anything they run, makes that kind
# again (tilecache.py PRODUCERS)
def _heights_of(tx, tz, c, carved):
    return build_tile(tx, tz, c["cfg"], c["dtm"], c["terrain50"], water=carved)


def _cover_of(tx, tz, c, encoded):
    return build_landcover(tx, tz, c["cfg"], decode_heights(encoded), areas=c["areas"], index=c["area_index"]).tobytes()


def _levelled(encoded, x0, z0, near):
    return encode_heights(level_tile(decode_heights(encoded), x0, z0, near))


def height_key_of(tx, tz, cfg, sources, carved, dtm):
    return cache_key("height", tx, tz, cfg.tile_size, cfg.origin_e, cfg.origin_n, _rasters_under(tx, tz, cfg, sources, dtm), carved)


def _measure_tile(job):
    """One tile's heights (from the cache, or built) and land cover written, and what's gathered from it: its
    height key, the heights under the road middles on it, its manifest entry, its coarse cover strip, and the
    cache's hits and misses."""
    tx, tz, points = job
    c = _TILES
    cfg, out_dir = c["cfg"], c["out_dir"]
    cache = TileCache(c["cache_root"])
    rel = f"tiles/{tx}_{tz}/height.bin"
    carved = _carve_on_tile(tx, tz, cfg, c["carve"], c["carve_index"])
    height_key = height_key_of(tx, tz, cfg, c["sources"], carved, c["dtm"])
    hit = cache.get(height_key)
    if hit is not None:
        encoded = np.frombuffer(hit, dtype="<u2").reshape(cfg.tile_size + 1, cfg.tile_size + 1)
    else:
        encoded = _heights_of(tx, tz, c, carved)
        cache.put(height_key, np.ascontiguousarray(encoded, dtype="<u2").tobytes())
    _write_heights(out_dir / rel, encoded)
    raw = []
    if points:
        metres = decode_heights(encoded)
        x0, z0 = tx * cfg.tile_size, tz * cfg.tile_size
        raw = [_bilinear(metres, x - x0, z - z0) for x, z in points]
    entry = {"file": rel, "tx": tx, "tz": tz}
    strip = None
    if c["covered"]:
        cover_rel = f"tiles/{tx}_{tz}/cover.bin"
        cover_key = cache_key("cover", height_key, areas_on_tile(c["areas"], tx, tz, cfg, c["area_index"]))
        cover_bytes = cache.get(cover_key)
        if cover_bytes is None:
            cover_bytes = _cover_of(tx, tz, c, encoded)
            cache.put(cover_key, cover_bytes)
        (out_dir / cover_rel).write_bytes(cover_bytes)
        n = cfg.tile_size // STEP + 1
        strip = np.frombuffer(cover_bytes, np.uint8).reshape(n, n)[::COARSE_COVER_STRIDE, ::COARSE_COVER_STRIDE].tobytes()
        entry["cover"] = cover_rel
    return height_key, raw, entry, strip, cache.hits, cache.misses


def _flat_seabed(encoded):
    """Only the exact fill height, including the entire shared border."""
    bed = round((SEA_BED - HEIGHT_OFFSET) / HEIGHT_SCALE)
    return bool(encoded[0, 0] == bed and np.all(encoded == bed))


def _level_tile_job(job):
    """One tile's ground levelled across the roads reaching it (from the cache, or done), and its coarse strip,
    whether it was levelled, and the cache's hits and misses."""
    tx, tz = job
    c = _TILES
    cfg, out_dir = c["cfg"], c["out_dir"]
    cache = TileCache(c["cache_root"])
    rel = f"tiles/{tx}_{tz}/height.bin"
    x0, z0 = tx * cfg.tile_size, tz * cfg.tile_size
    x1, z1 = x0 + cfg.tile_size, z0 + cfg.tile_size
    pool = [c["corridors"][k] for k in c["corridor_index"].get((tx, tz), ())]
    near = [r for r in pool if r["box"][2] >= x0 and r["box"][0] <= x1 and r["box"][3] >= z0 and r["box"][1] <= z1]
    encoded = np.fromfile(out_dir / rel, dtype="<u2").reshape(cfg.tile_size + 1, cfg.tile_size + 1)
    did = 0
    if near:
        level_key = cache_key("level", c["height_keys"][(tx, tz)], [
            [[round(v, 2) for p in r["points"] for v in p], [round(v, 2) for e in r["sides"] for v in e], [round(v, 2) for v in r["heights"]]]
            for r in near
        ])
        hit = cache.get(level_key)
        if hit is not None:
            encoded = np.frombuffer(hit, dtype="<u2").reshape(cfg.tile_size + 1, cfg.tile_size + 1)
        else:
            encoded = _levelled(encoded, x0, z0, near)
            cache.put(level_key, np.ascontiguousarray(encoded, dtype="<u2").tobytes())
        _write_heights(out_dir / rel, encoded)
        did = 1
    return encoded[::COARSE_STRIDE, ::COARSE_STRIDE].astype("<u2").tobytes(), did, cache.hits, cache.misses, _flat_seabed(encoded)


def _stage(name: str, since: list) -> None:
    """A line in the build's log as each stage ends, with how long it took (a county's build is hours: where it
    is must be visible)."""
    import time

    now = time.monotonic()
    print(f"stage: {name} ({now - since[0]:.0f} s)", flush=True)
    since[0] = now


def carved(bodies: list, cfg: WorldConfig) -> list:
    """The water as it's carved into the tiles: (ring, level) in BNG, and the holes where there are any."""
    carve = []
    for body in bodies:
        pts = body["points"]
        ring = [world_to_bng(pts[k], pts[k + 1], cfg) for k in range(0, len(pts), 2)]
        holes = []
        for h in body.get("holes", []):
            hr = [world_to_bng(h[k], h[k + 1], cfg) for k in range(0, len(h), 2)]
            holes.append(hr + hr[:1])
        carve.append((ring + ring[:1], body["level"], holes) if holes else (ring + ring[:1], body["level"]))
    return carve


def _write_world(cfg, dtm, terrain50, sources, out_dir, osm, dsm, cache: TileCache | None = None) -> None:
    import time

    since = [time.monotonic()]
    cache = cache or TileCache(None)
    snapshot = load_snapshot(osm) if osm is not None else None
    _stage(f"OpenStreetMap read ({len(snapshot['ways']) if snapshot else 0} ways)", since)
    water_bodies = build_water(snapshot, cfg, dtm) if snapshot is not None else []
    _stage(f"water ({len(water_bodies)} bodies)", since)
    carve = carved(water_bodies, cfg)

    areas = prepare_areas(snapshot["ways"]) if snapshot is not None else []
    # the buildings, then the roads fitted between them (roads.py fit_roads), then the ground levelled across
    # the roads (levelling.py): first the tiles as the LiDAR has them, each road's middle measured on them;
    # then each tile levelled across the roads that reach it
    built = None
    if snapshot is not None and dsm is not None:
        built = build_buildings(snapshot, cfg, dsm, dtm, recover=True, coarse=terrain50, cache_root=cache.root, sources=sources)
    _stage(f"buildings ({len(built or [])})", since)
    fitted = fit_roads(build_roads(snapshot, cfg), built or []) if snapshot is not None else []
    _stage(f"roads fitted ({len(fitted)})", since)
    corridors = road_corridors(fitted)
    on_tile: dict[tuple[int, int], list[tuple[dict, int]]] = {}
    for c in corridors:
        for k, (x, z) in enumerate(c["points"]):
            on_tile.setdefault(tile_near(x, z, cfg), []).append((c, k))
    height_keys = {}
    tiles = []
    coarse = []  # every tile on a 4 m grid, in one file: the game's heights everywhere from the start
    coarse_cover = []  # and its land cover, coarser still
    _stage(f"road corridors ({len(corridors)})", since)
    every = slice_tiles(cfg)
    # each tile's heights and land cover, then (below) the ground levelled across the roads: tile by tile, on all
    # the cores (parallel.py). The tiles are independent: each writes its own files and cache entries; what was
    # gathered across them (the roads' middles measured, the coarse grids) comes back with each and is joined here
    # in the tiles' order. The rest (the water to carve, the fields and woods, the roads) is indexed by tile, for
    # each tile's own instead of a search of a county's every one for every tile.
    _TILES.clear()
    _TILES.update(
        cfg=cfg, dtm=dtm, terrain50=terrain50, sources=sources, out_dir=out_dir, cache_root=cache.root,
        carve=carve, carve_index=_carve_index(carve, cfg), areas=areas, area_index=area_index(areas, cfg) if areas else {},
        covered=snapshot is not None,
    )
    jobs = [(tx, tz, [tuple(c["points"][k]) for c, k in on_tile.get((tx, tz), ())]) for tx, tz in every]
    measured = parallel_map(_measure_tile, jobs, workers_wanted(LIGHT), chunksize=32, fork=True, progress=lambda n: print(f"tiles: {n} of {len(every)} measured", flush=True))
    for (tx, tz), (height_key, raw, entry, cover_strip, hits, misses) in zip(every, measured):
        height_keys[(tx, tz)] = height_key
        for (c, k), v in zip(on_tile.get((tx, tz), ()), raw):
            c["raw"][k] = v
        if cover_strip is not None:
            coarse_cover.append(cover_strip)
        tiles.append(entry)
        cache.hits += hits
        cache.misses += misses

    _stage("tiles measured", since)
    smooth_centres(corridors)
    _TILES.update(corridors=corridors, corridor_index=tile_index([c["box"] for c in corridors], cfg.tile_size), height_keys=height_keys)
    levels = parallel_map(_level_tile_job, every, workers_wanted(LIGHT), chunksize=32, fork=True, progress=lambda n: print(f"tiles: {n} of {len(every)} levelled", flush=True))
    levelled = 0
    for tile, (strip, did, hits, misses, seabed) in zip(tiles, levels, strict=True):
        if seabed:
            tile["flatBed"] = SEA_BED
        coarse.append(strip)
        levelled += did
        cache.hits += hits
        cache.misses += misses
    print(f"the ground levelled across {len(corridors)} roads on {levelled} tiles")

    if cache.root is not None:
        print(f"tiles: {cache.hits} from the cache, {cache.misses} built")
        # (the code each region's kept tiles were last made by: scripts/same-tiles.py)
        last = cache.root / "code.json"
        cache.root.mkdir(parents=True, exist_ok=True)
        made_by = json.loads(last.read_text()) if last.exists() else {}
        last.write_text(json.dumps({**made_by, dtm.name.split(".")[0]: CODE_KEYS}, indent=1, sort_keys=True))
    (out_dir / COARSE_FILE).write_bytes(b"".join(coarse))
    if coarse_cover:
        (out_dir / COARSE_COVER_FILE).write_bytes(b"".join(coarse_cover))
    _write_heights(out_dir / BACKDROP_FILE, build_backdrop(cfg, terrain50, dtm))
    _stage("tiles levelled, and the backdrop", since)

    manifest = {
        "attribution": list(dict.fromkeys(s.attribution for s in sources)),
        "backdrop": {
            "file": BACKDROP_FILE,
            "samples": cfg.backdrop_samples,
            "spacing": cfg.backdrop_spacing,
        },
        "coarse": {"file": COARSE_FILE, "samples": cfg.tile_size // COARSE_STRIDE + 1, "stride": COARSE_STRIDE},
        "height": {"offset": int(HEIGHT_OFFSET), "scale": HEIGHT_SCALE},
        "origin": {"e": cfg.origin_e, "n": cfg.origin_n},
        "samples": cfg.tile_size + 1,
        "tileSize": cfg.tile_size,
        "tiles": tiles,
        "version": MANIFEST_VERSION,
    }
    if snapshot is not None:
        manifest["cover"] = {"classes": list(CLASSES), "samples": cfg.tile_size // STEP + 1, "step": STEP}
        manifest["coarse"]["cover"] = {
            "file": COARSE_COVER_FILE,
            "samples": (cfg.tile_size // STEP) // COARSE_COVER_STRIDE + 1,
        }
    if snapshot is not None:
        roads = {
            "licence": OSM_LICENCE,
            "source": OSM_SOURCE,
            "roads": fitted,
        }
        (out_dir / ROADS_FILE).write_text(
            json.dumps(roads, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        manifest["roads"] = {"file": ROADS_FILE}
    if snapshot is not None:
        water = {"licence": OSM_LICENCE, "source": OSM_SOURCE, "water": water_bodies}
        (out_dir / WATER_FILE).write_text(
            json.dumps(water, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        manifest["water"] = {"file": WATER_FILE}
        barriers = {"licence": OSM_LICENCE, "source": OSM_SOURCE, "barriers": build_barriers(snapshot, cfg)}
        (out_dir / BARRIERS_FILE).write_text(
            json.dumps(barriers, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        manifest["barriers"] = {"file": BARRIERS_FILE}
    if snapshot is not None and dsm is not None:
        plants = packed_vegetation(snapshot, cfg, dsm, dtm, cache.root, sources)
        _stage("barriers and plants", since)
        manifest["vegetation"] = {}
        for kind in ("trees", "bushes"):
            rel = f"vegetation/{kind}.bin"
            (out_dir / rel).parent.mkdir(parents=True, exist_ok=True)
            (out_dir / rel).write_bytes(plants[kind])
            manifest["vegetation"][kind] = {"file": rel, "count": len(plants[kind]) // PLANT_BYTES}
        buildings = {
            "licence": OSM_LICENCE,
            "source": OSM_SOURCE
            + "; buildings marked origin=lidar and all heights are from Welsh Government LiDAR (OGL v3)",
            "buildings": built,
        }
        (out_dir / BUILDINGS_FILE).write_text(
            json.dumps(buildings, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        manifest["buildings"] = {"file": BUILDINGS_FILE}
    polygon = castle_polygon(snapshot, (cfg.origin_e, cfg.origin_n)) if snapshot is not None else None
    if polygon is not None and dsm is not None:
        window = structure_window(polygon)
        grid = build_structure(polygon, dsm, dtm, window)
        _write_heights(out_dir / CASTLE_FILE, grid)
        manifest["structures"] = [
            {
                "name": "Castell Harlech",
                "file": CASTLE_FILE,
                "cols": int(grid.shape[1]),
                "rows": int(grid.shape[0]),
                "cell": CELL,
                "x": window[0] - cfg.origin_e,
                "z": cfg.origin_n - window[3],
            }
        ]

    text = json.dumps(manifest, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    (out_dir / "manifest.json").write_text(text, encoding="utf-8")
