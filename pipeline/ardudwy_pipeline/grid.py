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


def _areas(cfg: WorldConfig) -> tuple[tuple[int, int, int, int], ...]:
    return cfg.areas or ((cfg.bounds_e[0], cfg.bounds_n[0], cfg.bounds_e[1], cfg.bounds_n[1]),)


def slice_tiles(cfg: WorldConfig) -> list[tuple[int, int]]:
    """Every tile touching any of the configured areas (or the bounds), sorted by tz then tx."""
    s = cfg.tile_size
    tiles: set[tuple[int, int]] = set()
    for e0, n0, e1, n1 in _areas(cfg):
        x_min, z_min = bng_to_world(e0, n1, cfg)
        x_max, z_max = bng_to_world(e1, n0, cfg)
        tx0, tz0 = math.floor(x_min / s), math.floor(z_min / s)
        tx1, tz1 = math.ceil(x_max / s) - 1, math.ceil(z_max / s) - 1
        tiles.update((tx, tz) for tz in range(tz0, tz1 + 1) for tx in range(tx0, tx1 + 1))
    for other in cfg.beside:
        if (other.origin_e, other.origin_n, other.tile_size) != (cfg.origin_e, cfg.origin_n, s):
            raise ValueError("a world beside another must have the same origin and tiles as it")
        tiles.difference_update(slice_tiles(other))
    return sorted(tiles, key=lambda t: (t[1], t[0]))


# (by the config's id, the config kept with it: a freed one's id is given to the next)
_tile_sets: dict[int, tuple[WorldConfig, frozenset]] = {}


def on_tiles(x: float, z: float, cfg: WorldConfig, margin: float = 4.0) -> bool:
    """Whether (x, z) lies on the detailed tiles, at least `margin` metres from their outer edge."""
    held = _tile_sets.get(id(cfg))
    if held is None:
        held = _tile_sets[id(cfg)] = (cfg, frozenset(slice_tiles(cfg)))
    tiles = held[1]
    s = cfg.tile_size
    m = max(0.0, margin - 1e-6)  # exactly `margin` from the edge still counts
    return all(
        tile_of(x + dx * m, z + dz * m, s) in tiles
        for dx, dz in ((0, 0), (-1, 0), (1, 0), (0, -1), (0, 1))
    )


def split_on_tiles(points: list[tuple[float, float]], cfg: WorldConfig, step: float = 4.0, margin: float = 4.0) -> list[list[tuple[float, float]]]:
    """The parts of a line lying on the detailed tiles, as runs of two or more points."""
    runs: list[list[tuple[float, float]]] = []
    current: list[tuple[float, float]] = []
    dense: list[tuple[tuple[float, float], bool]] = []  # (point, original corner?)
    for i, (p, q) in enumerate(zip(points, points[1:])):
        n = max(1, math.ceil(math.hypot(q[0] - p[0], q[1] - p[1]) / step))
        if i == 0:
            dense.append((p, True))
        for k in range(1, n + 1):
            t = k / n
            dense.append(((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t), k == n))
    prev: tuple[float, float] | None = None
    for pt, corner in dense:
        if on_tiles(pt[0], pt[1], cfg, margin):
            # a run starts at the first point back on the tiles, and keeps the line's own corners
            if not current or corner:
                current.append(pt)
        elif current:
            # it ends at the last point that was on the tiles
            if prev is not None and prev != current[-1]:
                current.append(prev)
            if len(current) > 1:
                runs.append(current)
            current = []
        prev = pt
    if current:
        if prev is not None and prev != current[-1]:
            current.append(prev)
        if len(current) > 1:
            runs.append(current)
    return runs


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


def tile_index(boxes, tile_size: int, pad: int = 1) -> dict[tuple[int, int], list[int]]:
    """Which items reach which tiles: for each item's box in world metres (x0, z0, x1, z1), its number listed on
    every tile the box touches, and `pad` tiles round (an exact test after it never misses one at an edge). The
    lists in the items' order. Looking up a tile's own instead of searching every item for every tile: a county
    has fifty thousand tiles."""
    out: dict[tuple[int, int], list[int]] = {}
    for k, (x0, z0, x1, z1) in enumerate(boxes):
        for tx in range(math.floor(x0 / tile_size) - pad, math.floor(x1 / tile_size) + pad + 1):
            for tz in range(math.floor(z0 / tile_size) - pad, math.floor(z1 / tile_size) + pad + 1):
                out.setdefault((tx, tz), []).append(k)
    return out
