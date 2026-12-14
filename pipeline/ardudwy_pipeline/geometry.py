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
