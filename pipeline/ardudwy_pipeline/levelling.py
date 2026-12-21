"""The ground levelled across the roads: a road on a hillside sits level from side to side at its middle's
height (smoothed along it), still climbing along its length, and eases back to the hillside over a verge.

The game draws a road's edges on the ground beneath them, and drives on that ground: on the raw LiDAR a road
across a slope leant with the hillside."""

import math

import numpy as np

from .roads import CARRIAGEWAYS

STEP = 2.0  # metres between a corridor's cross-sections
VERGE = 3.0  # metres beyond a road's edge over which the ground eases back to the hillside
SMOOTH = 3  # cross-sections either side averaged for a road's height along it (±6 m)


def road_corridors(roads: list[dict]) -> list[dict]:
    """The carriageways to level (not bridges, which carry themselves, nor tracks and paths, which follow the
    hillside): each one's middle every STEP metres and its half-widths left and right there (fitted between
    houses: roads.py fit_roads `edges`; else half its width), in world metres."""
    out = []
    for road in roads:
        if road["kind"] not in CARRIAGEWAYS or road.get("bridge"):
            continue
        p, e = road["points"], road.get("edges")
        half = road["width"] / 2
        pts = [(p[k], p[k + 1], e[k] if e else half, e[k + 1] if e else half) for k in range(0, len(p), 2)]
        dense: list[tuple[float, float, float, float]] = []
        for a, b in zip(pts, pts[1:]):
            n = max(1, math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))
            dense += [tuple(a[i] + (b[i] - a[i]) * k / n for i in range(4)) for k in range(n)]
        dense.append(pts[-1])
        if len(dense) < 2:
            continue
        xs, zs = [d[0] for d in dense], [d[1] for d in dense]
        reach = max(max(d[2], d[3]) for d in dense) + VERGE
        out.append(
            {
                "points": [(d[0], d[1]) for d in dense],
                "sides": [(d[2], d[3]) for d in dense],
                "box": (min(xs) - reach, min(zs) - reach, max(xs) + reach, max(zs) + reach),
                "raw": [math.nan] * len(dense),
            }
        )
    return out


def smooth_centres(corridors: list[dict]) -> None:
    """Each corridor's `heights`: its `raw` middle heights averaged along it over ±SMOOTH cross-sections."""
    for c in corridors:
        raw = np.array(c["raw"], dtype=np.float64)
        ok = ~np.isnan(raw)
        if not ok.any():
            c["heights"] = [math.nan] * len(raw)
            continue
        raw = np.where(ok, raw, np.interp(np.arange(len(raw)), np.flatnonzero(ok), raw[ok]))
        k = np.ones(2 * SMOOTH + 1)
        # (past its ends, carried on as it goes: a steady climb stays one, to the end)
        padded = np.pad(raw, SMOOTH, mode="reflect", reflect_type="odd") if len(raw) > SMOOTH else np.pad(raw, SMOOTH, mode="edge")
        c["heights"] = list(np.convolve(padded, k, "valid") / k.size)


def centre_heights(corridors: list[dict], height_at) -> None:
    """Each corridor's middle heights from `height_at(x, z)`, smoothed along it."""
    for c in corridors:
        c["raw"] = [height_at(x, z) for x, z in c["points"]]
    smooth_centres(corridors)


def level_tile(heights: np.ndarray, x0: float, z0: float, corridors: list[dict]) -> np.ndarray:
    """A tile's heights ((j, i) at world (x0 + i, z0 + j)) levelled across the corridors that reach it: level
    at the road's middle height between its edges, easing back to the ground over VERGE beyond them; where two
    meet, the one that holds the ground hardest (alike, the nearer)."""
    rows, cols = heights.shape
    weight = np.zeros_like(heights, dtype=np.float64)
    target = np.zeros_like(heights, dtype=np.float64)
    nearest = np.full(heights.shape, np.inf)  # (the centre line nearest: of two that hold it alike, that one's height)
    for c in corridors:
        bx0, bz0, bx1, bz1 = c["box"]
        if bx1 < x0 or bx0 > x0 + cols - 1 or bz1 < z0 or bz0 > z0 + rows - 1:
            continue
        pts, sides, hs = c["points"], c["sides"], c["heights"]
        for k in range(len(pts) - 1):
            (ax, az), (bx, bz) = pts[k], pts[k + 1]
            reach = max(*sides[k], *sides[k + 1]) + VERGE
            i0, i1 = max(0, math.floor(min(ax, bx) - reach - x0)), min(cols - 1, math.ceil(max(ax, bx) + reach - x0))
            j0, j1 = max(0, math.floor(min(az, bz) - reach - z0)), min(rows - 1, math.ceil(max(az, bz) + reach - z0))
            if i0 > i1 or j0 > j1 or math.isnan(hs[k]) or math.isnan(hs[k + 1]):
                continue
            zz, xx = np.mgrid[j0 : j1 + 1, i0 : i1 + 1].astype(np.float64)
            xx += x0
            zz += z0
            dx, dz = bx - ax, bz - az
            length2 = dx * dx + dz * dz
            if length2 < 1e-12:
                continue
            t = np.clip(((xx - ax) * dx + (zz - az) * dz) / length2, 0, 1)
            # (across: + to the left, as the game draws it, (dz, -dx))
            across = ((xx - ax) * dz - (zz - az) * dx) / math.sqrt(length2)
            off = np.hypot(xx - (ax + dx * t), zz - (az + dz * t))
            left = sides[k][0] + (sides[k + 1][0] - sides[k][0]) * t
            right = sides[k][1] + (sides[k + 1][1] - sides[k][1]) * t
            edge = np.where(across >= 0, left, right)
            u = np.clip((off - edge) / VERGE, 0, 1)
            w = np.where(off <= edge, 1.0, 1 - u * u * (3 - 2 * u))
            h = hs[k] + (hs[k + 1] - hs[k]) * t
            sub_w = weight[j0 : j1 + 1, i0 : i1 + 1]
            sub_n = nearest[j0 : j1 + 1, i0 : i1 + 1]
            better = (w > sub_w + 1e-9) | ((w > 0) & (np.abs(w - sub_w) <= 1e-9) & (off < sub_n))
            sub_w[better] = w[better]
            sub_n[better] = off[better]
            target[j0 : j1 + 1, i0 : i1 + 1][better] = h[better]
    return heights + weight * (target - heights)
