"""Standing structures (first: Castell Harlech) from the LiDAR surface model.

A structure is a grid of 1 m cells. A cell holds the surface height where
masonry stands at least MIN_HEIGHT above the ground inside the structure's
OpenStreetMap outline, and 0 (empty) elsewhere.
"""

import math
from pathlib import Path

import numpy as np

from .geometry import inside as _inside
from .terrain import encode_heights, sample_grid

MIN_HEIGHT = 1.5
CELL = 1


def castle_polygon(snapshot: dict, near: tuple[float, float] | None = None) -> list[tuple[float, float]] | None:
    """The castle the structure is built for: with `near` (the region's origin, its own castle there: Harlech's),
    the one nearest it; else the first on the map. (The north coast brought Conwy's and Caernarfon's, mapped first.)"""
    castles = [w for w in sorted(snapshot["ways"], key=lambda w: w["id"]) if w["tags"].get("historic") == "castle" and len(w["points"]) >= 4]
    if not castles:
        return None
    if near is not None:
        def dist(w):
            es, ns = [p[0] for p in w["points"]], [p[1] for p in w["points"]]
            return math.hypot(sum(es) / len(es) - near[0], sum(ns) / len(ns) - near[1])

        castles.sort(key=dist)
    return [tuple(p) for p in castles[0]["points"]]


def structure_window(polygon, pad: float = 6) -> tuple[int, int, int, int]:
    """(e_min, n_min, e_max, n_max) around the polygon, padded, on whole metres."""
    es = [p[0] for p in polygon]
    ns = [p[1] for p in polygon]
    return (
        math.floor(min(es) - pad),
        math.floor(min(ns) - pad),
        math.ceil(max(es) + pad),
        math.ceil(max(ns) + pad),
    )


def build_structure(polygon, dsm: Path, dtm: Path, window, min_height: float = MIN_HEIGHT):
    """uint16 (rows, cols); cell (j, i) covers E e_min+i..+1, N n_max-j-1..n_max-j."""
    e_min, n_min, e_max, n_max = window
    cols, rows = int(e_max - e_min), int(n_max - n_min)
    args = (e_min + 0.5, n_max - 0.5, float(CELL), cols, rows)
    surface = sample_grid(dsm, *args)
    ground = sample_grid(dtm, *args)
    e = e_min + 0.5 + np.arange(cols)
    n = n_max - 0.5 - np.arange(rows)
    ee, nn = np.meshgrid(e, n)
    tall = np.nan_to_num(surface - ground, nan=0.0) >= min_height
    mask = tall & _inside(polygon, ee, nn)
    return np.where(mask, encode_heights(np.nan_to_num(surface, nan=0.0)), 0).astype(np.uint16)
