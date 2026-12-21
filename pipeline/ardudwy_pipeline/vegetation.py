"""Trees and bushes scattered inside OpenStreetMap woods and scrub.

Positions are generated, not surveyed: one plant per grid cell of the area,
jittered by a hash of the way id and the cell, so every build plants the same
wood. Heights come from the LiDAR canopy (surface minus ground) at each plant.
"""

import math
import struct
from pathlib import Path

import numpy as np

from .parallel import parallel_map

from .config import WorldConfig
from .grid import bng_to_world, on_tiles
from .roads import EDGE_MARGIN, road_kind, tile_extent
from .geometry import inside_area
from .terrain import sample_grid

# spacing (m), minimum, default and maximum height (m)
# spacing (m), minimum, default and maximum height (m), and clearance (m) kept
# from the edge of any road or path so crowns do not hang over it
TREE = {"spacing": 5.0, "min": 3.0, "default": 7.0, "max": 15.0, "clear": 2.5}
BUSH = {"spacing": 4.0, "min": 0.8, "default": 1.5, "max": 3.0, "clear": 1.0}
CANOPY = 1.0  # LiDAR must show at least this much standing to be trusted


def _kind(tags: dict) -> str | None:
    if tags.get("natural") == "wood" or tags.get("landuse") == "forest":
        return "trees"
    if tags.get("natural") == "scrub":
        return "bushes"
    return None


def _jitter(way_id: int, i: int, j: int) -> tuple[float, float]:
    h = (way_id * 73856093) ^ (i * 19349663) ^ (j * 83492791)
    h = (h ^ (h >> 13)) * 0x5BD1E995 & 0xFFFFFFFF
    h ^= h >> 15
    return ((h & 0xFFFF) / 65536.0, ((h >> 16) & 0xFFFF) / 65536.0)


def _plant(way_id: int, polygon, rule: dict, dsm: Path, dtm: Path, roads: np.ndarray, holes=None):
    """(e, n, height) for every plant of one area, in BNG."""
    s = rule["spacing"]
    es = [p[0] for p in polygon]
    ns = [p[1] for p in polygon]
    i0, i1 = math.floor(min(es) / s), math.floor(max(es) / s)
    j0, j1 = math.floor(min(ns) / s), math.floor(max(ns) / s)
    pts = []
    for j in range(j0, j1 + 1):
        for i in range(i0, i1 + 1):
            u, v = _jitter(way_id, i, j)
            pts.append(((i + u) * s, (j + v) * s))
    e = np.array([p[0] for p in pts])
    n = np.array([p[1] for p in pts])
    keep = inside_area(polygon, holes, e, n)  # (none in a clearing, or round the houses in a hole)
    e, n = e[keep], n[keep]
    keep = _clear_of_roads(e, n, roads, rule["clear"])
    e, n = e[keep], n[keep]
    if e.size == 0:
        return []
    e_min, n_max = math.floor(min(es)), math.ceil(max(ns))
    cols = max(1, math.ceil(max(es)) - e_min)
    rows = max(1, n_max - math.floor(min(ns)))
    args = (e_min + 0.5, n_max - 0.5, 1.0, cols, rows)
    canopy = sample_grid(dsm, *args) - sample_grid(dtm, *args)
    ci = np.clip((e - e_min).astype(int), 0, cols - 1)
    cj = np.clip((n_max - n).astype(int), 0, rows - 1)
    h = canopy[cj, ci]
    h = np.where(np.isnan(h) | (h < CANOPY), rule["default"], h)
    h = np.clip(h, rule["min"], rule["max"])
    return list(zip(e.tolist(), n.tolist(), h.tolist()))


def _road_segments(snapshot: dict) -> np.ndarray:
    """(n, 5) array of e0, n0, e1, n1, half width for every road and path segment."""
    rows = []
    for way in snapshot["ways"]:
        drawn = road_kind(way["tags"].get("highway"))
        width = drawn[1] if drawn else None
        if width is None:
            continue
        pts = way["points"]
        for (e0, n0), (e1, n1) in zip(pts, pts[1:]):
            rows.append((e0, n0, e1, n1, width / 2))
    return np.array(rows, dtype=np.float64).reshape(-1, 5)


