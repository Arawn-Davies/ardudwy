"""What covers the ground: a class per 2 m of each tile, for colouring the terrain.

Classes come from OpenStreetMap areas, with the height model overriding them
where the ground itself decides: bare rock on steep faces, wet sand just
above the sea. Where areas overlap the more specific one wins (a wood inside a
residential area is woodland), whatever order they appear in the snapshot.
"""

import numpy as np

from .config import WorldConfig
from .geometry import inside, inside_area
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
    "tarmac",  # a car park, surfaced
    "gravel",  # a car park, not
    "paved",  # a town's hard ground: shops, offices, works, squares (appended: the classes before keep their numbers)
)
STEP = 2  # metres between cover samples; matches the finest terrain mesh
ROCK_SLOPE = 0.78  # rise per metre (38 degrees): steeper than this is bare rock
SHORE_HEIGHT = 1.5  # metres: ground lower than this by the sea is wet sand

# (tag, values, class), weakest first: later rules paint over earlier ones.
RULES = (
    ("landuse", {"residential"}, "gardens"),
    # a town's hard ground: weak (a park or a wood in a retail park is still one)
    ("landuse", {"retail", "commercial", "industrial", "railway"}, "paved"),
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
    # squares, marketplaces and pedestrian areas: paved over whatever they're in (Leicester's Haymarket)
    ("place", {"square"}, "paved"),
    ("amenity", {"marketplace"}, "paved"),
    ("highway", {"pedestrian"}, "paved"),  # (an area only: _rank)
    ("amenity", {"parking"}, "tarmac"),  # (last: a car park is laid over whatever it's in)
)
# a car park's surface: these aren't tarmac
UNPAVED = {"gravel", "fine_gravel", "compacted", "dirt", "earth", "ground", "grass", "grass_paver", "unpaved", "pebblestone"}
CLASS = {name: i for i, name in enumerate(CLASSES)}


def _rank(tags: dict) -> tuple[int, int] | None:
    """(priority, class) for an area, or None if it does not colour the ground."""
    best = None
    for priority, (key, values, name) in enumerate(RULES):
        if key == "highway" and tags.get("area") != "yes":
            continue  # (a pedestrian street is a line; only one mapped as an area is ground)
        if tags.get(key) in values:
            best = (priority, CLASS[name])
    if best is not None and best[1] == CLASS["tarmac"] and tags.get("surface") in UNPAVED:
        best = (best[0], CLASS["gravel"])
    return best


def prepare_areas(ways: list) -> list:
    """The ways that colour the ground, ranked and boxed once (a tile then only compares boxes):
    (priority, id, class, ring, (e_min, e_max, n_min, n_max))."""
    out = []
    for way in ways:
        ranked = _rank(way["tags"])
        pts = way["points"]
        if ranked is None or len(pts) < 4 or pts[0] != pts[-1]:
            continue
        es = [p[0] for p in pts]
        ns = [p[1] for p in pts]
        holes = [[tuple(p) for p in h] for h in way.get("holes", [])]
        out.append((ranked[0], way["id"], ranked[1], [tuple(p) for p in pts], (min(es), max(es), min(ns), max(ns)), holes))
    return out


def area_index(areas: list, cfg: WorldConfig) -> dict:
    """The prepared areas by the tiles they reach (grid.tile_index), for areas_on_tile."""
    from .grid import tile_index

    return tile_index([(e0 - cfg.origin_e, cfg.origin_n - n1, e1 - cfg.origin_e, cfg.origin_n - n0) for e0, e1, n0, n1 in (a[4] for a in areas)], cfg.tile_size)


def areas_on_tile(areas: list, tx: int, tz: int, cfg: WorldConfig, index: dict | None = None) -> list:
    """The prepared areas touching tile (tx, tz), in the order they're painted. With `index` (area_index), only
    the areas listed on the tile are looked at."""
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    span = cfg.tile_size
    pool = areas if index is None else [areas[k] for k in index.get((tx, tz), ())]
    hits = [a for a in pool if not (a[4][1] < e0 or a[4][0] > e0 + span or a[4][3] < n0 - span or a[4][2] > n0)]
    return sorted((a[0], a[1], a[2], a[3], a[5] if len(a) > 5 else []) for a in hits)


def build_landcover(tx: int, tz: int, cfg: WorldConfig, heights: np.ndarray, ways: list | None = None, areas: list | None = None, index: dict | None = None) -> np.ndarray:
    """uint8 (129, 129): sample (j, i) is at tile sample (2 j, 2 i).

    `heights` is the tile's 257 x 257 grid in metres; `ways` the snapshot's ways, or `areas` the same
    already prepared (prepare_areas), which is much faster over many tiles.
    """
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    n = (cfg.tile_size // STEP) + 1
    ee, nn = np.meshgrid(e0 + STEP * np.arange(n, dtype=np.float64), n0 - STEP * np.arange(n, dtype=np.float64))
    cover = np.zeros((n, n), dtype=np.uint8)

    if areas is None:
        areas = prepare_areas(ways or [])
    for _, _, cls, ring, holes in areas_on_tile(areas, tx, tz, cfg, index):
        cover[inside_area(ring, holes, ee, nn)] = cls  # (a clearing keeps what's under it)

    h = np.asarray(heights, dtype=np.float64)
    gz, gx = np.gradient(h)
    slope = np.hypot(gx, gz)[::STEP, ::STEP]
    low = h[::STEP, ::STEP]
    cover[slope > ROCK_SLOPE] = CLASS["rock"]
    cover[low < SHORE_HEIGHT] = CLASS["shore"]
    return cover
