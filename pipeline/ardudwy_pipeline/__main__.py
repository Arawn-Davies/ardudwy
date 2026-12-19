"""Command line: python -m ardudwy_pipeline fetch | build | coverage | refresh-osm | refresh-places | places | refresh-railway | railway"""

import sys
from pathlib import Path

from .build import build_world
from .config import load_config
from .fetch import build_vrt, fetch, load_sources, terrain50_members
from .grid import slice_tiles
from .terrain import tile_void_percent

CONFIG = Path("world.toml")
SOURCES = Path("pipeline/sources.toml")
CACHE = Path("data/cache")
DTM_VRT = CACHE / "dtm.vrt"
TERRAIN50_VRT = CACHE / "terrain50.vrt"
DSM_VRT = CACHE / "dsm.vrt"
DEFAULT_REGION = "gogledd-cymru"


def world_out(region_id: str) -> Path:
    """Where a region's world is written (and the web game serves it from): public/regions/<id>/."""
    return Path("public/regions") / region_id


OUT = world_out(DEFAULT_REGION)


def cmd_fetch() -> None:
    cfg = load_config(CONFIG)
    dtm, terrain50, dsm = [], [], []
    for source in load_sources(SOURCES):
        path = fetch(source, CACHE)
        print(f"ok {source.name}")
        if source.kind == "dtm":
            dtm.append(path)
        elif source.kind == "dsm":
            dsm.append(path)
        elif source.kind == "terrain50":
            terrain50.extend(terrain50_members(path, cfg))
    build_vrt("dtm", dtm, DTM_VRT)
    build_vrt("terrain50", terrain50, TERRAIN50_VRT)
    if dsm:
        build_vrt("dsm", dsm, DSM_VRT)
    print(f"dtm files: {len(dtm)}, dsm files: {len(dsm)}, terrain50 grids: {len(terrain50)}")


def cmd_coverage() -> None:
    cfg = load_config(CONFIG)
    tiles = slice_tiles(cfg)
    total = 0.0
    print("tile      void %")
    for tx, tz in tiles:
        pct = tile_void_percent(tx, tz, cfg, DTM_VRT)
        total += pct
        print(f"{tx:>3}_{tz:<3}  {pct:6.1f}")
    print(f"overall   {total / len(tiles):6.1f}")


def cmd_build() -> None:
    cfg = load_config(CONFIG)
    sources = load_sources(SOURCES)
    osm = next((Path(s.url) for s in sources if s.kind == "osm"), None)
    dsm = DSM_VRT if any(s.kind == "dsm" for s in sources) else None
    build_world(cfg, DTM_VRT, TERRAIN50_VRT, sources, OUT, osm=osm, dsm=dsm, cache=CACHE / "tiles")
    print(f"built {len(slice_tiles(cfg))} tiles into {OUT}")
    # and what's made from the same snapshot and origin, made again with them (carried over, they could be a
    # snapshot or an origin behind: old runways, track and place names)
    if osm is not None:
        cmd_places()
        cmd_airfield()
    cmd_railway()


def cmd_refresh_osm() -> None:
    """Rewrite the OpenStreetMap snapshot from the live map and re-record its checksum."""
    import datetime
    import hashlib

    from . import osm

    cfg = load_config(CONFIG)
    source = next(s for s in load_sources(SOURCES) if s.kind == "osm")
    coverage = osm.coverage_for(cfg)
    # each detailed area asked for in turn (one box over them all would take in miles of hill and whole towns
    # the map doesn't reach), the answers merged
    raw = osm.merge_responses([osm.fetch_overpass(*osm.bbox_lonlat(c)) for c in osm.area_coverages(cfg)])
    snap = osm.refresh(Path(source.url), raw, datetime.date.today().isoformat(), coverage)
    sha = hashlib.sha256(Path(source.url).read_bytes()).hexdigest()
    osm.update_source_sha(SOURCES, source.name, sha)
    print(f"{len(snap['ways'])} ways written to {source.url}; checksum recorded")


PLACES_SNAPSHOT = Path("pipeline/data/osm-places.json")
PLACES_FILE = OUT / "places.json"
PLACES_MARGIN = 3000  # metres round the detailed tiles to look for villages and hamlets


