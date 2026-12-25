"""Buildings: OpenStreetMap footprints with heights from the LiDAR surface model."""

import math
import time
from pathlib import Path

import numpy as np

from .stagecache import code_reached, kept

from .config import WorldConfig
from .geometry import area as _area
from .grid import _areas, bng_to_world, on_tiles
from .roads import CARRIAGEWAYS, EDGE_MARGIN, road_kind, tile_extent
from .parallel import LIGHT, parallel_map, workers_wanted
from .roofs import find_unmapped_buildings_in_areas
from .geometry import inside as _inside, inside_grid
from .squares import Cells, Held, Tiles, box_of, by_square, point, rasters_under, round_all, window

DEFAULT_HEIGHT = 5.0  # metres, where the surface model has no data at all
MIN_HEIGHT = 2.2
MAX_HEIGHT = 25.0
# metres the ground under an outline may fall from its typical level to its lowest: a building is drawn as one
# block from its lowest ground, so one running far down a hillside (Maentwrog's hydro pipes, mapped as buildings,
# 350 m down the hill) stood as a slab 100 m tall
MAX_FALL = 25.0
STANDING = 1.0  # a cell counts as building if the surface is this far above ground
HEIGHT_PERCENTILE = 80


def _measure(polygon, dsm: Path | Held, dtm: Path | Held, coarse: Path | None = None) -> tuple[float, float, float | None]:
    """(lowest ground, typical ground, height) for a BNG footprint.

    Height is None where the LiDAR looked and found nothing standing.
    """
    es = [p[0] for p in polygon]
    ns = [p[1] for p in polygon]
    e_min, n_max = math.floor(min(es)), math.ceil(max(ns))
    cols = max(1, math.ceil(max(es)) - e_min)
    rows = max(1, n_max - math.floor(min(ns)))
    ground = window(dtm, e_min, n_max, cols, rows)
    surface = window(dsm, e_min, n_max, cols, rows)
    inside = inside_grid(polygon, e_min + 0.5 + np.arange(cols), n_max - 0.5 - np.arange(rows)) & ~np.isnan(ground)
    if not inside.any():
        # smaller than a cell: use the nearest ground sample
        ce, cn = float(np.mean(es[:-1])), float(np.mean(ns[:-1]))
        centre = point(dtm, ce, cn)
        # no 1 m LiDAR here at all: the ground the tiles are made from (Terrain 50), not 0 (836 houses round
        # Dyffryn were buried 20-40 m under the ground that way)
        if math.isnan(centre) and coarse is not None:
            centre = point(coarse, ce, cn)
        g = 0.0 if math.isnan(centre) else centre
        return g, g, DEFAULT_HEIGHT
    g = ground[inside]
    above = (surface - ground)[inside]
    standing = above[~np.isnan(above) & (above >= STANDING)]
    if standing.size >= 4:
        height = min(max(float(np.percentile(standing, HEIGHT_PERCENTILE)), MIN_HEIGHT), MAX_HEIGHT)
    elif np.isnan(above).all():
        height = DEFAULT_HEIGHT
    else:
        height = None
    return float(g.min()), float(np.median(g)), height


NO_DOOR = {"shed", "ruins", "roof", "static_caravan", "garage", "garages", "greenhouse"}
MIN_DOOR_AREA = 20.0  # square metres: smaller buildings are not worth going into
MIN_DOOR_WALL = 1.5  # metres: the shortest wall a door is put in
MIN_DOOR_DEPTH = 1.2  # metres: as thin as a building with a door may be (its area over its longest wall)
DOOR_SEARCH = 40.0  # metres: roads further than this do not decide the door


