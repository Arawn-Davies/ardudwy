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
from .grid import slice_tiles, tile_origin_bng, world_to_bng
from .landcover import CLASSES, STEP, areas_on_tile, build_landcover, prepare_areas
from .osm import load_snapshot
from .levelling import level_tile, road_corridors, smooth_centres
from .roads import build_roads, fit_roads
from .structures import CELL, build_structure, castle_polygon, structure_window
from .vegetation import build_vegetation, pack
from .water import build_water
from .tilecache import TileCache, key as cache_key
from .terrain import HEIGHT_OFFSET, HEIGHT_SCALE, build_tile, decode_heights, encode_heights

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


def _rasters_under(tx: int, tz: int, cfg: WorldConfig, sources: list[Source]) -> list[str]:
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
    return out


def _carve_on_tile(tx: int, tz: int, cfg: WorldConfig, carve: list) -> list:
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    n = cfg.tile_size
    return [
        entry for entry in carve
        for outline in [entry[0]]
        if not (max(p[0] for p in outline) < e0 or min(p[0] for p in outline) > e0 + n
                or min(p[1] for p in outline) > n0 or max(p[1] for p in outline) < n0 - n)
    ]


def _stage(name: str, since: list) -> None:
    """A line in the build's log as each stage ends, with how long it took (a county's build is hours: where it
    is must be visible)."""
    import time

    now = time.monotonic()
    print(f"stage: {name} ({now - since[0]:.0f} s)", flush=True)
    since[0] = now


