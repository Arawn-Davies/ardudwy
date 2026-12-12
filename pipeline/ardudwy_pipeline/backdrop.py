"""Low-resolution backdrop grid from OS Terrain 50, centred on the origin."""

from pathlib import Path

import numpy as np

from .config import WorldConfig
from .terrain import encode_heights, fill_voids, sample_grid

SINK_METRES = 10.0


def build_backdrop(cfg: WorldConfig, terrain50: Path) -> np.ndarray:
    n, s = cfg.backdrop_samples, cfg.backdrop_spacing
    half = (n - 1) // 2 * s
    e0, n0 = cfg.origin_e - half, cfg.origin_n + half
    heights = fill_voids(sample_grid(terrain50, e0, n0, s, n, n), np.full((n, n), np.nan))
    e = e0 + np.arange(n) * s
    north = n0 - np.arange(n) * s
    inside_e = (e > cfg.bounds_e[0]) & (e < cfg.bounds_e[1])
    inside_n = (north > cfg.bounds_n[0]) & (north < cfg.bounds_n[1])
    heights = heights - SINK_METRES * np.outer(inside_n, inside_e)
    return encode_heights(heights)