class RoadSegments:
    """Road pieces (x0, z0, x1, z1 in world metres) gridded by where they reach, so a building's door is looked for
    among the pieces near it, not all of a county's million (the rows near kept in their own order)."""

    CELL = 64.0

    def __init__(self, arr: np.ndarray):
        self.arr = arr
        cells: dict[tuple[int, int], list[int]] = {}
        for k, (x0, z0, x1, z1) in enumerate(arr.tolist()):
            for i in range(math.floor(min(x0, x1) / self.CELL), math.floor(max(x0, x1) / self.CELL) + 1):
                for j in range(math.floor(min(z0, z1) / self.CELL), math.floor(max(z0, z1) / self.CELL) + 1):
                    cells.setdefault((i, j), []).append(k)
        self.cells = cells

    def near(self, x0: float, z0: float, x1: float, z1: float) -> np.ndarray:
        ks: set[int] = set()
        for i in range(math.floor(x0 / self.CELL), math.floor(x1 / self.CELL) + 1):
            for j in range(math.floor(z0 / self.CELL), math.floor(z1 / self.CELL) + 1):
                ks.update(self.cells.get((i, j), ()))
        return self.arr[sorted(ks)] if ks else self.arr[:0]


def _door(world: list[tuple[float, float]], roads) -> list[float] | None:
    """The middle of the wall facing the nearest road, or of the longest wall.

    `roads` is an (n, 4) array of x0, z0, x1, z1 road segments in world metres.
    """
    walls = []
    for (x0, z0), (x1, z1) in zip(world, world[1:] + world[:1]):
        length = math.hypot(x1 - x0, z1 - z0)
        if length >= MIN_DOOR_WALL:
            walls.append(((x0 + x1) / 2, (z0 + z1) / 2, length))
    if not walls:
        return None
    # a sliver (a lean-to, a wall mapped as a building) has no room behind a door: going in put you outside it
    area = abs(sum(x0 * z1 - x1 * z0 for (x0, z0), (x1, z1) in zip(world, world[1:] + world[:1]))) / 2
    if area / max(w[2] for w in walls) < MIN_DOOR_DEPTH:
        return None
    xs = [w[0] for w in walls]
    zs = [w[1] for w in walls]
    if isinstance(roads, RoadSegments):
        roads = roads.near(min(xs) - DOOR_SEARCH, min(zs) - DOOR_SEARCH, max(xs) + DOOR_SEARCH, max(zs) + DOOR_SEARCH)
    near = roads[
        (np.minimum(roads[:, 0], roads[:, 2]) <= max(xs) + DOOR_SEARCH)
        & (np.maximum(roads[:, 0], roads[:, 2]) >= min(xs) - DOOR_SEARCH)
        & (np.minimum(roads[:, 1], roads[:, 3]) <= max(zs) + DOOR_SEARCH)
        & (np.maximum(roads[:, 1], roads[:, 3]) >= min(zs) - DOOR_SEARCH)
    ] if roads.size else roads
    best, best_d = None, DOOR_SEARCH
    if near.size:
        ax, az, bx, bz = near[:, 0], near[:, 1], near[:, 2], near[:, 3]
        ex, ez = bx - ax, bz - az
        l2 = ex * ex + ez * ez
        for mx, mz, _ in walls:
            t = np.where(l2 == 0, 0.0, np.clip(((mx - ax) * ex + (mz - az) * ez) / np.where(l2 == 0, 1, l2), 0, 1))
            d = float(np.min(np.hypot(mx - ax - ex * t, mz - az - ez * t)))
            if d < best_d:
                best, best_d = (mx, mz), d
    if best is None:
        mx, mz, _ = max(walls, key=lambda w: w[2])
        best = (mx, mz)
    return [round(best[0], 2) + 0.0, round(best[1], 2) + 0.0]


ON_ROAD_SHARE = 1 / 3  # a recovered roof this much of which stands on a carriageway is no building


