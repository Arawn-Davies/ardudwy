"""Trees and bushes scattered inside OpenStreetMap woods and scrub.

Positions are generated, not surveyed: one plant per grid cell of the area,
jittered by a hash of the way id and the cell, so every build plants the same
wood. Heights come from the LiDAR canopy (surface minus ground) at each plant.
"""

import json
import math
import struct
from pathlib import Path

import numpy as np

from .parallel import parallel_map
from .squares import Held, Lines, Tiles, box_of, by_square, rasters_under, round_all, window
from .stagecache import code_reached, kept_bytes

from .config import WorldConfig
from .grid import bng_to_world, on_tiles
from .roads import EDGE_MARGIN, road_kind, tile_extent
from .geometry import inside_area

# spacing (m), minimum, default and maximum height (m)
# spacing (m), minimum, default and maximum height (m), and clearance (m) kept
# from the edge of any road or path so crowns do not hang over it
TREE = {"spacing": 5.0, "min": 3.0, "default": 7.0, "max": 15.0, "clear": 2.5}
BUSH = {"spacing": 4.0, "min": 0.8, "default": 1.5, "max": 3.0, "clear": 1.0}
CANOPY = 1.0  # LiDAR must show at least this much standing to be trusted


def _kind(tags: dict) -> str | None:
    if tags.get("natural") == "wood" or tags.get("landuse") == "forest":
        return "trees"
    if tags.get("natural") == "scrub":
        return "bushes"
    return None


def _jitter(way_id: int, i: int, j: int) -> tuple[float, float]:
    h = (way_id * 73856093) ^ (i * 19349663) ^ (j * 83492791)
    h = (h ^ (h >> 13)) * 0x5BD1E995 & 0xFFFFFFFF
    h ^= h >> 15
    return ((h & 0xFFFF) / 65536.0, ((h >> 16) & 0xFFFF) / 65536.0)


def _plant(way_id: int, polygon, rule: dict, dsm: Path, dtm: Path, roads: np.ndarray, holes=None):
    """(e, n, height) for every plant of one area, in BNG."""
    s = rule["spacing"]
    es = [p[0] for p in polygon]
    ns = [p[1] for p in polygon]
    i0, i1 = math.floor(min(es) / s), math.floor(max(es) / s)
    j0, j1 = math.floor(min(ns) / s), math.floor(max(ns) / s)
    pts = []
    for j in range(j0, j1 + 1):
        for i in range(i0, i1 + 1):
            u, v = _jitter(way_id, i, j)
            pts.append(((i + u) * s, (j + v) * s))
    e = np.array([p[0] for p in pts])
    n = np.array([p[1] for p in pts])
    keep = inside_area(polygon, holes, e, n)  # (none in a clearing, or round the houses in a hole)
    e, n = e[keep], n[keep]
    keep = _clear_of_roads(e, n, roads, rule["clear"])
    e, n = e[keep], n[keep]
    if e.size == 0:
        return []
    e_min, n_max = math.floor(min(es)), math.ceil(max(ns))
    cols = max(1, math.ceil(max(es)) - e_min)
    rows = max(1, n_max - math.floor(min(ns)))
    canopy = window(dsm, e_min, n_max, cols, rows) - window(dtm, e_min, n_max, cols, rows)
    ci = np.clip((e - e_min).astype(int), 0, cols - 1)
    cj = np.clip((n_max - n).astype(int), 0, rows - 1)
    h = canopy[cj, ci]
    h = np.where(np.isnan(h) | (h < CANOPY), rule["default"], h)
    h = np.clip(h, rule["min"], rule["max"])
    return list(zip(e.tolist(), n.tolist(), h.tolist()))


def _road_segments(snapshot: dict) -> np.ndarray:
    """(n, 5) array of e0, n0, e1, n1, half width for every road and path segment."""
    rows = []
    for way in snapshot["ways"]:
        drawn = road_kind(way["tags"].get("highway"))
        width = drawn[1] if drawn else None
        if width is None:
            continue
        pts = way["points"]
        for (e0, n0), (e1, n1) in zip(pts, pts[1:]):
            rows.append((e0, n0, e1, n1, width / 2))
    return np.array(rows, dtype=np.float64).reshape(-1, 5)


