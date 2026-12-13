"""Llanbedr airfield from OpenStreetMap: runways and taxiways (lines with a width), aprons and hangars
(outlines), in world metres, for the game to draw and to park aircraft on."""

from .config import WorldConfig
from .grid import bng_to_world

RUNWAY_WIDTH = 30.0
TAXIWAY_WIDTH = 15.0


def _flat(points, cfg, closed: bool) -> list[float]:
    pts = points[:-1] if closed and points[0] == points[-1] else points
    return [round(v, 2) + 0.0 for e, n in pts for v in bng_to_world(e, n, cfg)]


def _width(tags: dict, default: float) -> float:
    try:
        return float(str(tags.get("width", default)).split()[0])
    except ValueError:
        return default


def build_airfield(snapshot: dict, cfg: WorldConfig) -> dict:
    out: dict = {"runways": [], "taxiways": [], "aprons": [], "hangars": []}
    for w in sorted(snapshot["ways"], key=lambda w: w["id"]):
        tags, pts = w["tags"], w["points"]
        if len(pts) < 2:
            continue
        kind = tags.get("aeroway")
        if kind == "runway":
            out["runways"].append({"points": _flat(pts, cfg, False), "width": _width(tags, RUNWAY_WIDTH)})
        elif kind == "taxiway":
            out["taxiways"].append({"points": _flat(pts, cfg, False), "width": _width(tags, TAXIWAY_WIDTH)})
        elif kind == "apron" and len(pts) >= 4:
            out["aprons"].append(_flat(pts, cfg, True))
        elif (tags.get("building") == "hangar" or kind == "hangar") and len(pts) >= 4:
            out["hangars"].append(_flat(pts, cfg, True))
    return out
