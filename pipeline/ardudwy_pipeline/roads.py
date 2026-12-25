"""Roads and paths from the OpenStreetMap snapshot, in world coordinates."""

import math

from .config import WorldConfig
from .grid import OVER, bng_to_world, slice_tiles, split_on_tiles

# Carriageway width in metres by OSM highway value. Anything else is not drawn.
ROAD_WIDTHS = {
    "trunk": 7.0,  # the A487 through Porthmadog, Tremadog, Minffordd and Penrhyndeudraeth
    "primary": 6.5,
    "secondary": 6.0,
    "tertiary": 5.5,
    "residential": 5.0,
    "unclassified": 4.5,
    "living_street": 4.5,
    "pedestrian": 4.0,
    "service": 3.0,
    "track": 2.5,
    "cycleway": 2.0,
    "bridleway": 1.5,
    "footway": 1.5,
    "steps": 1.5,
    "path": 1.0,
}
# what cars drive on (not tracks, paths or steps): a roof the LiDAR shows standing on one is a vehicle or a tree
# over the road, never a house (buildings.py), and the ground across one is level (terrain.py)
CARRIAGEWAYS = {"trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "pedestrian", "service"}
LINK_WIDTH = 0.7  # a slip road (trunk_link, primary_link...) is its road's kind, this much as wide
EDGE_MARGIN = 4.0  # metres kept clear inside the tile extent, so road edges stay on tiles


def road_kind(highway: str | None) -> tuple[str, float] | None:
    """The kind a road is drawn as and its width, or None if it isn't drawn: a slip road (`*_link`) is
    its parent road's kind (the game knows those), a little narrower."""
    if highway is None:
        return None
    if highway.endswith("_link") and highway[: -len("_link")] in ROAD_WIDTHS:
        base = highway[: -len("_link")]
        return base, round(ROAD_WIDTHS[base] * LINK_WIDTH, 2)
    if highway in ROAD_WIDTHS:
        return highway, ROAD_WIDTHS[highway]
    return None


def tile_extent(cfg: WorldConfig) -> tuple[float, float, float, float]:
    """(x_min, z_min, x_max, z_max) of the detailed tiles in world metres."""
    tiles = slice_tiles(cfg)
    s = cfg.tile_size
    return (
        min(t[0] for t in tiles) * s,
        min(t[1] for t in tiles) * s,
        (max(t[0] for t in tiles) + 1) * s,
        (max(t[1] for t in tiles) + 1) * s,
    )


def _clip_segment(p, q, box):
    """Liang-Barsky: the part of segment p->q inside box, or None."""
    x_min, z_min, x_max, z_max = box
    dx, dz = q[0] - p[0], q[1] - p[1]
    t0, t1 = 0.0, 1.0
    for d, lo, hi, start in ((dx, x_min, x_max, p[0]), (dz, z_min, z_max, p[1])):
        if d == 0:
            if start < lo or start > hi:
                return None
            continue
        a, b = (lo - start) / d, (hi - start) / d
        if a > b:
            a, b = b, a
        t0, t1 = max(t0, a), min(t1, b)
        if t0 > t1:
            return None
    return (
        (p[0] + dx * t0, p[1] + dz * t0),
        (p[0] + dx * t1, p[1] + dz * t1),
        t0 > 0.0,
        t1 < 1.0,
    )


def _clip_polyline(points, box):
    runs, current = [], []
    for p, q in zip(points, points[1:]):
        hit = _clip_segment(p, q, box)
        if hit is None:
            if len(current) > 1:
                runs.append(current)
            current = []
            continue
        a, b, entered, left = hit
        if entered or not current:
            if len(current) > 1:
                runs.append(current)
            current = [a]
        if b != current[-1]:
            current.append(b)
        if left:
            if len(current) > 1:
                runs.append(current)
            current = []
    if len(current) > 1:
        runs.append(current)
    return runs


def build_roads(snapshot: dict, cfg: WorldConfig) -> list[dict]:
    x_min, z_min, x_max, z_max = tile_extent(cfg)
    covered = snapshot.get("coverage_bng")
    if covered is not None:
        need = (cfg.origin_e + x_min, cfg.origin_n - z_max, cfg.origin_e + x_max, cfg.origin_n - z_min)
        if covered[0] > need[0] or covered[1] > need[1] or covered[2] < need[2] or covered[3] < need[3]:
            raise ValueError(
                f"OpenStreetMap snapshot covers {covered} but does not cover the tiles {list(need)}: "
                "run `python -m ardudwy_pipeline refresh-osm`"
            )
    # (where a neighbouring world goes on, to just past the edge: split_on_tiles)
    margin = -OVER if cfg.beside or cfg.joined else EDGE_MARGIN
    box = (x_min + margin, z_min + margin, x_max - margin, z_max - margin)
    roads = []
    for way in sorted(snapshot["ways"], key=lambda w: w["id"]):
        tags = way["tags"]
        drawn = road_kind(tags.get("highway"))
        if drawn is None:
            continue
        kind, width = drawn
        world = [bng_to_world(e, n, cfg) for e, n in way["points"]]
        runs = [part for run in _clip_polyline(world, box) for part in split_on_tiles(run, cfg)]
        for run_index, run in enumerate(runs):
            road = {"id": f"{way['id']}:{run_index}", "kind": kind, "width": width}
            if "name" in tags:
                road["name"] = tags["name"]
            if "name:cy" in tags:
                road["nameCy"] = tags["name:cy"]
            if tags.get("ref"):
                road["ref"] = tags["ref"]  # (its number, A496: the map's shields)
            if tags.get("bridge", "no") != "no":
                road["bridge"] = True  # carried over whatever it crosses (Pont Briwet over the Dwyryd)
            road["points"] = [round(v, 2) + 0.0 for xz in run for v in xz]
            roads.append(road)
    return roads


FIT_MARGIN = 0.3  # metres a fitted road's edge stops short of a wall
FIT_MIN = 3.0  # metres: the narrowest a fitted road is made where there's room for it (a car's width and a bit)
FIT_STEP = 2.0  # metres between a fitted road's points (the game's cross-sections: src/world/roads.ts STEP)
_FIT_CELL = 16.0


def fit_roads(roads: list[dict], buildings: list[dict]) -> list[dict]:
    """The roads fitted between the buildings either side of them: where a wall stands closer to a road's middle
    than half its width, that side stops FIT_MARGIN short of it, and the other side takes up what it can, so the
    road stays FIT_MIN wide (or its own width, if narrower) where the walls leave room; where they don't, it's as
    wide as the gap. A road a wall crowds gets its points every FIT_STEP and `edges`: its half-widths left and
    right (left: towards -z of a road running +x, as src/world/roads.ts draws it) at each point. One no wall crowds is left as it was.

    `roads` and `buildings` in world metres (build_roads, build_buildings)."""
    walls: dict[tuple[int, int], list[tuple[float, float, float, float]]] = {}
    for b in buildings:
        p = b["points"]
        ring = list(zip(p[0::2], p[1::2]))
        for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
            for cx in range(int(math.floor(min(ax, bx) / _FIT_CELL)), int(math.floor(max(ax, bx) / _FIT_CELL)) + 1):
                for cz in range(int(math.floor(min(az, bz) / _FIT_CELL)), int(math.floor(max(az, bz) / _FIT_CELL)) + 1):
                    walls.setdefault((cx, cz), []).append((ax, az, bx, bz))

    def clearance(x: float, z: float, ux: float, uz: float, reach: float) -> float:
        """How far from (x, z) along (ux, uz) to the first wall, up to `reach`."""
        best = reach
        ex, ez = x + ux * reach, z + uz * reach
        seen = set()
        for cx in range(int(math.floor(min(x, ex) / _FIT_CELL)), int(math.floor(max(x, ex) / _FIT_CELL)) + 1):
            for cz in range(int(math.floor(min(z, ez) / _FIT_CELL)), int(math.floor(max(z, ez) / _FIT_CELL)) + 1):
                for w in walls.get((cx, cz), ()):
                    if w in seen:
                        continue
                    seen.add(w)
                    ax, az, bx, bz = w
                    dx, dz = bx - ax, bz - az
                    den = ux * dz - uz * dx
                    if abs(den) < 1e-12:
                        continue
                    t = ((ax - x) * dz - (az - z) * dx) / den  # along the ray
                    s = ((ax - x) * uz - (az - z) * ux) / den  # along the wall
                    if 0 <= t < best and 0 <= s <= 1:
                        best = t
        return best

    out = []
    for road in roads:
        p = road["points"]
        line = list(zip(p[0::2], p[1::2]))
        dense: list[tuple[float, float, float, float]] = []  # x, z, and the direction there
        for (ax, az), (bx, bz) in zip(line, line[1:]):
            length = math.hypot(bx - ax, bz - az)
            if length < 1e-9:
                continue
            dx, dz = (bx - ax) / length, (bz - az) / length
            n = max(1, math.ceil(length / FIT_STEP))
            for k in range(n):
                dense.append((ax + (bx - ax) * k / n, az + (bz - az) * k / n, dx, dz))
        if not dense:
            out.append(road)
            continue
        dense.append((line[-1][0], line[-1][1], dense[-1][2], dense[-1][3]))
        half = road["width"] / 2
        least = min(road["width"], FIT_MIN)
        reach = half + least  # (a side may widen this far where the other is crowded)
        edges = []
        crowded = False
        for x, z, dx, dz in dense:
            # (left as the game draws it: x + dz, z - dx; right: x - dz, z + dx)
            room_l = clearance(x, z, dz, -dx, reach) - FIT_MARGIN
            room_r = clearance(x, z, -dz, dx, reach) - FIT_MARGIN
            left, right = min(half, room_l), min(half, room_r)
            if left + right < least:
                # the crowded side gives way, the open side takes up the rest, as far as it has room
                short = least - (left + right)
                if room_l - left > room_r - right:
                    left = min(room_l, left + short)
                else:
                    right = min(room_r, right + short)
            left, right = max(0.0, left), max(0.0, right)
            if left < half - 0.05 or right < half - 0.05:
                crowded = True
            edges.append((left, right))
        if not crowded:
            out.append(road)
            continue
        # (a wall's corner narrows the road a step either side of it too, not in a notch)
        eased = [
            (min(e[0] for e in edges[max(0, k - 1) : k + 2]), min(e[1] for e in edges[max(0, k - 1) : k + 2]))
            for k in range(len(edges))
        ]
        fitted = dict(road)
        fitted["points"] = [round(v, 2) + 0.0 for x, z, _, _ in dense for v in (x, z)]
        fitted["edges"] = [round(v, 2) + 0.0 for e in eased for v in e]
        out.append(fitted)
    return out
