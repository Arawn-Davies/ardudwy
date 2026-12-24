"""Small polygon helpers shared by the pipeline stages."""

import numpy as np


def area(points) -> float:
    """Signed area of a closed ring of (x, y) points."""
    return 0.5 * sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:]))


def inside_area(polygon, holes, e: np.ndarray, n: np.ndarray) -> np.ndarray:
    """Inside a ring and none of its holes (a multipolygon's inner rings: a clearing, an island)."""
    result = inside(polygon, e, n)
    for hole in holes or []:
        result &= ~inside(hole, e, n)
    return result


def inside(polygon, e: np.ndarray, n: np.ndarray) -> np.ndarray:
    """Even-odd point-in-polygon for arrays of points; `polygon` is a closed ring."""
    result = np.zeros(e.shape, dtype=bool)
    for (e1, n1), (e2, n2) in zip(polygon, polygon[1:]):
        if n1 == n2:
            continue
        crosses = (n1 > n) != (n2 > n)
        at = e1 + (n - n1) * (e2 - e1) / (n2 - n1)
        result ^= crosses & (e < at)
    return result


def inside_grid(polygon, e: np.ndarray, n: np.ndarray) -> np.ndarray:
    """inside(), for a grid: `e` its columns, `n` its rows (one axis each); (rows, columns) of bools, the same answers.
    Each edge is asked only of the rows it crosses, and all of them at once: a wood of thousands of edges, asked of
    every cell of a tile in turn, was three quarters of the time a tile took."""
    ring = np.asarray(polygon, dtype=np.float64)
    e, n = np.asarray(e, dtype=np.float64), np.asarray(n, dtype=np.float64)
    odd = np.zeros((n.size, e.size + 1), dtype=np.int64)
    if len(ring) > 1 and n.size and e.size:
        e1, n1, e2, n2 = ring[:-1, 0], ring[:-1, 1], ring[1:, 0], ring[1:, 1]
        reach = (np.maximum(n1, n2) > n.min()) & (np.minimum(n1, n2) <= n.max()) & (n1 != n2)
        e1, n1, e2, n2 = e1[reach], n1[reach], e2[reach], n2[reach]
        edge, row = np.nonzero((n1[:, None] > n) != (n2[:, None] > n))
        at = e1[edge] + (n[row] - n1[edge]) * (e2[edge] - e1[edge]) / (n2[edge] - n1[edge])
        # (every column west of the crossing changes sides: counted at the last of them, and summed from the east)
        np.add.at(odd, (row, np.searchsorted(e, at, side="left")), 1)
    return np.cumsum(odd[:, ::-1], axis=1)[:, ::-1][:, 1:] % 2 == 1


def inside_area_grid(polygon, holes, e: np.ndarray, n: np.ndarray) -> np.ndarray:
    """inside_area(), for a grid (inside_grid)."""
    result = inside_grid(polygon, e, n)
    for hole in holes or []:
        result &= ~inside_grid(hole, e, n)
    return result
