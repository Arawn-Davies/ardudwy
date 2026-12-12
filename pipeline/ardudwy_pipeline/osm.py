"""OpenStreetMap snapshot: fetched once from Overpass, normalised, committed.

The snapshot (pipeline/data/osm-harlech.json) holds ways in British National
Grid metres, so builds are reproducible and need neither the network nor
PROJ's OSTN15 grid. `refresh` rewrites it from live OpenStreetMap.
"""

import json
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
USER_AGENT = "ardudwy-pipeline"
ALLOWED_TAGS = (
    "access", "bridge", "building", "foot", "footway", "highway", "historic",
    "lanes", "layer", "name", "name:cy", "name:en", "oneway", "ref", "service",
    "step_count", "surface", "tracktype", "tunnel", "width",
)  # fmt: skip


def overpass_query(south: float, west: float, north: float, east: float) -> str:
    bbox = f"{south:.5f},{west:.5f},{north:.5f},{east:.5f}"
    return (
        "[out:json][timeout:90];"
        f'(way["highway"]({bbox});way["historic"="castle"]({bbox}););'
        "out geom;"
    )


def fetch_overpass(south: float, west: float, north: float, east: float) -> dict:
    data = urllib.parse.urlencode({"data": overpass_query(south, west, north, east)}).encode()
    req = urllib.request.Request(OVERPASS_URL, data=data, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=180) as resp:
        return json.load(resp)


def normalise(
    raw: dict, to_bng: Callable[[float, float], tuple[float, float]], retrieved: str
) -> dict:
    """Reduce an Overpass `out geom` response to sorted ways in BNG metres."""
    ways = []
    for el in raw.get("elements", []):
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


def load_snapshot(path: Path) -> dict:
    snap = json.loads(Path(path).read_text(encoding="utf-8"))
    if snap.get("crs") != "EPSG:27700":
        raise ValueError(f"{path}: snapshot must be in EPSG:27700, got {snap.get('crs')}")
    return snap


def write_snapshot(snap: dict, path: Path) -> None:
    text = json.dumps(snap, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    Path(path).write_text(text + "\n", encoding="utf-8")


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


def refresh(path: Path, bbox: tuple[float, float, float, float], retrieved: str, raw=None) -> dict:
    """Rewrite the snapshot at `path` from live OpenStreetMap (or a saved response)."""
    raw = raw if raw is not None else fetch_overpass(*bbox)
    lonlats = sorted(
        {(p["lon"], p["lat"]) for el in raw["elements"] for p in el.get("geometry", [])}
    )
    table = dict(zip(lonlats, lonlat_to_bng(lonlats)))
    snap = normalise(raw, lambda lon, lat: table[(lon, lat)], retrieved)
    write_snapshot(snap, path)
    return snap
