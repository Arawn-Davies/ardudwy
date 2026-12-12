"""Still water (reservoirs, ponds) from OpenStreetMap, levelled from the LiDAR."""

import math
from pathlib import Path

import numpy as np

from .buildings import _area
from .config import WorldConfig
from .grid import bng_to_world
from .roads import EDGE_MARGIN, tile_extent
from .structures import _inside
from .terrain import sample_grid


def _level(polygon, dtm: Path) -> float | None:
    """Median terrain height inside the outline: the water surface the LiDAR saw."""
    es = [p[0] for p in polygon]
    ns = [p[1] for p in polygon]
    e_min, n_max = math.floor(min(es)), math.ceil(max(ns))
    cols = max(1, math.ceil(max(es)) - e_min)
    rows = max(1, n_max - math.floor(min(ns)))
    ground = sample_grid(dtm, e_min + 0.5, n_max - 0.5, 1.0, cols, rows)
    ee, nn = np.meshgrid(e_min + 0.5 + np.arange(cols), n_max - 0.5 - np.arange(rows))
    inside = _inside(polygon, ee, nn) & ~np.isnan(ground)
    return float(np.median(ground[inside])) if inside.any() else None


def build_water(snapshot: dict, cfg: WorldConfig, dtm: Path) -> list[dict]:
    x_min, z_min, x_max, z_max = tile_extent(cfg)
    lo_x, lo_z = x_min + EDGE_MARGIN, z_min + EDGE_MARGIN
    hi_x, hi_z = x_max - EDGE_MARGIN, z_max - EDGE_MARGIN
    out = []
    for way in sorted(snapshot["ways"], key=lambda w: w["id"]):
        if way["tags"].get("natural") != "water":
            continue
        pts = [tuple(p) for p in way["points"]]
        if len(pts) < 4 or pts[0] != pts[-1] or abs(_area(pts)) < 1.0:
            continue
        world = [bng_to_world(e, n, cfg) for e, n in pts[:-1]]
        if not all(lo_x <= x <= hi_x and lo_z <= z <= hi_z for x, z in world):
            continue
        level = _level(pts, dtm)
        if level is None:
            continue
        out.append(
            {
                "id": way["id"],
                "level": round(level, 2),
                "points": [round(v, 2) + 0.0 for xz in world for v in xz],
            }
        )
    return out
