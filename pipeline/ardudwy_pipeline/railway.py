"""The Cambrian Line through Harlech, from OpenStreetMap.

Running lines (not sidings), stations and halts, platforms and level
crossings go into their own small snapshot, regions/<id>/osm/osm-railway.json,
refreshed with `refresh-railway`; `railway` joins the pieces of line into
one and writes it, in world metres, to public/regions/gogledd-cymru/railway.json.
"""

from typing import Callable

from .grid import on_tiles


def railway_query(south: float, west: float, north: float, east: float) -> str:
    bbox = f"{south:.5f},{west:.5f},{north:.5f},{east:.5f}"
    return (
        "[out:json][timeout:90];("
        f'way["railway"="rail"]({bbox});'
        f'way["railway"="platform"]({bbox});'
        f'node["railway"~"station|halt"]({bbox});'
        f'node["railway"="level_crossing"]({bbox});'
        ");out geom;"
    )


def normalise_railway(raw: dict, to_bng: Callable[[float, float], tuple[float, float]], retrieved: str) -> dict:
    def pt(lon: float, lat: float) -> list[float]:
        e, n = to_bng(lon, lat)
        return [round(e, 2), round(n, 2)]

    rails, sidings, platforms, stations, crossings = [], [], [], [], []
    for el in raw.get("elements", []):
        tags = el.get("tags", {})
        kind = tags.get("railway")
        if el.get("type") == "way" and el.get("geometry"):
            points = [pt(g["lon"], g["lat"]) for g in el["geometry"]]
            if kind == "rail" and "service" not in tags:
                rail = {"id": el["id"], "points": points}
                if tags.get("bridge", "no") != "no":
                    rail["bridge"] = True  # Pont Briwet, over the Dwyryd
                if tags.get("railway:track_ref"):
                    rail["ref"] = tags["railway:track_ref"]  # a passing loop's road: "Up Loop" or "Down Loop"
                rails.append(rail)
            elif kind == "rail" and tags.get("service") == "siding":
                sidings.append({"id": el["id"], "points": points})  # (track only: no train runs on it)
            elif kind == "platform":
                platforms.append({"id": el["id"], "points": points})
        elif el.get("type") == "node":
            if kind in ("station", "halt") and tags.get("name"):
                stations.append({"id": el["id"], "name": tags["name"], "point": pt(el["lon"], el["lat"])})
            elif kind == "level_crossing":
                crossings.append(pt(el["lon"], el["lat"]))
    for group in (rails, sidings, platforms, stations):
        group.sort(key=lambda x: x["id"])
    crossings.sort()
    return {
        "source": "OpenStreetMap, via the Overpass API",
        "licence": "ODbL-1.0",
        "retrieved": retrieved,
        "osm_base": raw.get("osm3s", {}).get("timestamp_osm_base", ""),
        "crs": "EPSG:27700",
        "rails": rails,
        "sidings": sidings,
        "platforms": platforms,
        "stations": stations,
        "crossings": crossings,
    }


def chain(pieces: list[list[list[float]]]) -> list[list[float]]:
    """Join pieces of line that meet end to end into the longest single run."""
    return chain_with_loops(pieces)[0]


def chain_with_loops(pieces: list[list[list[float]]]) -> tuple[list[list[float]], list[list[list[float]]]]:
    """`chain`, and the pieces it set aside: each the other road of a passing loop, junction to junction."""
    left = [list(p) for p in pieces if len(p) >= 2]
    loops: list[list[list[float]]] = []
    if not left:
        return [], loops
    line = left.pop(0)
    grew = True
    while grew and left:
        grew = False
        on_line = {tuple(q) for q in line}
        for i, p in enumerate(left):
            # a piece both of whose ends are already on the line is the other track of a loop (Porthmadog's
            # passing loop): joining it would turn the line back on itself and end it there
            if tuple(p[0]) in on_line and tuple(p[-1]) in on_line:
                loops.append(left.pop(i))
                grew = True
                break
            if p[0] == line[-1]:
                line += p[1:]
            elif p[-1] == line[-1]:
                line += p[::-1][1:]
            elif p[-1] == line[0]:
                line = p[:-1] + line
            elif p[0] == line[0]:
                line = p[::-1][:-1] + line
            else:
                continue
            left.pop(i)
            grew = True
            break
    return line, loops


STATION_REACH = 8.0  # metres: stations further than this from the line are left out: another railway's, even one beside it (every Cambrian stop is within 6 m; Fairbourne's miniature railway is 59 m off, the WHHR's Porthmadog 11 m)


def _distance_to_line(p: list[float], line: list[list[float]]) -> float:
    best = float("inf")
    for a, b in zip(line, line[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]
        l2 = dx * dx + dz * dz or 1.0
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2))
        best = min(best, ((a[0] + dx * t - p[0]) ** 2 + (a[1] + dz * t - p[1]) ** 2) ** 0.5)
    return best


RUN_ON = 3000.0  # metres of line kept past the last station on the map at each end: out of sight from it (signalling.ts SIGHT, 2 km, and its edge), so trains there come and go unseen