def _clear_of_roads(e: np.ndarray, n: np.ndarray, segs: np.ndarray, clearance: float) -> np.ndarray:
    """True where a plant at (e, n) is at least `clearance` beyond every road's edge."""
    keep = np.ones(e.shape, dtype=bool)
    if segs.size == 0 or e.size == 0:
        return keep
    reach = segs[:, 4].max() + clearance
    near = (
        (np.minimum(segs[:, 0], segs[:, 2]) <= e.max() + reach)
        & (np.maximum(segs[:, 0], segs[:, 2]) >= e.min() - reach)
        & (np.minimum(segs[:, 1], segs[:, 3]) <= n.max() + reach)
        & (np.maximum(segs[:, 1], segs[:, 3]) >= n.min() - reach)
    )
    for e0, n0, e1, n1, half in segs[near]:
        de, dn = e1 - e0, n1 - n0
        len2 = de * de + dn * dn
        t = np.zeros(e.shape) if len2 == 0 else np.clip(((e - e0) * de + (n - n0) * dn) / len2, 0, 1)
        keep &= np.hypot(e - e0 - de * t, n - n0 - dn * t) >= half + clearance
    return keep


# bytes one wood's reading holds at its biggest (a forest's box at 1 m: two rasters and the canopy, about 2 GB for the
# largest, 72 km²): as many read at once as the memory free holds
WOOD_PEAK = 2 * 2**30
ROADSIDE = 32.0  # metres round a wood whose roads are looked at: more than half the widest one, and its clearance
_PLANT: dict = {}


def _plant_job(way, c=_PLANT):
    cfg, (lo_x, lo_z, hi_x, hi_z), (lo_e, lo_n, hi_e, hi_n) = c["cfg"], c["box"], c["bng"]
    kind = _kind(way["tags"])
    pts = [tuple(p) for p in way["points"]]
    if kind is None or len(pts) < 4 or pts[0] != pts[-1]:
        return None
    es, ns = [p[0] for p in pts], [p[1] for p in pts]
    if max(es) < lo_e or min(es) > hi_e or max(ns) < lo_n or min(ns) > hi_n:
        return None  # (wholly outside the tiles: every plant would be dropped, so the LiDAR round it isn't read)
    rule = TREE if kind == "trees" else BUSH
    out = []
    for e, n, h in _plant(way["id"], pts, rule, c["dsm"], c["dtm"], c["roads"].near(min(es) - ROADSIDE, min(ns) - ROADSIDE, max(es) + ROADSIDE, max(ns) + ROADSIDE), [[tuple(p) for p in h] for h in way.get("holes", [])]):
        x, z = bng_to_world(e, n, cfg)
        if lo_x <= x <= hi_x and lo_z <= z <= hi_z and on_tiles(x, z, cfg):
            out.append((round(x, 2), round(z, 2), round(h, 2)))
    return kind, out


def _packed_square(which: int) -> list[tuple[str, bytes] | None]:
    """Each wood of a square planted and packed, in their order in it (None: nothing planted)."""
    c = _PLANT
    ways = [c["ways"][k] for k in c["squares"][which]]
    boxes = [box_of(w["points"]) for w in ways]

    def plant() -> bytes:
        held = {**c, "dsm": Held.over(c["dsm"], boxes), "dtm": Held.over(c["dtm"], boxes)}
        got = [_plant_job(w, held) for w in ways]
        packed = [(g[0], pack(g[1])) if g else None for g in got]
        head = json.dumps([p and [p[0], len(p[1])] for p in packed]).encode()
        return b"".join([struct.pack("<I", len(head)), head, *(p[1] for p in packed if p)])

    made_from = None
    if c["root"] is not None:
        cfg, box = c["cfg"], round_all(boxes)
        (lo_e, lo_n, hi_e, hi_n) = c["bng"]
        edges = [max(lo_e, box[0] - 1), max(lo_n, box[1] - 1), min(hi_e, box[2] + 1), min(hi_n, box[3] + 1)]  # (the map's own, where they cross it)
        roads = c["roads"].near(box[0] - ROADSIDE, box[1] - ROADSIDE, box[2] + ROADSIDE, box[3] + ROADSIDE)
        made_from = [c["code"], [cfg.origin_e, cfg.origin_n, cfg.tile_size], edges, c["tiles"].near(box), rasters_under(box, c["sources"], ("dtm", "dsm"), c["dtm"]), roads.tolist(), ways]
    data = kept_bytes(c["root"], "plants", made_from, plant)
    at = 4 + struct.unpack_from("<I", data)[0]
    out: list[tuple[str, bytes] | None] = []
    for p in json.loads(data[4:at]):
        out.append(p and (p[0], data[at:at + p[1]]))
        at += p[1] if p else 0
    return out


