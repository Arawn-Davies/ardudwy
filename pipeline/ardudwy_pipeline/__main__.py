"""Command line: python -m ardudwy_pipeline fetch | build | coverage | refresh-osm"""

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
OUT = Path("public/world")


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
    build_world(cfg, DTM_VRT, TERRAIN50_VRT, sources, OUT, osm=osm, dsm=dsm)
    print(f"built {len(slice_tiles(cfg))} tiles into {OUT}")


def cmd_refresh_osm() -> None:
    """Rewrite the OpenStreetMap snapshot from the live map and re-record its checksum."""
    import datetime
    import hashlib

    from . import osm

    cfg = load_config(CONFIG)
    source = next(s for s in load_sources(SOURCES) if s.kind == "osm")
    coverage = osm.coverage_for(cfg)
    raw = osm.fetch_overpass(*osm.bbox_lonlat(coverage))
    snap = osm.refresh(Path(source.url), raw, datetime.date.today().isoformat(), coverage)
    sha = hashlib.sha256(Path(source.url).read_bytes()).hexdigest()
    osm.update_source_sha(SOURCES, source.name, sha)
    print(f"{len(snap['ways'])} ways written to {source.url}; checksum recorded")


COMMANDS = {"refresh-osm": cmd_refresh_osm, "fetch": cmd_fetch, "build": cmd_build, "coverage": cmd_coverage}


def main(argv: list[str]) -> int:
    if len(argv) != 1 or argv[0] not in COMMANDS:
        print(f"usage: python -m ardudwy_pipeline {{{'|'.join(COMMANDS)}}}", file=sys.stderr)
        return 2
    COMMANDS[argv[0]]()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
