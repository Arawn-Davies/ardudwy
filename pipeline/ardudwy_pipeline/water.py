"""Still water (reservoirs, ponds) from OpenStreetMap, levelled from the LiDAR."""

import math
from pathlib import Path

import numpy as np

from .parallel import parallel_map

from .geometry import area as _area
from .config import WorldConfig
from .grid import bng_to_world, on_tiles
from .roads import EDGE_MARGIN, tile_extent
from .geometry import inside as _inside, inside_area
from .terrain import sample_grid


MAX_FALL = 4.5  # metres of ground above the level inside an outline before it is not a pond
# cells of ground read for one body at most: a pond is read every metre; an estuary tens of km² across on a coarser
# grid (each cell is tested against every edge of the outline: at 1 m, half an hour and gigabytes for one body)
MAX_CELLS = 1_000_000


def _level(polygon, dtm: Path) -> float | None:
    """Water level: the lowest point of the outline, so the surface never overhangs a bank.

    None where there is no LiDAR, or where the outline lies across a slope.
    """
    es = [p[0] for p in polygon]
    ns = [p[1] for p in polygon]
    e_min, n_max = math.floor(min(es)), math.ceil(max(ns))
    width, height = max(1, math.ceil(max(es)) - e_min), max(1, n_max - math.floor(min(ns)))
    step = max(1, math.ceil(math.sqrt(width * height / MAX_CELLS)))
    cols, rows = max(1, math.ceil(width / step)), max(1, math.ceil(height / step))
    ground = sample_grid(dtm, e_min + step / 2, n_max - step / 2, float(step), cols, rows)

    rim = []
    for (e1, n1), (e2, n2) in zip(polygon, polygon[1:]):
        steps = max(1, math.ceil(math.hypot(e2 - e1, n2 - n1) / step))
        for k in range(steps + 1):
            e, n = e1 + (e2 - e1) * k / steps, n1 + (n2 - n1) * k / steps
            i = min(max(int((e - e_min) / step), 0), cols - 1)
            j = min(max(int((n_max - n) / step), 0), rows - 1)
            rim.append(ground[j, i])
    rim = np.array(rim)
    if np.isnan(rim).all():
        return None
    level = float(np.nanmin(rim))

    ee, nn = np.meshgrid(e_min + step / 2 + step * np.arange(cols), n_max - step / 2 - step * np.arange(rows))
    within = _inside(polygon, ee, nn) & ~np.isnan(ground)
    # (the 99th percentile, not the highest: an islet, or a bank the outline overlaps, is a few cells of a
    # reservoir; an outline across a slope has a good share of its ground high above its lowest point)
    if within.any() and float(np.percentile(ground[within], 99)) - level > MAX_FALL:
        return None
    return level


def _level_of(args) -> float | None:
    pts, dtm = args
    return _level(pts, dtm)


def build_water(snapshot: dict, cfg: WorldConfig, dtm: Path, workers: int | None = None) -> list[dict]:
    x_min, z_min, x_max, z_max = tile_extent(cfg)
    lo_x, lo_z = x_min + EDGE_MARGIN, z_min + EDGE_MARGIN
    hi_x, hi_z = x_max - EDGE_MARGIN, z_max - EDGE_MARGIN
    found = []
    for way in sorted(snapshot["ways"], key=lambda w: w["id"]):
        if way["tags"].get("natural") != "water":
            continue
        pts = [tuple(p) for p in way["points"]]
        if len(pts) < 4 or pts[0] != pts[-1] or abs(_area(pts)) < 1.0:
            continue
        world = [bng_to_world(e, n, cfg) for e, n in pts[:-1]]
        if not all(lo_x <= x <= hi_x and lo_z <= z <= hi_z and on_tiles(x, z, cfg) for x, z in world):
            continue
        # its islands (a multipolygon's inner rings): left dry, not drowned and drawn over
        holes = [[bng_to_world(e, n, cfg) for e, n in h[:-1]] for h in way.get("holes", []) if len(h) >= 4]
        found.append((way, pts, world, holes))
    # each body's level a read of the LiDAR round it: thousands in a county, read side by side (parallel.py)
    levels = parallel_map(_level_of, [(pts, dtm) for _, pts, _, _ in found], workers, chunksize=8)
    out = []
    for (way, pts, world, holes), level in zip(found, levels):
        if level is None:
            continue
        body = {
            "id": way["id"],
            "level": round(level, 2),
            "points": [round(v, 2) + 0.0 for xz in world for v in xz],
        }
        if holes:
            body["holes"] = [[round(v, 2) + 0.0 for xz in h for v in xz] for h in holes]
        out.append(body)
    return out
