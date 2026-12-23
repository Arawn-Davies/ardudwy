"""Low-resolution backdrop grid from OS Terrain 50, centred on the origin."""

from pathlib import Path

import numpy as np

from .config import WorldConfig
from .grid import slice_tiles
from .terrain import SEA_BED, SEA_LEVEL, TIDAL_MAX, encode_heights, sample_grid

CLEARANCE = 5.0  # metres the backdrop stays below the detailed terrain
FLOOR_CELL = 4.0  # metres; resolution of the lowest-ground search
# backdrop rows whose ground is read at once: the six counties' whole box at FLOOR_CELL is 869 million cells, 3.2 GB
# each time it's held (the build ran out of memory); 32 rows of it are about 25 million
STRIP_ROWS = 32


def drown_tidal_flats(heights: np.ndarray) -> np.ndarray:
    """Put flat, low water (see terrain.TIDAL_MAX) on the sea bed.

    A sample is water if it is low and level with all four neighbours, or low
    and level with a neighbour that is. Low land that slopes is left alone.
    """
    low = heights < TIDAL_MAX
    p = np.pad(heights, 1, mode="edge")
    up, down, left, right = p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]
    core = low & (heights == up) & (heights == down) & (heights == left) & (heights == right)
    c = np.pad(core, 1, mode="constant")
    beside = (
        (c[:-2, 1:-1] & (heights == up))
        | (c[2:, 1:-1] & (heights == down))
        | (c[1:-1, :-2] & (heights == left))
        | (c[1:-1, 2:] & (heights == right))
    )
    return np.where(core | (low & beside), SEA_BED, heights).astype(np.float32)


MAX_FORESHORE_STEPS = 10  # backdrop cells (1 km): Morfa Dyffryn's sands are 3 out, Traeth Mawr's middle 31


def drown_foreshore(heights: np.ndarray) -> np.ndarray:
    """Low ground (under TIDAL_MAX) joined to the sea through other low ground goes under it too: Terrain 50
    has the sands a little above sea level, and the backdrop stood up out of the sea in pale sheets with a
    strip of water between them and the tiles' beach. Low land behind a dune or an embankment, not joined to
    the sea, stays land."""
    sea = heights <= SEA_BED
    low = heights < TIDAL_MAX
    # no further than MAX_FORESHORE_STEPS from the sea: Terrain 50 blurs the Cob down to nothing, and the flood
    # ran through it and drowned Traeth Mawr up past Pont Croesor (6.8 km of 1811's estuary, in plain view)
    for _ in range(MAX_FORESHORE_STEPS):
        p = np.pad(sea, 1)
        grow = low & ~sea & (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:])
        if not grow.any():
            break
        sea = sea | grow
    return np.where(sea, SEA_BED, heights).astype(np.float32)


def build_backdrop(cfg: WorldConfig, terrain50: Path, dtm: Path) -> np.ndarray:
    """Backdrop heights, kept below the detailed tiles wherever they overlap.

    Every backdrop vertex whose cells reach under the tiles is lowered to
    CLEARANCE below the lowest detailed ground within one cell of it, so the
    backdrop surface cannot rise through the tiles drawn on top of it.
    """
    n, s = cfg.backdrop_samples, cfg.backdrop_spacing
    centre = (n - 1) // 2
    half = centre * s
    raw = sample_grid(terrain50, cfg.origin_e - half, cfg.origin_n + half, s, n, n)
    heights = drown_tidal_flats(np.where(np.isnan(raw), SEA_LEVEL, raw).astype(np.float32))
    heights = drown_foreshore(heights)

    tiles = slice_tiles(cfg)
    size = cfg.tile_size
    x_min, x_max = min(t[0] for t in tiles) * size, (max(t[0] for t in tiles) + 1) * size
    z_min, z_max = min(t[1] for t in tiles) * size, (max(t[1] for t in tiles) + 1) * size

    # Lowest detailed ground in FLOOR_CELL blocks across the tile extent, a strip of the backdrop's rows at a time.
    cols = int((x_max - x_min) / FLOOR_CELL)
    rows = int((z_max - z_min) / FLOOR_CELL)
    # only ground that has a tile drawn on it matters: the gaps between the areas (the bounding box takes them
    # in) have none, and clamping to them sank the backdrop there below the sea
    tx0, tz0 = int(x_min // size), int(z_min // size)
    has_tile = np.zeros((int(z_max // size) - tz0, int(x_max // size) - tx0), dtype=bool)
    for tx, tz in tiles:
        has_tile[tz - tz0, tx - tx0] = True
    tile_col = np.floor((x_min + (np.arange(cols) + 0.5) * FLOOR_CELL) / size).astype(int) - tx0
    tile_row = np.floor((z_min + (np.arange(rows) + 0.5) * FLOOR_CELL) / size).astype(int) - tz0

    def lowest_ground(first: int, last: int) -> np.ndarray:
        """The ground's rows first to last (not counting it), infinite where there's no tile."""
        e0, n0 = cfg.origin_e + x_min + FLOOR_CELL / 2, cfg.origin_n - z_min - FLOOR_CELL / 2 - first * FLOOR_CELL
        ground = sample_grid(dtm, e0, n0, FLOOR_CELL, cols, last - first, resample="min")
        # where there's no 1 m LiDAR (the gaps between the areas, and areas built from OS Terrain 50 alone), the
        # ground is Terrain 50's: taken as the sea bed, the backdrop sank below the sea there and the sea showed
        # through in great rectangles (the hills east of Llanbedr, Morfa Dyffryn, Morfa Harlech)
        coarse = sample_grid(terrain50, e0, n0, FLOOR_CELL, cols, last - first, resample="min")
        coarse = np.where(coarse < TIDAL_MAX, SEA_BED, coarse)  # (low and flat there: the tiles drown it, so must this)
        ground = np.where(np.isnan(ground), coarse, ground)
        ground = np.where(np.isnan(ground), SEA_BED, ground)
        return np.where(has_tile[tile_row[first:last]][:, tile_col], ground, np.inf)

    def block(lo: float, hi: float, origin: float, count: int) -> slice:
        a = max(0, int(np.floor((lo - origin) / FLOOR_CELL)))
        b = min(count, int(np.ceil((hi - origin) / FLOOR_CELL)))
        return slice(a, b)

    # the backdrop's rows and columns that reach the tiles, each with the ground's within one cell of it
    down = [(j, block(z - s, z + s, z_min, rows)) for j in range(n) if z_min - s <= (z := (j - centre) * s) <= z_max + s]
    across = [(i, block(x - s, x + s, x_min, cols)) for i in range(n) if x_min - s <= (x := (i - centre) * s) <= x_max + s]
    down = [(j, r) for j, r in down if r.stop > r.start]
    for k in range(0, len(down), STRIP_ROWS):
        strip = down[k : k + STRIP_ROWS]
        first = strip[0][1].start
        ground = lowest_ground(first, strip[-1][1].stop)
        for j, r in strip:
            for i, c in across:
                near = ground[r.start - first : r.stop - first, c]
                if near.size and np.isfinite(lowest := float(near.min())):
                    heights[j, i] = min(heights[j, i], lowest - CLEARANCE)
    return encode_heights(heights)