class CarriagewayIndex:
    """Carriageway pieces (e0, n0, e1, n1, half) gridded by where they reach, so a roof is tested only against the
    ones near it (a county's roofs against all of its roads, each time, never finished)."""

    CELL = 100.0

    def __init__(self, pieces):
        self.pieces = list(pieces)
        self.cells: dict[tuple[int, int], list[int]] = {}
        for k, (e0, n0, e1, n1, half) in enumerate(self.pieces):
            for i in range(math.floor((min(e0, e1) - half) / self.CELL), math.floor((max(e0, e1) + half) / self.CELL) + 1):
                for j in range(math.floor((min(n0, n1) - half) / self.CELL), math.floor((max(n0, n1) + half) / self.CELL) + 1):
                    self.cells.setdefault((i, j), []).append(k)

    def near(self, lo_e, hi_e, lo_n, hi_n):
        """The pieces whose reach overlaps the box, in their own order (each once)."""
        ks: set[int] = set()
        for i in range(math.floor(lo_e / self.CELL), math.floor(hi_e / self.CELL) + 1):
            for j in range(math.floor(lo_n / self.CELL), math.floor(hi_n / self.CELL) + 1):
                ks.update(self.cells.get((i, j), ()))
        return [self.pieces[k] for k in sorted(ks)]


def _on_carriageway(outline, carriageways) -> bool:
    """Whether a third or more of the outline (a closed ring, BNG), or its middle, stands on a carriageway
    (e0, n0, e1, n1, half), or a carriageway's middle runs through it."""
    es, ns = [p[0] for p in outline], [p[1] for p in outline]
    lo_e, hi_e, lo_n, hi_n = min(es), max(es), min(ns), max(ns)
    pool = carriageways.near(lo_e, hi_e, lo_n, hi_n) if isinstance(carriageways, CarriagewayIndex) else carriageways
    near = [c for c in pool if min(c[0], c[2]) - c[4] <= hi_e and max(c[0], c[2]) + c[4] >= lo_e and min(c[1], c[3]) - c[4] <= hi_n and max(c[1], c[3]) + c[4] >= lo_n]
    if not near:
        return False
    ee, nn = np.meshgrid(np.arange(lo_e + 0.25, hi_e, 0.5), np.arange(lo_n + 0.25, hi_n, 0.5))
    pts = np.c_[ee.ravel(), nn.ravel()]
    pts = pts[_inside([tuple(p) for p in outline], pts[:, 0], pts[:, 1])]
    if not len(pts):
        return False
    middle = pts.mean(axis=0)
    on = np.zeros(len(pts), bool)
    middle_on = False
    for e0, n0, e1, n1, half in near:
        d = np.array([e1 - e0, n1 - n0])
        length2 = float(d @ d) or 1e-9
        for q, store in ((pts, None), (middle[None, :], "m")):
            t = np.clip(((q - [e0, n0]) @ d) / length2, 0, 1)
            within = np.hypot(*(q - ([e0, n0] + np.outer(t, d))).T) < half
            if store:
                middle_on |= bool(within[0])
            else:
                on |= within
    if middle_on or on.mean() >= ON_ROAD_SHARE:
        return True
    # (or a road's middle runs through it: however little of it that puts on the road, no house stands there)
    ring = [tuple(p) for p in outline]
    for e0, n0, e1, n1, _ in near:
        steps = max(1, int(math.hypot(e1 - e0, n1 - n0) / 0.5))
        t = np.linspace(0, 1, steps + 1)
        if _inside(ring, e0 + (e1 - e0) * t, n0 + (n1 - n0) * t).any():
            return True
    return False


