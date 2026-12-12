"""What covers the ground: a class per 2 m of each tile, for colouring the terrain.

Classes come from OpenStreetMap areas, with the height model overriding them
where the ground itself decides: bare rock on steep faces, wet sand just
above the sea. Where areas overlap the more specific one wins (a wood inside a
residential area is woodland), whatever order they appear in the snapshot.
"""

import numpy as np

from .config import WorldConfig
from .geometry import inside
from .grid import tile_origin_bng

CLASSES = (
    "grass",
    "field",
    "gardens",
    "fairway",
    "heath",
    "woodland",
    "marsh",
    "sand",
    "rock",
    "shore",
)
STEP = 2  # metres between cover samples; matches the finest terrain mesh
ROCK_SLOPE = 0.78  # rise per metre (38 degrees): steeper than this is bare rock
SHORE_HEIGHT = 1.5  # metres: ground lower than this by the sea is wet sand

# (tag, values, class), weakest first: later rules paint over earlier ones.
RULES = (
    ("landuse", {"residential"}, "gardens"),
    ("landuse", {"grass", "village_green"}, "grass"),
    ("natural", {"grassland"}, "grass"),
    ("landuse", {"farmland", "meadow", "farmyard"}, "field"),
    ("leisure", {"park", "recreation_ground", "pitch"}, "field"),
    ("leisure", {"golf_course"}, "fairway"),
    ("golf", {"fairway", "green", "tee", "rough"}, "fairway"),
    ("natural", {"heath", "scrub"}, "heath"),
    ("natural", {"wood"}, "woodland"),
    ("landuse", {"forest"}, "woodland"),
    ("natural", {"wetland"}, "marsh"),
    ("natural", {"sand", "beach", "dune"}, "sand"),
    ("golf", {"bunker"}, "sand"),
    ("natural", {"bare_rock", "scree"}, "rock"),
)
CLASS = {name: i for i, name in enumerate(CLASSES)}


def _rank(tags: dict) -> tuple[int, int] | None:
    """(priority, class) for an area, or None if it does not colour the ground."""
    best = None
    for priority, (key, values, name) in enumerate(RULES):
        if tags.get(key) in values:
            best = (priority, CLASS[name])
    return best


def build_landcover(tx: int, tz: int, cfg: WorldConfig, heights: np.ndarray, ways: list) -> np.ndarray:
    """uint8 (129, 129): sample (j, i) is at tile sample (2 j, 2 i).

    `heights` is the tile's 257 x 257 grid in metres; `ways` the snapshot's ways.
    """
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    n = (cfg.tile_size // STEP) + 1
    span = cfg.tile_size
    ee, nn = np.meshgrid(e0 + STEP * np.arange(n, dtype=np.float64), n0 - STEP * np.arange(n, dtype=np.float64))
    cover = np.zeros((n, n), dtype=np.uint8)

    areas = []
    for way in ways:
        ranked = _rank(way["tags"])
        pts = way["points"]
        if ranked is None or len(pts) < 4 or pts[0] != pts[-1]:
            continue
        es = [p[0] for p in pts]
        ns = [p[1] for p in pts]
        if max(es) < e0 or min(es) > e0 + span or max(ns) < n0 - span or min(ns) > n0:
            continue
        areas.append((ranked[0], way["id"], ranked[1], [tuple(p) for p in pts]))
    for _, _, cls, ring in sorted(areas):
        cover[inside(ring, ee, nn)] = cls

    h = np.asarray(heights, dtype=np.float64)
    gz, gx = np.gradient(h)
    slope = np.hypot(gx, gz)[::STEP, ::STEP]
    low = h[::STEP, ::STEP]
    cover[slope > ROCK_SLOPE] = CLASS["rock"]
    cover[low < SHORE_HEIGHT] = CLASS["shore"]
    return cover
