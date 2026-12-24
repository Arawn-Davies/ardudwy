"""OpenStreetMap snapshot: fetched once from Overpass, normalised, committed.

The snapshot (a region pack's osm/, e.g. regions/gogledd-cymru/osm/osm-harlech.json.gz) holds ways in British National
Grid metres, so builds are reproducible and need neither the network nor
PROJ's OSTN15 grid. `refresh` rewrites it from live OpenStreetMap.
"""

import json
import os
import urllib.parse
import urllib.error
import urllib.request
import time
from pathlib import Path
from typing import Callable

# the public Overpass server; OVERPASS_URL in the environment picks another (a mirror, when it is busy)
OVERPASS_URL = os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
USER_AGENT = "ardudwy-pipeline"
ALLOWED_TAGS = (
    "access", "aeroway", "amenity", "area", "barrier", "bridge", "building", "foot", "footway", "golf", "highway", "historic",
    "landuse", "lanes", "layer", "leisure", "name", "name:cy", "name:en", "natural", "oneway", "place", "ref", "service",
    "step_count", "surface", "tracktype", "tunnel", "water", "width",
)  # fmt: skip


def overpass_query(south: float, west: float, north: float, east: float) -> str:
    bbox = f"{south:.5f},{west:.5f},{north:.5f},{east:.5f}"
    return (
        "[out:json][timeout:90];"
        f'(way["highway"]({bbox});way["historic"="castle"]({bbox});way["building"]({bbox});way["natural"]({bbox});way["landuse"]({bbox});way["leisure"]({bbox});way["golf"]({bbox});way["barrier"]({bbox});way["aeroway"]({bbox});way["amenity"="hospital"]({bbox});way["amenity"="parking"]({bbox});way["amenity"="marketplace"]({bbox});way["place"="square"]({bbox});'
        # areas mapped as multipolygon relations (woods, lakes, the golf club, big buildings): their member
        # ways carry no tags of their own, so only the relation brings them
        f'relation["type"="multipolygon"]["natural"]({bbox});relation["type"="multipolygon"]["landuse"]({bbox});relation["type"="multipolygon"]["amenity"="parking"]({bbox});relation["type"="multipolygon"]["amenity"="marketplace"]({bbox});relation["type"="multipolygon"]["place"="square"]({bbox});'
        f'relation["type"="multipolygon"]["leisure"]({bbox});relation["type"="multipolygon"]["building"]({bbox});'
        f'relation["type"="multipolygon"]["water"]({bbox}););'
        "out geom;"
    )


BUSY = (429, 502, 503, 504)  # Overpass too busy for us just now: worth asking again after a pause


def fetch_overpass(south: float, west: float, north: float, east: float, tries: int = 8) -> dict:
    """Overpass's answer for the box's ways (overpass)."""
    return overpass(overpass_query(south, west, north, east), tries)


