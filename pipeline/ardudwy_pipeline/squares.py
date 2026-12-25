"""Slow work done a square of the map at a time, each square's result kept (stagecache.py) by only what it's made from:
the ways in it, the LiDAR under it, the tiles and roads near it. A road moved in Bala then measures Bala's houses again,
not six counties'."""

import math

import numpy as np

from .config import WorldConfig
from .grid import slice_tiles
from .terrain import ease_under, held_cells, sample_grid

SQUARE = 2048  # metres a side
MARGIN = 16  # metres round a box whose LiDAR it depends on (sampling reaches a little past its edge)

Box = tuple[float, float, float, float]  # e, n lowest, then highest


def box_of(points) -> Box:
    es, ns = [p[0] for p in points], [p[1] for p in points]
    return min(es), min(ns), max(es), max(ns)


def by_square(ways: list) -> list[list[int]]:
    """The ways' places in the list, by the square their middle's in (each way once), the squares west to east."""
    squares: dict[tuple[int, int], list[int]] = {}
    for k, way in enumerate(ways):
        e0, n0, e1, n1 = box_of(way["points"])
        squares.setdefault((math.floor((e0 + e1) / 2 / SQUARE), math.floor((n0 + n1) / 2 / SQUARE)), []).append(k)
    return [squares[at] for at in sorted(squares)]


def round_all(boxes: list[Box]) -> Box:
    return min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)


def rasters_under(box: Box, sources: list, kinds: tuple[str, ...], raster=None) -> list[str]:
    """The checksums of the height rasters over a box, in the order they're laid (a later one covers an earlier), those
    without a window (OS Terrain 50) always, and the ease that alters them there (`raster`: a mosaic of the region's)."""
    e0, n0, e1, n1 = box
    out = [
        f"{s.kind}:{s.sha256}" for s in sources if s.kind in kinds and (s.window is None or not (
            s.window[2] < e0 - MARGIN or s.window[0] > e1 + MARGIN or s.window[3] < n0 - MARGIN or s.window[1] > n1 + MARGIN))
    ]
    eased = ease_under(raster, e0 - MARGIN, n0 - MARGIN, e1 + MARGIN, n1 + MARGIN) if raster is not None else None
    return out + ([f"ease:{eased}"] if eased else [])


SPAN = 512  # metres: what's bigger is read for itself


class Held:
    """A raster over a box, read once, for the many buildings in it: asked a small window at a time it was opened, and
    the region's hundred LiDAR files looked through, again for each (22 ms a building, and a county has 600,000). Its
    1 m samples are the LiDAR's own, whichever window they're read through."""

    def __init__(self, raster, box):
        self.raster = raster
        self.e0, self.n1 = math.floor(box[0]), math.ceil(box[3])
        self.grid = sample_grid(raster, self.e0 + 0.5, self.n1 - 0.5, 1.0, max(1, math.ceil(box[2]) - self.e0), max(1, self.n1 - math.floor(box[1])))

    @classmethod
    def over(cls, raster, boxes: list[Box]):
        """The raster held over all these but the biggest, read for themselves (not the square's stretched to hold
        them); the raster as it is, where that's all of them."""
        near = [b for b in boxes if b[2] - b[0] <= SPAN and b[3] - b[1] <= SPAN]
        return cls(raster, round_all(near)) if near else raster

    def window(self, e_min: int, n_max: int, cols: int, rows: int) -> np.ndarray:
        j, i = self.n1 - n_max, e_min - self.e0
        if j < 0 or i < 0 or j + rows > self.grid.shape[0] or i + cols > self.grid.shape[1]:
            return sample_grid(self.raster, e_min + 0.5, n_max - 0.5, 1.0, cols, rows)
        return self.grid[j:j + rows, i:i + cols]


    def empty_at(self, e: float, n: float) -> bool:
        """Whether there's surely nothing at a point: every cell round it held, and none with a height."""
        j, i = math.floor(self.n1 - n - 0.5), math.floor(e - self.e0 - 0.5)
        round_it = self.grid[max(0, j - 1):j + 3, max(0, i - 1):i + 3]
        return j >= 1 and i >= 1 and round_it.shape == (4, 4) and bool(np.isnan(round_it).all())


class Cells:
    """A coarse raster (OS Terrain 50) round a box, its cells read once, for the points asked of it one at a time."""

    def __init__(self, raster, box: Box):
        self.raster, self.cells = raster, held_cells(raster, box)


def point(raster, e: float, n: float) -> float:
    """A raster's height at a point (NaN: none)."""
    if isinstance(raster, Held):
        if raster.empty_at(e, n):
            return math.nan
        raster = raster.raster
    if isinstance(raster, Cells):
        return float(sample_grid(raster.raster, e, n, 1.0, 1, 1, held=raster.cells)[0, 0])
    return float(sample_grid(raster, e, n, 1.0, 1, 1)[0, 0])


def window(raster, e_min: int, n_max: int, cols: int, rows: int) -> np.ndarray:
    if isinstance(raster, Held):
        return raster.window(e_min, n_max, cols, rows)
    return sample_grid(raster, e_min + 0.5, n_max - 0.5, 1.0, cols, rows)


class Tiles:
    """The region's tiles, for which of them are near a box."""

    def __init__(self, cfg: WorldConfig):
        self.cfg = cfg
        self.tiles = frozenset(slice_tiles(cfg))

    def near(self, box: Box) -> list[tuple[int, int]]:
        c, s = self.cfg, self.cfg.tile_size
        x0, x1 = math.floor((box[0] - c.origin_e) / s) - 1, math.floor((box[2] - c.origin_e) / s) + 1
        z0, z1 = math.floor((c.origin_n - box[3]) / s) - 1, math.floor((c.origin_n - box[1]) / s) + 1
        return [(x, z) for z in range(z0, z1 + 1) for x in range(x0, x1 + 1) if (x, z) in self.tiles]


class Lines:
    """Rows of (x0, y0, x1, y1, ...), gridded by where they reach, for those near a box (in their own order)."""

    CELL = 256.0

    def __init__(self, rows: np.ndarray):
        self.rows = rows
        self.cells: dict[tuple[int, int], list[int]] = {}
        if len(rows):
            lo = np.floor(np.minimum(rows[:, 0:2], rows[:, 2:4]) / self.CELL).astype(int).tolist()
            hi = np.floor(np.maximum(rows[:, 0:2], rows[:, 2:4]) / self.CELL).astype(int).tolist()
            for k, ((i0, j0), (i1, j1)) in enumerate(zip(lo, hi)):
                for i in range(i0, i1 + 1):
                    for j in range(j0, j1 + 1):
                        self.cells.setdefault((i, j), []).append(k)

    def near(self, x0: float, y0: float, x1: float, y1: float) -> np.ndarray:
        ks: set[int] = set()
        for i in range(math.floor(x0 / self.CELL), math.floor(x1 / self.CELL) + 1):
            for j in range(math.floor(y0 / self.CELL), math.floor(y1 / self.CELL) + 1):
                ks.update(self.cells.get((i, j), ()))
        return self.rows[sorted(ks)]
