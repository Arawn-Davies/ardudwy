"""British National Grid <-> world coordinates, and tile maths.

World: metres, X east, Z south, origin at (origin_e, origin_n).
"""

import math

from .config import WorldConfig


def bng_to_world(e: float, n: float, cfg: WorldConfig) -> tuple[float, float]:
    return (float(e - cfg.origin_e), float(cfg.origin_n - n))


def world_to_bng(x: float, z: float, cfg: WorldConfig) -> tuple[float, float]:
    return (float(cfg.origin_e + x), float(cfg.origin_n - z))


def tile_of(x: float, z: float, tile_size: int) -> tuple[int, int]:
    return (math.floor(x / tile_size), math.floor(z / tile_size))


def slice_tiles(cfg: WorldConfig) -> list[tuple[int, int]]:
    """Every tile touching the configured bounds, sorted by tz then tx."""
    x_min, z_min = bng_to_world(cfg.bounds_e[0], cfg.bounds_n[1], cfg)
    x_max, z_max = bng_to_world(cfg.bounds_e[1], cfg.bounds_n[0], cfg)
    s = cfg.tile_size
    tx0, tz0 = math.floor(x_min / s), math.floor(z_min / s)
    tx1, tz1 = math.ceil(x_max / s) - 1, math.ceil(z_max / s) - 1
    return [(tx, tz) for tz in range(tz0, tz1 + 1) for tx in range(tx0, tx1 + 1)]


def tile_origin_bng(tx: int, tz: int, cfg: WorldConfig) -> tuple[int, int]:
    """(E, N) of sample (0, 0): the tile's north-west corner."""
    return (cfg.origin_e + tx * cfg.tile_size, cfg.origin_n - tz * cfg.tile_size)


def grid_ref_10km(e: float, n: float) -> str:
    """Lower-case OS 10 km square name (e.g. "sh53") containing (e, n)."""
    e100, n100 = int(e // 100000), int(n // 100000)
    l1 = (19 - n100) - (19 - n100) % 5 + (e100 + 10) // 5
    l2 = (19 - n100) * 5 % 25 + e100 % 5
    letters = "".join(chr(ord("a") + (v + 1 if v > 7 else v)) for v in (l1, l2))
    return f"{letters}{int(e % 100000 // 10000)}{int(n % 100000 // 10000)}"