def build_buildings(
    snapshot: dict, cfg: WorldConfig, dsm: Path, dtm: Path, recover: bool = False, coarse: Path | None = None,
    *, cache_root=None, sources=()
) -> list[dict]:
    """Closed building ways lying wholly inside the detailed tiles.

    With `recover`, roofs the LiDAR shows but the map lacks are added as
    rectangles, with negative ids and `"origin": "lidar"`.
    """
    x_min, z_min, x_max, z_max = tile_extent(cfg)
    lo_x, lo_z = x_min + EDGE_MARGIN, z_min + EDGE_MARGIN
    hi_x, hi_z = x_max - EDGE_MARGIN, z_max - EDGE_MARGIN
    ways = sorted(snapshot["ways"], key=lambda w: w["id"])
    roads = np.array(
        [
            (*bng_to_world(*a, cfg), *bng_to_world(*b, cfg))
            for w in ways
            if road_kind(w["tags"].get("highway")) is not None
            for a, b in zip(w["points"], w["points"][1:])
        ],
        dtype=np.float64,
    ).reshape(-1, 4)
    if recover:
        mapped = [
            [tuple(p) for p in w["points"]]
            for w in ways
            if (w["tags"].get("building") not in (None, "no") or w["tags"].get("historic") == "castle")
            and len(w["points"]) >= 4
            and w["points"][0] == w["points"][-1]
        ]
        window = (
            math.ceil(cfg.origin_e + lo_x),
            math.ceil(cfg.origin_n - hi_z),
            math.floor(cfg.origin_e + hi_x),
            math.floor(cfg.origin_n - lo_z),
        )
        woodland = [
            ([tuple(p) for p in w["points"]], [[tuple(p) for p in h] for h in w.get("holes", [])])
            for w in ways
            if (w["tags"].get("natural") in ("wood", "scrub") or w["tags"].get("landuse") == "forest")
            and len(w["points"]) >= 4
            and w["points"][0] == w["points"][-1]
        ]
        # each detailed area's own window (within the tiles), not one box round them all (the coast to Bala is a
        # billion 1 m cells); what one area finds counts as mapped for the next, so a roof in two areas' overlap is
        # found once; then north to south and west to east over them all, as one window would have them
        windows = []
        for a_e0, a_n0, a_e1, a_n1 in _areas(cfg):
            w = (max(window[0], a_e0), max(window[1], a_n0), min(window[2], a_e1), min(window[3], a_n1))
            if w[2] - w[0] >= 1 and w[3] - w[1] >= 1:
                windows.append(w)
        # (a big area, a county, a piece at a time: as one window it was billions of cells, more than memory; every
        # area's pieces side by side on all the cores, roofs.py find_unmapped_buildings_in_areas)
        found = find_unmapped_buildings_in_areas(
            dsm, dtm, windows, mapped, woodland, checkpoint=(cache_root, lambda box: rasters_under(box, sources, ("dtm", "dsm"), dtm)) if cache_root is not None else None)
        del mapped, woodland
        # (not one standing on a road: a lorry, a van, a tree over it)
        carriageways = [
            (*a, *b, drawn[1] / 2)
            for w in ways
            if (drawn := road_kind(w["tags"].get("highway"))) is not None and drawn[0] in CARRIAGEWAYS
            for a, b in zip(w["points"], w["points"][1:])
        ]
        index = CarriagewayIndex(carriageways)
        found = [o for o in found if not _on_carriageway(o, index)]
        found.sort(key=lambda o: (-max(q[1] for q in o), min(q[0] for q in o)))
        ways.extend({"id": found_id(o), "tags": {"building": "yes"}, "points": o, "lidar": True} for o in found)
    # each building measured on the LiDAR and given its door: on all the cores (a county's 425,000 one after
    # another was the better part of an hour), forked with what they read (parallel.py); the same, in order
    _BUILD.clear()
    _BUILD.update(cfg=cfg, box=(lo_x, lo_z, hi_x, hi_z), dsm=dsm, dtm=dtm, coarse=coarse, roads=RoadSegments(roads))
    candidates = [w for w in ways if w["tags"].get("building") not in (None, "no") and w["points"]]
    # a square of the map at a time, each kept by what's in it and under it (squares.py)
    squares = by_square(candidates)
    _BUILD.update(candidates=candidates, squares=squares, root=cache_root, sources=sources, tiles=Tiles(cfg), code=code_reached("buildings._one_building", "squares.Held"))
    start = time.monotonic()

    def progress(n):
        elapsed = time.monotonic() - start
        print(f"buildings: {n} of {len(squares)} squares in {elapsed:.0f} s", flush=True)

    try:
        built: list = [None] * len(candidates)
        for ks, got in zip(squares, parallel_map(_measured_square, range(len(squares)), workers_wanted(LIGHT), chunksize=4, fork=True, progress=progress, every=500)):
            for k, b in zip(ks, got):
                built[k] = b
        progress(len(squares))
        return [b for b in built if b is not None]
    finally:
        _BUILD.clear()


