"""Roads and paths from the OpenStreetMap snapshot, in world coordinates."""

from .config import WorldConfig
from .grid import bng_to_world, slice_tiles, split_on_tiles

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
    box = (x_min + EDGE_MARGIN, z_min + EDGE_MARGIN, x_max - EDGE_MARGIN, z_max - EDGE_MARGIN)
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
            if tags.get("bridge", "no") != "no":
                road["bridge"] = True  # carried over whatever it crosses (Pont Briwet over the Dwyryd)
            road["points"] = [round(v, 2) + 0.0 for xz in run for v in xz]
            roads.append(road)
    return roads