def cmd_refresh_places() -> None:
    """Rewrite the place-name snapshot from live OpenStreetMap."""
    import datetime
    import json
    import urllib.parse
    import urllib.request

    from . import osm
    from .places import normalise_places, places_query

    cfg = load_config(CONFIG)
    data = urllib.parse.urlencode({"data": places_query(*osm.bbox_lonlat(osm.coverage_for(cfg, PLACES_MARGIN)))}).encode()
    req = urllib.request.Request(osm.OVERPASS_URL, data=data, headers={"User-Agent": osm.USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = json.load(resp)
    nodes = [el for el in raw.get("elements", []) if el.get("type") == "node"]
    lonlats = [(el["lon"], el["lat"]) for el in nodes]
    table = dict(zip(lonlats, osm.lonlat_to_bng(lonlats)))
    snap = normalise_places(raw, lambda lon, lat: table[(lon, lat)], datetime.date.today().isoformat())
    PLACES_SNAPSHOT.write_text(json.dumps(snap, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(snap['places'])} places written to {PLACES_SNAPSHOT}")


def cmd_places() -> None:
    """Write the region's places.json from the place-name and main snapshots."""
    import json

    from .osm import load_snapshot
    from .places import build_places

    cfg = load_config(CONFIG)
    osm_path = next(Path(s.url) for s in load_sources(SOURCES) if s.kind == "osm")
    places = json.loads(PLACES_SNAPSHOT.read_text(encoding="utf-8"))
    out = build_places(places, load_snapshot(osm_path), cfg)
    PLACES_FILE.write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(out['places'])} places and {len(out['areas'])} areas written to {PLACES_FILE}")


RAILWAY_SNAPSHOT = Path("pipeline/data/osm-railway.json")
RAILWAY_FILE = OUT / "railway.json"


def cmd_refresh_railway() -> None:
    """Rewrite the railway snapshot from live OpenStreetMap."""
    import datetime
    import json
    import urllib.parse
    import urllib.request

    from . import osm
    from .railway import normalise_railway, railway_query

    cfg = load_config(CONFIG)
    data = urllib.parse.urlencode({"data": railway_query(*osm.bbox_lonlat(osm.coverage_for(cfg, PLACES_MARGIN)))}).encode()
    req = urllib.request.Request(osm.OVERPASS_URL, data=data, headers={"User-Agent": osm.USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = json.load(resp)
    lonlats = sorted(
        {(g["lon"], g["lat"]) for el in raw["elements"] for g in el.get("geometry", [])}
        | {(el["lon"], el["lat"]) for el in raw["elements"] if el.get("type") == "node"}
    )
    table = dict(zip(lonlats, osm.lonlat_to_bng(lonlats)))
    snap = normalise_railway(raw, lambda lon, lat: table[(lon, lat)], datetime.date.today().isoformat())
    RAILWAY_SNAPSHOT.write_text(json.dumps(snap, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(snap['rails'])} pieces of line, {len(snap['stations'])} stations written to {RAILWAY_SNAPSHOT}")


def cmd_railway() -> None:
    """Write the region's railway.json from the railway snapshot."""
    import json

    from .railway import build_railway

    cfg = load_config(CONFIG)
    out = build_railway(json.loads(RAILWAY_SNAPSHOT.read_text(encoding="utf-8")), cfg)
    RAILWAY_FILE.write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"line of {len(out['line']) // 2} points, {len(out['stations'])} stations written to {RAILWAY_FILE}")


def cmd_airfield() -> None:
    """Write the region's airfield.json (runways, taxiways, aprons, hangars) from the OpenStreetMap snapshot."""
    import json

    from .airfield import build_airfield
    from .osm import load_snapshot

    cfg = load_config(CONFIG)
    osm = next(Path(s.url) for s in load_sources(SOURCES) if s.kind == "osm")
    out = build_airfield(load_snapshot(osm), cfg)
    dest = OUT / "airfield.json"
    dest.write_text(json.dumps(out, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(out['runways'])} runways, {len(out['taxiways'])} taxiways, {len(out['aprons'])} aprons, {len(out['hangars'])} hangars written to {dest}")


COMMANDS = {"airfield": cmd_airfield, "refresh-railway": cmd_refresh_railway, "railway": cmd_railway, "refresh-places": cmd_refresh_places, "places": cmd_places, "refresh-osm": cmd_refresh_osm, "fetch": cmd_fetch, "build": cmd_build, "coverage": cmd_coverage}


def main(argv: list[str]) -> int:
    if len(argv) != 1 or argv[0] not in COMMANDS:
        print(f"usage: python -m ardudwy_pipeline {{{'|'.join(COMMANDS)}}}", file=sys.stderr)
        return 2
    COMMANDS[argv[0]]()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