def found_id(outline) -> int:
    """A roof the LiDAR shows and the map lacks, numbered (below nought) by where it is: counted off, one more found in
    the north gave every house after it another number, and with it another colour, roof and door."""
    e, n = (sum(p[k] for p in outline[:-1]) / (len(outline) - 1) for k in (0, 1))
    return -(round(e) * 2_000_000 + round(n))


def _measured_square(which: int) -> list:
    """Every building of a square, in their order in it (None: not one after all)."""
    c = _BUILD
    ways = [c["candidates"][k] for k in c["squares"][which]]
    boxes = [box_of(w["points"]) for w in ways]
    box = round_all(boxes)

    def measure():
        held = {**c, "dsm": Held.over(c["dsm"], boxes), "dtm": Held.over(c["dtm"], boxes), "coarse": c["coarse"] and Cells(c["coarse"], box)}
        return [_one_building(w, held) for w in ways]

    if c["root"] is None:
        return measure()
    cfg, (lo_x, lo_z, hi_x, hi_z) = c["cfg"], c["box"]
    x0, z1 = bng_to_world(box[0], box[1], cfg)
    x1, z0 = bng_to_world(box[2], box[3], cfg)
    edges = [max(lo_x, x0 - 1), max(lo_z, z0 - 1), min(hi_x, x1 + 1), min(hi_z, z1 + 1)]  # (the map's own, where they cross it)
    roads = c["roads"].near(x0 - DOOR_SEARCH, z0 - DOOR_SEARCH, x1 + DOOR_SEARCH, z1 + DOOR_SEARCH)
    made_from = [c["code"], [cfg.origin_e, cfg.origin_n, cfg.tile_size], edges, c["tiles"].near(box),
                 rasters_under(box, c["sources"], ("dtm", "dsm", "terrain50"), c["dtm"]), roads.tolist(), ways]
    return kept(c["root"], "houses", made_from, measure, quiet=True)


_BUILD: dict = {}


def _one_building(way, c):
    cfg, (lo_x, lo_z, hi_x, hi_z), dsm, dtm, coarse, roads = c["cfg"], c["box"], c["dsm"], c["dtm"], c["coarse"], c["roads"]
    pts = [tuple(p) for p in way["points"]]
    if len(pts) < 4 or pts[0] != pts[-1] or abs(_area(pts)) < 1.0:
        return None
    world = [bng_to_world(e, n, cfg) for e, n in pts[:-1]]
    if not all(lo_x <= x <= hi_x and lo_z <= z <= hi_z and on_tiles(x, z, cfg) for x, z in world):
        return None
    base, typical, height = _measure(pts, dsm, dtm, coarse)
    if typical - base > MAX_FALL:
        return None  # (a pipe or a wall mapped as a building down a hillside: no block stands on that)
    if height is None:
        if way["tags"]["building"] == "ruins":
            return None  # a ruin with nothing left standing is an outline on the ground
        height = MIN_HEIGHT
    building = {
        "id": way["id"],
        "kind": way["tags"]["building"],
        "base": round(base, 2),
        "top": round(typical + height, 2),
        "points": [round(v, 2) + 0.0 for xz in world for v in xz],
    }
    if way.get("lidar"):
        building["origin"] = "lidar"
    if way["tags"].get("name"):
        building["name"] = way["tags"]["name"]  # (a shop's name goes on a sign over its door)
    if way["tags"]["building"] not in NO_DOOR and abs(_area(pts)) >= MIN_DOOR_AREA:
        door = _door(world, roads)
        if door is not None:
            building["door"] = door
    return building
