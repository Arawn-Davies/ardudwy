"""Low-resolution backdrop grid from OS Terrain 50, centred on the origin."""

from pathlib import Path

import numpy as np

from .config import WorldConfig
from .grid import slice_tiles
from .terrain import encode_heights, fill_voids, sample_grid

SINK_METRES = 10.0


def build_backdrop(cfg: WorldConfig, terrain50: Path) -> np.ndarray:
    n, s = cfg.backdrop_samples, cfg.backdrop_spacing
    half = (n - 1) // 2 * s
    e0, n0 = cfg.origin_e - half, cfg.origin_n + half
    heights = fill_voids(sample_grid(terrain50, e0, n0, s, n, n), np.full((n, n), np.nan))
    # Sink everything under the detailed tiles so the backdrop never pokes through them.
    tiles = slice_tiles(cfg)
    size = cfg.tile_size
    x_min, x_max = min(t[0] for t in tiles) * size, (max(t[0] for t in tiles) + 1) * size
    z_min, z_max = min(t[1] for t in tiles) * size, (max(t[1] for t in tiles) + 1) * size
    x = (np.arange(n) - (n - 1) // 2) * s
    z = (np.arange(n) - (n - 1) // 2) * s
    inside_e = (x > x_min) & (x < x_max)
    inside_n = (z > z_min) & (z < z_max)
    heights = heights - SINK_METRES * np.outer(inside_n, inside_e)
    return encode_heights(heights)
