"""Walls, fences and hedges from OpenStreetMap, in world coordinates.

Only what is mapped is drawn: nothing is invented. A bare hillside is better
than a wall in the wrong place.
"""

from .config import WorldConfig
from .grid import bng_to_world, split_on_tiles
from .roads import EDGE_MARGIN, _clip_polyline, tile_extent

KINDS = {
    "wall": "wall",
    "retaining_wall": "wall",
    "fence": "fence",
    "guard_rail": "fence",
    "hedge": "hedge",
}


def build_barriers(snapshot: dict, cfg: WorldConfig) -> list[dict]:
    x_min, z_min, x_max, z_max = tile_extent(cfg)
    box = (x_min + EDGE_MARGIN, z_min + EDGE_MARGIN, x_max - EDGE_MARGIN, z_max - EDGE_MARGIN)
    out = []
    for way in sorted(snapshot["ways"], key=lambda w: w["id"]):
        kind = KINDS.get(way["tags"].get("barrier"))
        if kind is None or len(way["points"]) < 2:
            continue
        world = [bng_to_world(e, n, cfg) for e, n in way["points"]]
        runs = [part for run in _clip_polyline(world, box) for part in split_on_tiles(run, cfg)]
        for run_index, run in enumerate(runs):
            out.append(
                {
                    "id": f"{way['id']}:{run_index}",
                    "kind": kind,
                    "points": [round(v, 2) + 0.0 for xz in run for v in xz],
                }
            )
    return out