def _along(p: list[float], line: list[list[float]], acc: list[float]) -> float:
    """Metres along `line` (cumulative lengths `acc`) of the point on it nearest `p`."""
    best, at = float("inf"), 0.0
    for i, (a, b) in enumerate(zip(line, line[1:])):
        dx, dz = b[0] - a[0], b[1] - a[1]
        l2 = dx * dx + dz * dz or 1.0
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2))
        d = (a[0] + dx * t - p[0]) ** 2 + (a[1] + dz * t - p[1]) ** 2
        if d < best:
            best, at = d, acc[i] + t * (acc[i + 1] - acc[i])
    return at


def _cut(line: list[list[float]], lo: float, hi: float) -> list[list[float]]:
    """The stretch of `line` from `lo` to `hi` metres along it."""
    acc = [0.0]
    for a, b in zip(line, line[1:]):
        acc.append(acc[-1] + ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** 0.5)

    def at(m: float) -> list[float]:
        for i in range(len(line) - 1):
            if acc[i + 1] >= m:
                t = (m - acc[i]) / ((acc[i + 1] - acc[i]) or 1.0)
                return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t]
        return line[-1]

    lo, hi = max(lo, 0.0), min(hi, acc[-1])
    return [at(lo), *(p for p, a in zip(line, acc) if lo < a < hi), at(hi)]


def build_railway(snap: dict, cfg) -> dict:
    def world(e: float, n: float) -> list[float]:
        return [round(float(e - cfg.origin_e), 2), round(float(cfg.origin_n - n), 2)]

    here = [s for s in snap["stations"] if on_tiles(*world(*s["point"]), cfg)]  # (the line runs on off the map; its stations there aren't stops)

    def stops_on(line: list[list[float]]) -> list[dict]:
        return [s for s in here if _distance_to_line(s["point"], line) <= STATION_REACH]

    pieces = [r["points"] for r in snap["rails"]]
    line, loops = chain_with_loops(pieces)
    stops = stops_on(line)
    if not stops:
        # the first piece belongs to a railway that never calls here (a map among many lines, its snapshot reaching
        # past its edges): the line through the most of the map's own stations, tried from each one not yet reached
        reached: set[int] = set()
        for s in here:
            if s["id"] in reached:
                continue
            by = next((i for i, p in enumerate(pieces) if len(p) > 1 and _distance_to_line(s["point"], p) <= STATION_REACH), None)
            if by is None:
                continue
            tried, set_aside = chain_with_loops([pieces[by], *pieces[:by], *pieces[by + 1 :]])
            calls = stops_on(tried)
            reached.update(c["id"] for c in calls)
            if len(calls) > len(stops):
                line, loops, stops = tried, set_aside, calls
    # trains run at the real speed under the game's quick clock: miles of line off the map are hours of a run
    # nobody sees, holding up the signalling for the trains that are; the line stops a little past its end stations
    if stops and len(line) > 1:
        acc = [0.0]
        for a, b in zip(line, line[1:]):
            acc.append(acc[-1] + ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** 0.5)
        al = [_along(s["point"], line, acc) for s in stops]
        line = _cut(line, min(al) - RUN_ON, max(al) + RUN_ON)
        loops = [lp for lp in loops if _distance_to_line(lp[0], line) <= 1 and _distance_to_line(lp[-1], line) <= 1]
    flat = [v for p in line for v in world(*p)]
    ref_of = {tuple(map(tuple, r["points"])): r.get("ref", "") for r in snap["rails"]}

    def loop_ref(points: list[list[float]]) -> str:
        return ref_of.get(tuple(map(tuple, points))) or ref_of.get(tuple(map(tuple, points[::-1]))) or ""

    # The timetable follows one path. Keep the other physical tracks,
    # including parallel lines and branches beyond the last stop.
    def edge(a, b):
        return tuple(sorted((tuple(a), tuple(b))))

    used = {edge(a, b) for path in [line, *loops] for a, b in zip(path, path[1:])}
    branches = []
    for way in snap["rails"]:
        run = []
        for a, b in zip(way["points"], way["points"][1:]):
            key = edge(a, b)
            if a == b or key in used:
                run = []
                continue
            used.add(key)
            if not run:
                run = world(*a)
                branches.append(run)
            run.extend(world(*b))

    return {
        "source": "OpenStreetMap",
        "licence": "ODbL-1.0",
        "branches": branches,
        "line": flat,
        "stations": [
            {"name": s["name"], **dict(zip(("x", "z"), world(*s["point"])))}
            for s in stops
        ],
        "platforms": [[v for p in pl["points"] for v in world(*p)] for pl in snap["platforms"]],
        "crossings": [world(*c) for c in snap["crossings"]],
        "bridges": [[v for p in r["points"] for v in world(*p)] for r in snap["rails"] if r.get("bridge")],
        # the other road of each passing loop (Harlech's, Porthmadog's), junction to junction
        "loops": [{"points": [v for p in lp for v in world(*p)], "ref": loop_ref(lp)} for lp in loops],
        "sidings": [[v for p in sd["points"] for v in world(*p)] for sd in snap.get("sidings", [])],
    }


def railway_from(snapshot, cfg) -> dict:
    """The region's railway from its railway snapshot (refresh-railway's); none (no line, no stations) if it has
    no snapshot: a terrain-only region, made without OpenStreetMap."""
    import json
    from pathlib import Path

    path = Path(snapshot)
    if not path.exists():
        return build_railway({"rails": [], "stations": [], "platforms": [], "crossings": [], "sidings": []}, cfg)
    return build_railway(json.loads(path.read_text(encoding="utf-8")), cfg)