def _set_out(snapshot: dict, cfg: WorldConfig, dsm: Path, dtm: Path, root=None, sources=()) -> list:
    """What the planting reads (_PLANT), set: the woods and scrub, in the order of their ids."""
    x_min, z_min, x_max, z_max = tile_extent(cfg)
    lo_x, lo_z = x_min + EDGE_MARGIN, z_min + EDGE_MARGIN
    hi_x, hi_z = x_max - EDGE_MARGIN, z_max - EDGE_MARGIN
    # (the tiles' box in BNG: x east is E, z south is N falling)
    bng = (cfg.origin_e + lo_x, cfg.origin_n - hi_z, cfg.origin_e + hi_x, cfg.origin_n - lo_z)
    ways = [w for w in sorted(snapshot["ways"], key=lambda w: w["id"]) if _kind(w["tags"]) is not None and w["points"]]
    _PLANT.clear()
    _PLANT.update(cfg=cfg, box=(lo_x, lo_z, hi_x, hi_z), bng=bng, dsm=dsm, dtm=dtm, roads=Lines(_road_segments(snapshot)), ways=ways,
                  root=root, sources=sources, tiles=Tiles(cfg), code=code_reached("vegetation._plant_job", "vegetation.pack", "squares.Held"))
    return ways


def build_vegetation(snapshot: dict, cfg: WorldConfig, dsm: Path, dtm: Path) -> dict:
    """{"trees": [(x, z, height)], "bushes": [...]} in world metres, inside the tiles."""
    out: dict[str, list] = {"trees": [], "bushes": []}
    for got in map(_plant_job, _set_out(snapshot, cfg, dsm, dtm)):
        if got:
            out[got[0]].extend(got[1])
    return out


def packed_vegetation(snapshot: dict, cfg: WorldConfig, dsm: Path, dtm: Path, cache_root=None, sources=()) -> dict[str, bytes]:
    """build_vegetation's plants as the world's files hold them (`pack`), a square of the map at a time (squares.py),
    each kept, and each wood's packed where it's planted: the six counties' 40 million are 0.5 GB so, and over 5 GB as
    Python's numbers."""
    from .parallel import workers_wanted
    from .roofs import _memory_free

    ways = _set_out(snapshot, cfg, dsm, dtm, cache_root, sources)
    _PLANT["squares"] = squares = by_square(ways)
    # (on all the cores memory allows, in order: parallel.py)
    free = _memory_free()
    workers = workers_wanted() if free is None else max(1, min(workers_wanted(), free // WOOD_PEAK))
    planted: list = [None] * len(ways)
    for ks, got in zip(squares, parallel_map(_packed_square, range(len(squares)), workers, chunksize=4, fork=True,
                                             progress=lambda n: print(f"plants: {n} of {len(squares)} squares", flush=True), every=500)):
        for k, p in zip(ks, got):
            planted[k] = p
    return {kind: b"".join(p[1] for p in planted if p and p[0] == kind) for kind in ("trees", "bushes")}


PLANT_BYTES = 12


def pack(plants: list) -> bytes:
    """Little-endian float32 x, z, height per plant."""
    return b"".join(struct.pack("<3f", *p) for p in plants)