def overpass(query: str, tries: int = 8) -> dict:
    """Overpass's answer to `query`: asked again, a while on, whatever goes wrong (busy, a dropped connection, a
    timeout, an answer cut short or not JSON), up to `tries` times."""
    data = urllib.parse.urlencode({"data": query}).encode()
    for attempt in range(tries):
        req = urllib.request.Request(OVERPASS_URL, data=data, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                return json.loads(resp.read())
        except Exception as e:
            if isinstance(e, urllib.error.HTTPError) and e.code not in BUSY and e.code < 500:
                raise  # (a bad query: asking again won't mend it)
            if attempt == tries - 1:
                raise
            time.sleep(min(300, 30 * (attempt + 1)))
    raise AssertionError("unreachable")


def normalise(
    raw: dict, to_bng: Callable[[float, float], tuple[float, float]], retrieved: str
) -> dict:
    """Reduce an Overpass `out geom` response to sorted ways in BNG metres."""
    ways = []
    for el in raw.get("elements", []):
        if el.get("type") == "relation":
            ways.extend(_relation_ways(el, to_bng))
            continue
        if el.get("type") != "way" or not el.get("geometry"):
            continue
        tags = el.get("tags", {})
        ways.append(
            {
                "id": el["id"],
                "tags": {k: tags[k] for k in sorted(tags) if k in ALLOWED_TAGS},
                "points": [
                    [round(v, 2) for v in to_bng(p["lon"], p["lat"])] for p in el["geometry"]
                ],
            }
        )
    ways.sort(key=lambda w: w["id"])
    return {
        "source": "OpenStreetMap, via the Overpass API",
        "licence": "ODbL-1.0",
        "retrieved": retrieved,
        "osm_base": raw.get("osm3s", {}).get("timestamp_osm_base", ""),
        "crs": "EPSG:27700",
        "ways": ways,
    }


# A multipolygon relation's outer rings become ways of their own, under ids no way has (OSM way ids are far
# below this): RELATION_ID_BASE + relation id * 100 + ring number.
RELATION_ID_BASE = 10**12


def _rings(parts: list[list[tuple[float, float]]]) -> list[list[tuple[float, float]]]:
    """Join a relation's member ways end to end into closed rings (in any order, either way round)."""
    left = [list(p) for p in parts if len(p) >= 2]
    rings = []
    while left:
        ring = left.pop(0)
        grew = True
        while ring[0] != ring[-1] and grew:
            grew = False
            for i, p in enumerate(left):
                if p[0] == ring[-1]:
                    ring += p[1:]
                elif p[-1] == ring[-1]:
                    ring += p[::-1][1:]
                else:
                    continue
                left.pop(i)
                grew = True
                break
        if ring[0] == ring[-1] and len(ring) >= 4:
            rings.append(ring)
    return rings


def _ring_inside(inner: list, outer: list) -> bool:
    """Whether a ring lies inside another: most of its points are (rings of one multipolygon don't cross, but
    an inner may touch the outer at a node, where one point's test is ambiguous)."""
    shared = set(outer)
    pts = [p for p in inner[:-1] if p not in shared] or inner[:1]

    def within(x: float, y: float) -> bool:
        c = False
        for (x1, y1), (x2, y2) in zip(outer, outer[1:]):
            if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
                c = not c
        return c

    votes = [within(x, y) for x, y in pts[:: max(1, len(pts) // 7)]]
    return sum(votes) * 2 > len(votes)


def _relation_ways(el: dict, to_bng: Callable[[float, float], tuple[float, float]]) -> list[dict]:
    """A multipolygon relation's outer rings, each as a way with the relation's tags and, as `holes`, the inner
    rings inside it (a wood's clearings, a lake's islands): the stages leave them out of what they plant,
    paint, carve and draw."""
    tags = el.get("tags", {})
    if tags.get("type") != "multipolygon":
        return []
    members = el.get("members", [])
    # a building with a courtyard is still left out: drawn as one box it fills the courtyard (Harlech Castle's
    # ward), and the buildings have no holes
    if "building" in tags and any(m.get("role") == "inner" for m in members):
        return []
    def rings(role_ok) -> list:
        return _rings([
            [(p["lon"], p["lat"]) for p in m["geometry"]]
            for m in members
            if m.get("type") == "way" and role_ok(m.get("role", "outer")) and m.get("geometry")
        ])
    outer = rings(lambda r: r in ("outer", ""))
    inner = rings(lambda r: r == "inner")
    kept = {k: tags[k] for k in sorted(tags) if k in ALLOWED_TAGS}
    bng = lambda ring: [[round(v, 2) for v in to_bng(lon, lat)] for lon, lat in ring]  # noqa: E731
    out = []
    for k, ring in enumerate(outer):
        way = {"id": RELATION_ID_BASE + el["id"] * 100 + k, "tags": kept, "points": bng(ring)}
        holes = [bng(h) for h in inner if _ring_inside(h, ring)]
        if holes:
            way["holes"] = holes
        out.append(way)
    return out


ADDITIONS = "osm-additions.json"


def load_snapshot(path: Path) -> dict:
    """The snapshot, with the hand-mapped additions beside it (osm-additions.json: what OpenStreetMap
    hasn't got, such as Penyrhwylfa's car park) added to its ways. A refresh rewrites the snapshot only."""
    snap = json.loads(_read_text(Path(path)))
    if snap.get("crs") != "EPSG:27700":
        raise ValueError(f"{path}: snapshot must be in EPSG:27700, got {snap.get('crs')}")
    extra = Path(path).with_name(ADDITIONS)
    if extra.exists() and Path(path).name != ADDITIONS:
        more = json.loads(extra.read_text(encoding="utf-8"))
        if more.get("crs") != "EPSG:27700":
            raise ValueError(f"{extra}: additions must be in EPSG:27700, got {more.get('crs')}")
        # (`without`: the snapshot's ways that aren't wanted, by id: a road cut short at a join and another laid on)
        without = set(more.get("without", []))
        snap["ways"] = [w for w in snap.get("ways", []) if w["id"] not in without] + list(more.get("ways", []))
        # (and place names OSM hasn't got as place nodes: Glan-y-Wern, Tygwyn)
        snap["places"] = list(snap.get("places", [])) + list(more.get("places", []))
    return snap


def write_snapshot(snap: dict, path: Path) -> None:
    text = json.dumps(snap, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
    if str(path).endswith(".gz"):
        import gzip

        # (mtime 0: the same snapshot, the same bytes: its checksum doesn't change with the time it was written)
        Path(path).write_bytes(gzip.compress(text.encode("utf-8"), compresslevel=9, mtime=0))
    else:
        Path(path).write_text(text, encoding="utf-8")


def _read_text(path: Path) -> str:
    """A snapshot's text: gzipped (.json.gz, for one too big for the repository: a county's) or plain."""
    if str(path).endswith(".gz"):
        import gzip

        return gzip.decompress(path.read_bytes()).decode("utf-8")
    return path.read_text(encoding="utf-8")


# A point near Harlech Castle converted with the OSTN15 grid. Without the grid
# PROJ silently falls back to a Helmert shift that is about 1.8 m out here.
_CONTROL_LONLAT = (-4.109125, 52.859979)
_CONTROL_BNG = (258100.42, 331248.20)


def lonlat_to_bng(lonlats: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """WGS84 lon/lat -> British National Grid using OSTN15 (needs network once)."""
    import os
    import subprocess

    pts = [_CONTROL_LONLAT, *lonlats]
    text = "".join(f"{lat:.9f} {lon:.9f}\n" for lon, lat in pts)
    out = subprocess.run(
        ["cs2cs", "-f", "%.4f", "EPSG:4326", "EPSG:27700"],
        input=text,
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, "PROJ_NETWORK": "ON"},
    ).stdout
    result = [tuple(float(v) for v in line.split()[:2]) for line in out.splitlines() if line]
    if len(result) != len(pts):
        raise RuntimeError("cs2cs returned an unexpected number of points")
    ce, cn = result[0]
    if abs(ce - _CONTROL_BNG[0]) > 0.05 or abs(cn - _CONTROL_BNG[1]) > 0.05:
        raise RuntimeError(
            "coordinate conversion did not use the OSTN15 grid "
            f"(control point came out at {ce:.2f}, {cn:.2f})"
        )
    return result[1:]


def _cs2cs(src: str, dst: str, lines: str, fmt: str) -> list[tuple[float, float]]:
    import os
    import subprocess

    out = subprocess.run(
        ["cs2cs", "-f", fmt, src, dst],
        input=lines,
        capture_output=True,
        text=True,
        check=True,
        env={**os.environ, "PROJ_NETWORK": "ON"},
    ).stdout
    return [tuple(float(v) for v in line.split()[:2]) for line in out.splitlines() if line]


def coverage_for(cfg, margin: int = 50) -> tuple[int, int, int, int]:
    """(e_min, n_min, e_max, n_max): the detailed tiles plus a margin, in BNG."""
    from .roads import tile_extent

    x_min, z_min, x_max, z_max = tile_extent(cfg)
    return (
        int(cfg.origin_e + x_min - margin),
        int(cfg.origin_n - z_max - margin),
        int(cfg.origin_e + x_max + margin),
        int(cfg.origin_n - z_min + margin),
    )


# The biggest box asked of Overpass at once, metres: a county's area asked whole times out or is refused.
OSM_PIECE = 8000


def _pieces(box: tuple[int, int, int, int]) -> list[tuple[int, int, int, int]]:
    e0, n0, e1, n1 = box
    return [(e, n, min(e + OSM_PIECE, e1), min(n + OSM_PIECE, n1)) for n in range(n0, n1, OSM_PIECE) for e in range(e0, e1, OSM_PIECE)]


def area_coverages(cfg, margin: int = 50) -> list[tuple[int, int, int, int]]:
    """Each detailed area's own box plus a margin, in BNG: the map's places asked of OpenStreetMap one at a time,
    not as one box over all the open hill between them (Harlech to Bala); no areas, the tiles' box. One bigger than
    OSM_PIECE is asked in pieces that size."""
    if not cfg.areas:
        return _pieces(coverage_for(cfg, margin))
    return [p for e0, n0, e1, n1 in cfg.areas for p in _pieces((int(e0 - margin), int(n0 - margin), int(e1 + margin), int(n1 + margin)))]


def fetch_areas(boxes: list[tuple[int, int, int, int]], keep: Path) -> list[dict]:
    """Overpass's answer for each box (BNG), each kept in `keep` as it comes: a refresh that stops part way resumes
    from those, and one kept broken (cut short) is asked for again."""
    keep.mkdir(parents=True, exist_ok=True)
    out = []
    for box in boxes:
        f = keep / ("_".join(map(str, box)) + ".json")
        if f.exists():
            try:
                out.append(json.loads(f.read_text(encoding="utf-8")))
                continue
            except Exception:
                f.unlink()
        answer = fetch_overpass(*bbox_lonlat(box))
        half = f.with_name(f.name + ".part")
        half.write_text(json.dumps(answer), encoding="utf-8")
        half.replace(f)
        out.append(answer)
    return out


def merge_responses(responses: list[dict]) -> dict:
    """Overpass responses as one: each element once (a way crossing two areas comes back from both), in order."""
    seen: set[tuple[str, int]] = set()
    elements = []
    for r in responses:
        for el in r.get("elements", []):
            key = (el.get("type"), el.get("id"))
            if key in seen:
                continue
            seen.add(key)
            elements.append(el)
    return {"elements": elements}


def bbox_lonlat(coverage: tuple[int, int, int, int]) -> tuple[float, float, float, float]:
    """(south, west, north, east) in WGS84 enclosing a BNG rectangle."""
    e0, n0, e1, n1 = coverage
    corners = [(e0, n0), (e0, n1), (e1, n0), (e1, n1)]
    lines = "".join(f"{e} {n}\n" for e, n in corners)
    latlon = _cs2cs("EPSG:27700", "EPSG:4326", lines, "%.7f")
    lats = [p[0] for p in latlon]
    lons = [p[1] for p in latlon]
    return (min(lats), min(lons), max(lats), max(lons))


def refresh(
    path: Path,
    raw: dict,
    retrieved: str,
    coverage: tuple[int, int, int, int],
    convert: Callable[[list[tuple[float, float]]], list[tuple[float, float]]] = lonlat_to_bng,
) -> dict:
    """Write the snapshot at `path` from an Overpass response covering `coverage`."""
    lonlats = sorted(
        {(p["lon"], p["lat"]) for el in raw["elements"] for p in el.get("geometry", [])}
        # (and every point of every relation's member ways: the multipolygons)
        | {(p["lon"], p["lat"]) for el in raw["elements"] for m in el.get("members", []) for p in m.get("geometry") or []}
    )
    table = dict(zip(lonlats, convert(lonlats)))
    snap = normalise(raw, lambda lon, lat: table[(lon, lat)], retrieved)
    snap["coverage_bng"] = list(coverage)
    write_snapshot(snap, path)
    return snap


def update_source_sha(sources: Path, name: str, sha256: str) -> None:
    """Replace the sha256 of the source called `name` in sources.toml."""
    import re

    text = Path(sources).read_text(encoding="utf-8")
    blocks = text.split("[[source]]")
    for i, block in enumerate(blocks):
        if re.search(rf'^name = "{re.escape(name)}"$', block, flags=re.M):
            blocks[i], n = re.subn(r'^sha256 = "[0-9a-f]*"$', f'sha256 = "{sha256}"', block, flags=re.M)
            if n == 1:
                Path(sources).write_text("[[source]]".join(blocks), encoding="utf-8")
                return
    raise ValueError(f"no source named {name} with a sha256 in {sources}")