def _write_world(cfg, dtm, terrain50, sources, out_dir, osm, dsm, cache: TileCache | None = None) -> None:
    import time

    since = [time.monotonic()]
    cache = cache or TileCache(None)
    snapshot = load_snapshot(osm) if osm is not None else None
    _stage(f"OpenStreetMap read ({len(snapshot['ways']) if snapshot else 0} ways)", since)
    water_bodies = build_water(snapshot, cfg, dtm) if snapshot is not None else []
    _stage(f"water ({len(water_bodies)} bodies)", since)
    carve = []
    for body in water_bodies:
        pts = body["points"]
        ring = [world_to_bng(pts[k], pts[k + 1], cfg) for k in range(0, len(pts), 2)]
        holes = []
        for h in body.get("holes", []):
            hr = [world_to_bng(h[k], h[k + 1], cfg) for k in range(0, len(h), 2)]
            holes.append(hr + hr[:1])
        carve.append((ring + ring[:1], body["level"], holes) if holes else (ring + ring[:1], body["level"]))

    areas = prepare_areas(snapshot["ways"]) if snapshot is not None else []
    # the buildings, then the roads fitted between them (roads.py fit_roads), then the ground levelled across
    # the roads (levelling.py): first the tiles as the LiDAR has them, each road's middle measured on them;
    # then each tile levelled across the roads that reach it
    built = build_buildings(snapshot, cfg, dsm, dtm, recover=True, coarse=terrain50) if snapshot is not None and dsm is not None else None
    _stage(f"buildings ({len(built or [])})", since)
    fitted = fit_roads(build_roads(snapshot, cfg), built or []) if snapshot is not None else []
    _stage(f"roads fitted ({len(fitted)})", since)
    corridors = road_corridors(fitted)
    on_tile: dict[tuple[int, int], list[tuple[dict, int]]] = {}
    for c in corridors:
        for k, (x, z) in enumerate(c["points"]):
            on_tile.setdefault((int(x // cfg.tile_size), int(z // cfg.tile_size)), []).append((c, k))
    height_keys = {}
    tiles = []
    coarse = []  # every tile on a 4 m grid, in one file: the game's heights everywhere from the start
    coarse_cover = []  # and its land cover, coarser still
    _stage(f"road corridors ({len(corridors)})", since)
    every = slice_tiles(cfg)
    for done, (tx, tz) in enumerate(every):
        if done % 2000 == 0:
            print(f"tiles: {done} of {len(every)} measured", flush=True)
        rel = f"tiles/{tx}_{tz}/height.bin"
        carved = _carve_on_tile(tx, tz, cfg, carve)
        height_key = cache_key("height", tx, tz, cfg.tile_size, cfg.origin_e, cfg.origin_n,
                               _rasters_under(tx, tz, cfg, sources), carved)
        hit = cache.get(height_key)
        if hit is not None:
            encoded = np.frombuffer(hit, dtype="<u2").reshape(cfg.tile_size + 1, cfg.tile_size + 1)
        else:
            encoded = build_tile(tx, tz, cfg, dtm, terrain50, water=carved)
            cache.put(height_key, np.ascontiguousarray(encoded, dtype="<u2").tobytes())
        _write_heights(out_dir / rel, encoded)
        height_keys[(tx, tz)] = height_key
        if (tx, tz) in on_tile:
            metres = decode_heights(encoded)
            x0, z0 = tx * cfg.tile_size, tz * cfg.tile_size
            for c, k in on_tile[(tx, tz)]:
                x, z = c["points"][k]
                c["raw"][k] = _bilinear(metres, x - x0, z - z0)
        entry = {"file": rel, "tx": tx, "tz": tz}
        if snapshot is not None:
            cover_rel = f"tiles/{tx}_{tz}/cover.bin"
            cover_key = cache_key("cover", height_key, areas_on_tile(areas, tx, tz, cfg))
            cover_bytes = cache.get(cover_key)
            if cover_bytes is None:
                cover_bytes = build_landcover(tx, tz, cfg, decode_heights(encoded), areas=areas).tobytes()
                cache.put(cover_key, cover_bytes)
            (out_dir / cover_rel).write_bytes(cover_bytes)
            n = cfg.tile_size // STEP + 1
            coarse_cover.append(np.frombuffer(cover_bytes, np.uint8).reshape(n, n)[::COARSE_COVER_STRIDE, ::COARSE_COVER_STRIDE].tobytes())
            entry["cover"] = cover_rel
        tiles.append(entry)

    _stage("tiles measured", since)
    smooth_centres(corridors)
    levelled = 0
    for done, (tx, tz) in enumerate(every):
        if done % 2000 == 0:
            print(f"tiles: {done} of {len(every)} levelled", flush=True)
        rel = f"tiles/{tx}_{tz}/height.bin"
        x0, z0 = tx * cfg.tile_size, tz * cfg.tile_size
        x1, z1 = x0 + cfg.tile_size, z0 + cfg.tile_size
        near = [c for c in corridors if c["box"][2] >= x0 and c["box"][0] <= x1 and c["box"][3] >= z0 and c["box"][1] <= z1]
        encoded = np.fromfile(out_dir / rel, dtype="<u2").reshape(cfg.tile_size + 1, cfg.tile_size + 1)
        if near:
            level_key = cache_key("level", height_keys[(tx, tz)], [
                [[round(v, 2) for p in c["points"] for v in p], [round(v, 2) for e in c["sides"] for v in e], [round(v, 2) for v in c["heights"]]]
                for c in near
            ])
            hit = cache.get(level_key)
            if hit is not None:
                encoded = np.frombuffer(hit, dtype="<u2").reshape(cfg.tile_size + 1, cfg.tile_size + 1)
            else:
                encoded = encode_heights(level_tile(decode_heights(encoded), x0, z0, near))
                cache.put(level_key, np.ascontiguousarray(encoded, dtype="<u2").tobytes())
            _write_heights(out_dir / rel, encoded)
            levelled += 1
        coarse.append(encoded[::COARSE_STRIDE, ::COARSE_STRIDE].astype("<u2").tobytes())
    print(f"the ground levelled across {len(corridors)} roads on {levelled} tiles")

    if cache.root is not None:
        print(f"tiles: {cache.hits} from the cache, {cache.misses} built")
    (out_dir / COARSE_FILE).write_bytes(b"".join(coarse))
    if coarse_cover:
        (out_dir / COARSE_COVER_FILE).write_bytes(b"".join(coarse_cover))
    _write_heights(out_dir / BACKDROP_FILE, build_backdrop(cfg, terrain50, dtm))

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
        plants = build_vegetation(snapshot, cfg, dsm, dtm)
        manifest["vegetation"] = {}
        for kind in ("trees", "bushes"):
            rel = f"vegetation/{kind}.bin"
            (out_dir / rel).parent.mkdir(parents=True, exist_ok=True)
            (out_dir / rel).write_bytes(pack(plants[kind]))
            manifest["vegetation"][kind] = {"file": rel, "count": len(plants[kind])}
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
    polygon = castle_polygon(snapshot) if snapshot is not None else None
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
