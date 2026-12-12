"""Standing structures (first: Castell Harlech) from the LiDAR surface model.

A structure is a grid of 1 m cells. A cell holds the surface height where
masonry stands at least MIN_HEIGHT above the ground inside the structure's
OpenStreetMap outline, and 0 (empty) elsewhere.
"""

import math
from pathlib import Path

import numpy as np

from .terrain import encode_heights, sample_grid

MIN_HEIGHT = 1.5
CELL = 1


def castle_polygon(snapshot: dict) -> list[tuple[float, float]] | None:
    for way in sorted(snapshot["ways"], key=lambda w: w["id"]):
        if way["tags"].get("historic") == "castle" and len(way["points"]) >= 4:
            return [tuple(p) for p in way["points"]]
    return None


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


def _inside(polygon, e: np.ndarray, n: np.ndarray) -> np.ndarray:
    """Even-odd point-in-polygon for arrays of points."""
    inside = np.zeros(e.shape, dtype=bool)
    for (e1, n1), (e2, n2) in zip(polygon, polygon[1:]):
        if n1 == n2:
            continue
        crosses = (n1 > n) != (n2 > n)
        at = e1 + (n - n1) * (e2 - e1) / (n2 - n1)
        inside ^= crosses & (e < at)
    return inside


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
