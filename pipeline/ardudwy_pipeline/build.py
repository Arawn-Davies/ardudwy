"""Write the world: terrain tiles, backdrop and manifest."""

import json
import shutil
from pathlib import Path

from .backdrop import build_backdrop
from .barriers import build_barriers
from .buildings import build_buildings
from .config import WorldConfig
from .fetch import Source
from .grid import slice_tiles, world_to_bng
from .landcover import CLASSES, STEP, build_landcover
from .osm import load_snapshot
from .roads import build_roads
from .structures import CELL, build_structure, castle_polygon, structure_window
from .vegetation import build_vegetation, pack
from .water import build_water
from .terrain import HEIGHT_OFFSET, HEIGHT_SCALE, build_tile, decode_heights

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
) -> None:
    """Build into a temporary directory and swap it in, so a failed build
    never destroys the world that was there before."""
    for src in (dtm, terrain50, osm, dsm):
        if src is not None and not Path(src).exists():
            raise FileNotFoundError(f"{src} is missing: run `fetch` before `build`")
    final_dir = out_dir
    out_dir = final_dir.with_name(f".{final_dir.name}.building")
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True)
    try:
        _write_world(cfg, dtm, terrain50, sources, out_dir, osm, dsm)
    except BaseException:
        shutil.rmtree(out_dir, ignore_errors=True)
        raise
    if final_dir.exists():
        shutil.rmtree(final_dir)
    out_dir.rename(final_dir)


def _write_world(cfg, dtm, terrain50, sources, out_dir, osm, dsm) -> None:
    snapshot = load_snapshot(osm) if osm is not None else None
    water_bodies = build_water(snapshot, cfg, dtm) if snapshot is not None else []
    carve = []
    for body in water_bodies:
        pts = body["points"]
        ring = [world_to_bng(pts[k], pts[k + 1], cfg) for k in range(0, len(pts), 2)]
        carve.append((ring + ring[:1], body["level"]))

    tiles = []
    coarse = []  # every tile on a 4 m grid, in one file: the game's heights everywhere from the start
    for tx, tz in slice_tiles(cfg):
        rel = f"tiles/{tx}_{tz}/height.bin"
        encoded = build_tile(tx, tz, cfg, dtm, terrain50, water=carve)
        _write_heights(out_dir / rel, encoded)
        coarse.append(encoded[::COARSE_STRIDE, ::COARSE_STRIDE].astype("<u2").tobytes())
        entry = {"file": rel, "tx": tx, "tz": tz}
        if snapshot is not None:
            cover_rel = f"tiles/{tx}_{tz}/cover.bin"
            cover = build_landcover(tx, tz, cfg, decode_heights(encoded), snapshot["ways"])
            (out_dir / cover_rel).write_bytes(cover.tobytes())
            entry["cover"] = cover_rel
        tiles.append(entry)

    (out_dir / COARSE_FILE).write_bytes(b"".join(coarse))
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
    if snapshot is not None:
        roads = {
            "licence": OSM_LICENCE,
            "source": OSM_SOURCE,
            "roads": build_roads(snapshot, cfg),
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
            "buildings": build_buildings(snapshot, cfg, dsm, dtm, recover=True),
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