def _clear_of_roads(e: np.ndarray, n: np.ndarray, segs: np.ndarray, clearance: float) -> np.ndarray:
    """True where a plant at (e, n) is at least `clearance` beyond every road's edge."""
    keep = np.ones(e.shape, dtype=bool)
    if segs.size == 0 or e.size == 0:
        return keep
    reach = segs[:, 4].max() + clearance
    near = (
        (np.minimum(segs[:, 0], segs[:, 2]) <= e.max() + reach)
        & (np.maximum(segs[:, 0], segs[:, 2]) >= e.min() - reach)
        & (np.minimum(segs[:, 1], segs[:, 3]) <= n.max() + reach)
        & (np.maximum(segs[:, 1], segs[:, 3]) >= n.min() - reach)
    )
    for e0, n0, e1, n1, half in segs[near]:
        de, dn = e1 - e0, n1 - n0
        len2 = de * de + dn * dn
        t = np.zeros(e.shape) if len2 == 0 else np.clip(((e - e0) * de + (n - n0) * dn) / len2, 0, 1)
        keep &= np.hypot(e - e0 - de * t, n - n0 - dn * t) >= half + clearance
    return keep


# bytes one wood's reading holds at its biggest (a forest's box at 1 m: two rasters and the canopy, about 2 GB for the
# largest, 72 km²): as many read at once as the memory free holds
WOOD_PEAK = 2 * 2**30
_PLANT: dict = {}


def _plant_job(way):
    c = _PLANT
    cfg, (lo_x, lo_z, hi_x, hi_z), (lo_e, lo_n, hi_e, hi_n) = c["cfg"], c["box"], c["bng"]
    kind = _kind(way["tags"])
    pts = [tuple(p) for p in way["points"]]
    if kind is None or len(pts) < 4 or pts[0] != pts[-1]:
        return None
    es, ns = [p[0] for p in pts], [p[1] for p in pts]
    if max(es) < lo_e or min(es) > hi_e or max(ns) < lo_n or min(ns) > hi_n:
        return None  # (wholly outside the tiles: every plant would be dropped, so the LiDAR round it isn't read)
    rule = TREE if kind == "trees" else BUSH
    out = []
    for e, n, h in _plant(way["id"], pts, rule, c["dsm"], c["dtm"], c["roads"], [[tuple(p) for p in h] for h in way.get("holes", [])]):
        x, z = bng_to_world(e, n, cfg)
        if lo_x <= x <= hi_x and lo_z <= z <= hi_z and on_tiles(x, z, cfg):
            out.append((round(x, 2), round(z, 2), round(h, 2)))
    return kind, out


def _packed_job(way):
    got = _plant_job(way)
    return got and (got[0], pack(got[1]))


def _planted(job, snapshot: dict, cfg: WorldConfig, dsm: Path, dtm: Path) -> list:
    """`job` (_plant_job, or _packed_job) done for each wood and scrub, in the order of their ids."""
    from .parallel import workers_wanted
    from .roofs import _memory_free

    x_min, z_min, x_max, z_max = tile_extent(cfg)
    lo_x, lo_z = x_min + EDGE_MARGIN, z_min + EDGE_MARGIN
    hi_x, hi_z = x_max - EDGE_MARGIN, z_max - EDGE_MARGIN
    # (the tiles' box in BNG: x east is E, z south is N falling)
    bng = (cfg.origin_e + lo_x, cfg.origin_n - hi_z, cfg.origin_e + hi_x, cfg.origin_n - lo_z)
    _PLANT.clear()
    _PLANT.update(cfg=cfg, box=(lo_x, lo_z, hi_x, hi_z), bng=bng, dsm=dsm, dtm=dtm, roads=_road_segments(snapshot))
    ways = [w for w in sorted(snapshot["ways"], key=lambda w: w["id"]) if _kind(w["tags"]) is not None]
    # each wood a read of the LiDAR round it: a region's 45,000 on all the cores memory allows, in order (parallel.py)
    free = _memory_free()
    workers = workers_wanted() if free is None else max(1, min(workers_wanted(), free // WOOD_PEAK))
    return [got for got in parallel_map(job, ways, workers, chunksize=16, fork=True) if got is not None]


def build_vegetation(snapshot: dict, cfg: WorldConfig, dsm: Path, dtm: Path) -> dict:
    """{"trees": [(x, z, height)], "bushes": [...]} in world metres, inside the tiles."""
    out: dict[str, list] = {"trees": [], "bushes": []}
    for kind, plants in _planted(_plant_job, snapshot, cfg, dsm, dtm):
        out[kind].extend(plants)
    return out


def packed_vegetation(snapshot: dict, cfg: WorldConfig, dsm: Path, dtm: Path) -> dict[str, bytes]:
    """build_vegetation's plants as the world's files hold them (`pack`), each wood's packed where it's planted: the
    six counties' 40 million are 0.5 GB so, and over 5 GB as Python's numbers."""
    got = _planted(_packed_job, snapshot, cfg, dsm, dtm)
    return {kind: b"".join(p for k, p in got if k == kind) for kind in ("trees", "bushes")}


PLANT_BYTES = 12


def pack(plants: list) -> bytes:
    """Little-endian float32 x, z, height per plant."""
    return b"".join(struct.pack("<3f", *p) for p in plants)
