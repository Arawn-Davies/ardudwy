"""Command line: python -m ardudwy_pipeline new-region ID --bounds E0 N0 E1 N1 [--origin E N] | [--region ID] fetch | build | coverage | refresh-osm | refresh-places | places | refresh-railway | railway | airfield | sectors

Each command works on one region pack (regions/<id>/: region.toml, sources.toml, osm/), gogledd-cymru unless
--region names another, and writes its world to public/regions/<id>/.
"""

import os
import re
import sys
from pathlib import Path

from .build import build_world
from .config import WorldConfig, load_config
from .ease import write_ease
from .fetch import build_vrt, fetch, load_sources, terrain50_members
from .grid import slice_tiles
from .terrain import tile_void_percent

CACHE = Path("data/cache")
REGIONS = Path("regions")
DEFAULT_REGION = "gogledd-cymru"
REGION_ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
PLACES_MARGIN = 3000  # metres round the detailed tiles to look for villages and hamlets


def world_out(region_id: str) -> Path:
    """Where a region's world is written (and the web game serves it from): public/regions/<id>/."""
    return Path("public/regions") / region_id


def load_region(region_id: str, root: Path = REGIONS) -> tuple[WorldConfig, Path]:
    """A region pack's world configuration and its folder."""
    if not REGION_ID.match(region_id):
        raise ValueError(f"{region_id!r} isn't a region id (lower-case letters, digits and dashes)")
    pack = root / region_id
    if not (pack / "region.toml").exists():
        raise ValueError(f"no region {region_id!r}: {pack / 'region.toml'} is missing")
    return load_config(pack / "region.toml"), pack


# the region the command works on (set by main)
REGION = DEFAULT_REGION


def _region() -> tuple[WorldConfig, Path]:
    return load_region(REGION)


def _sources() -> Path:
    return _region()[1] / "sources.toml"


def _vrt(kind: str) -> Path:
    """A region's mosaic of one kind of raster (beside the downloads it reads, which it names relative to itself)."""
    return CACHE / f"{REGION}.{kind}.vrt"


def _out() -> Path:
    return world_out(REGION)


def _snapshot(name: str) -> Path:
    return _region()[1] / "osm" / name


def cmd_fetch() -> None:
    cfg = _region()[0]
    dtm, terrain50, dsm = [], [], []
    for source in load_sources(_sources()):
        path = fetch(source, CACHE)
        print(f"ok {source.name}")
        if source.kind == "dtm":
            dtm.append(path)
        elif source.kind == "dsm":
            dsm.append(path)
        elif source.kind == "terrain50":
            terrain50.extend(terrain50_members(path, cfg))
    build_vrt("dtm", dtm, _vrt("dtm"))
    build_vrt("terrain50", terrain50, _vrt("terrain50"))
    if dsm:
        build_vrt("dsm", dsm, _vrt("dsm"))
    print(f"dtm files: {len(dtm)}, dsm files: {len(dsm)}, terrain50 grids: {len(terrain50)}")


def cmd_coverage() -> None:
    cfg = _region()[0]
    tiles = slice_tiles(cfg)
    total = 0.0
    print("tile      void %")
    for tx, tz in tiles:
        pct = tile_void_percent(tx, tz, cfg, _vrt("dtm"))
        total += pct
        print(f"{tx:>3}_{tz:<3}  {pct:6.1f}")
    print(f"overall   {total / len(tiles):6.1f}")


def cmd_build() -> None:
    cfg = _region()[0]
    sources = load_sources(_sources())
    osm = next((Path(s.url) for s in sources if s.kind == "osm"), None)
    dsm = _vrt("dsm") if any(s.kind == "dsm" for s in sources) else None
    write_ease(cfg, _vrt("dtm"), _vrt("terrain50"), world_out)
    build_world(cfg, _vrt("dtm"), _vrt("terrain50"), sources, _out(), osm=osm, dsm=dsm, cache=CACHE / "tiles")
    print(f"built {len(slice_tiles(cfg))} tiles into {_out()}")
    # and what's made from the same snapshot and origin, made again with them (carried over, they could be a
    # snapshot or an origin behind: old runways, track and place names)
    if osm is not None:
        cmd_places()
        cmd_airfield()
    cmd_railway()
    cmd_sectors()
    cmd_budgets()


def cmd_budgets() -> None:
    """Fail if any sector or tile file of the region's built world is over its size budget (budgets.py)."""
    from .budgets import over_budget

    over = over_budget(_out())
    for line in over:
        print(f"over budget: {line}")
    if over:
        raise SystemExit(f"{len(over)} file(s) over their size budgets")
    print(f"within budgets: {_out()}")


def cmd_sectors() -> None:
    """Cut the region's built world into sectors (sectors.py), listed in its manifest."""
    from .sectors import write_sectors

    print(f"{write_sectors(_out())} sectors written to {_out() / 'sectors'}")


def cmd_refresh_osm() -> None:
    """Rewrite the OpenStreetMap snapshot from the live map and re-record its checksum."""
    import datetime
    import hashlib

    from . import osm

    cfg = _region()[0]
    source = next(s for s in load_sources(_sources()) if s.kind == "osm")
    coverage = osm.coverage_for(cfg)
    # each detailed area asked for in turn (one box over them all would take in miles of hill and whole towns
    # the map doesn't reach), the answers merged
    # (each answer kept as it comes, in the cache: a refresh that stops part way resumes; cleared once written)
    keep = CACHE / "osm-pieces" / REGION
    extract = os.environ.get("ARDUDWY_OSM_EXTRACT")
    if extract:
        # read from local extracts (Geofabrik's; several, for a map over a border, with ":" between): the same
        # boxes, the same answer, in minutes not hours
        from .osm_extract import extract_timestamp, extracts_elements

        pbfs = [Path(p) for p in extract.split(":")]

        boxes = [(w, s, e, n) for s, w, n, e in (osm.bbox_lonlat(b) for b in osm.area_coverages(cfg))]
        raw = extracts_elements(pbfs, boxes)
        raw["osm3s"] = {"timestamp_osm_base": min(extract_timestamp(p) for p in pbfs)}
        keep.mkdir(parents=True, exist_ok=True)
    else:
        raw = osm.merge_responses(osm.fetch_areas(osm.area_coverages(cfg), keep))
    snap = osm.refresh(Path(source.url), raw, datetime.date.today().isoformat(), coverage)
    sha = hashlib.sha256(Path(source.url).read_bytes()).hexdigest()
    osm.update_source_sha(_sources(), source.name, sha)
    for f in keep.iterdir():
        f.unlink()
    keep.rmdir()
    print(f"{len(snap['ways'])} ways written to {source.url}; checksum recorded")




def cmd_refresh_places() -> None:
    """Rewrite the place-name snapshot from live OpenStreetMap."""
    import datetime
    import json
    import urllib.parse
    import urllib.request

    from . import osm
    from .places import lonlats_of, normalise_places, places_query

    cfg = _region()[0]
    raw = osm.overpass(places_query(*osm.bbox_lonlat(osm.coverage_for(cfg, PLACES_MARGIN))))  # (asked again on any failure)
    lonlats = lonlats_of(raw)  # (the nodes, and the middles of lakes, rivers and woods)
    table = dict(zip(lonlats, osm.lonlat_to_bng(lonlats)))
    snap = normalise_places(raw, lambda lon, lat: table[(lon, lat)], datetime.date.today().isoformat())
    _snapshot("osm-places.json").write_text(json.dumps(snap, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(snap['places'])} places written to {_snapshot("osm-places.json")}")


def cmd_places() -> None:
    """Write the region's places.json from the place-name and main snapshots."""
    import json

    from .osm import load_snapshot
    from .places import build_places

    cfg = _region()[0]
    osm_path = next(Path(s.url) for s in load_sources(_sources()) if s.kind == "osm")
    places = json.loads(_snapshot("osm-places.json").read_text(encoding="utf-8"))
    out = build_places(places, load_snapshot(osm_path), cfg)
    (_out() / "places.json").write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(out['places'])} places and {len(out['areas'])} areas written to {_out() / "places.json"}")




def cmd_refresh_railway() -> None:
    """Rewrite the railway snapshot from live OpenStreetMap."""
    import datetime
    import json
    import urllib.parse
    import urllib.request

    from . import osm
    from .railway import normalise_railway, railway_query

    cfg = _region()[0]
    raw = osm.overpass(railway_query(*osm.bbox_lonlat(osm.coverage_for(cfg, PLACES_MARGIN))))  # (asked again on any failure)
    lonlats = sorted(
        {(g["lon"], g["lat"]) for el in raw["elements"] for g in el.get("geometry", [])}
        | {(el["lon"], el["lat"]) for el in raw["elements"] if el.get("type") == "node"}
    )
    table = dict(zip(lonlats, osm.lonlat_to_bng(lonlats)))
    snap = normalise_railway(raw, lambda lon, lat: table[(lon, lat)], datetime.date.today().isoformat())
    _snapshot("osm-railway.json").write_text(json.dumps(snap, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(snap['rails'])} pieces of line, {len(snap['stations'])} stations written to {_snapshot("osm-railway.json")}")


def cmd_railway() -> None:
    """Write the region's railway.json from the railway snapshot."""
    import json

    from .railway import railway_from

    cfg = _region()[0]
    out = railway_from(_snapshot("osm-railway.json"), cfg)  # (none without a snapshot: a terrain-only region)
    (_out() / "railway.json").write_text(json.dumps(out, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"line of {len(out['line']) // 2} points, {len(out['stations'])} stations written to {_out() / "railway.json"}")


def cmd_airfield() -> None:
    """Write the region's airfield.json (runways, taxiways, aprons, hangars) from the OpenStreetMap snapshot."""
    import json

    from .airfield import build_airfield
    from .osm import load_snapshot

    cfg = _region()[0]
    osm = next(Path(s.url) for s in load_sources(_sources()) if s.kind == "osm")
    out = build_airfield(load_snapshot(osm), cfg)
    dest = _out() / "airfield.json"
    dest.write_text(json.dumps(out, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(out['runways'])} runways, {len(out['taxiways'])} taxiways, {len(out['aprons'])} aprons, {len(out['hangars'])} hangars written to {dest}")


COMMANDS = {"airfield": cmd_airfield, "sectors": cmd_sectors, "refresh-railway": cmd_refresh_railway, "railway": cmd_railway, "refresh-places": cmd_refresh_places, "places": cmd_places, "refresh-osm": cmd_refresh_osm, "fetch": cmd_fetch, "build": cmd_build, "budgets": cmd_budgets, "coverage": cmd_coverage}


def parse_args(argv: list[str]) -> tuple[str, str] | None:
    """(command, region id) from `[--region ID] COMMAND` (the option either side), or None if that's not it."""
    rest, region_id = list(argv), DEFAULT_REGION
    if "--region" in rest:
        k = rest.index("--region")
        if k + 1 >= len(rest):
            return None
        region_id = rest[k + 1]
        del rest[k : k + 2]
    if len(rest) != 1 or rest[0] not in COMMANDS:
        return None
    return rest[0], region_id


def _cached_checksum(suffix: str):
    """A LiDAR window's checksum, worked out by downloading it once into the cache under the name its source will
    have ("<wales|england>-<dtm|dsm>-1m-<suffix>"): `fetch` then finds it intact and doesn't download it again."""
    from .fetch import _pixels_sha256, _whole, download_window
    from .starter import EA_DSM, EA_DTM, WALES_DSM, WALES_DTM

    def checksum(url: str, window: tuple[int, int, int, int]) -> str:
        name = {WALES_DTM: "wales-dtm", WALES_DSM: "wales-dsm", EA_DTM: "england-dtm", EA_DSM: "england-dsm"}[url]
        dest = CACHE / f"{name}-1m-{suffix}.tif"
        CACHE.mkdir(parents=True, exist_ok=True)
        if dest.exists() and not _whole(dest):
            dest.unlink()  # (kept from a run that stopped, but not whole)
        if not dest.exists():
            download_window(url, window, dest)
        from osgeo import gdal

        return _pixels_sha256(gdal.Open(str(dest)))

    return checksum


def cmd_add_area(argv: list[str]) -> int:
    """`add-area --region ID NAME E0 N0 E1 N1 [--note TEXT]`: a detailed area added to the region (areas.py)."""
    from .areas import add_area

    note = ""
    if "--note" in argv:
        k = argv.index("--note")
        note = " ".join(argv[k + 1 : k + 2])
        argv = argv[:k] + argv[k + 2 :]
    region = DEFAULT_REGION
    if "--region" in argv:
        k = argv.index("--region")
        region = argv[k + 1]
        argv = argv[:k] + argv[k + 2 :]
    if len(argv) != 6:
        print("usage: python -m ardudwy_pipeline add-area --region ID NAME E0 N0 E1 N1 [--note TEXT]", file=sys.stderr)
        return 2
    name, box = argv[1], tuple(int(v) for v in argv[2:6])
    add_area(REGIONS / region, name, box, checksum=_cached_checksum(name), note=note)
    print(f"area {name} {box} added to {region}; next: refresh-osm, fetch, build (each --region {region})")
    return 0


def cmd_new_region(argv: list[str]) -> int:
    """`new-region ID --bounds E0 N0 E1 N1 [--origin E N]`: a new region pack under regions/ (starter.py)."""
    from .starter import new_region

    def numbers(flag: str, n: int) -> list[int] | None:
        if flag not in argv:
            return None
        k = argv.index(flag)
        return [int(v) for v in argv[k + 1 : k + 1 + n]] if len(argv) >= k + 1 + n else None

    bounds, origin = numbers("--bounds", 4), numbers("--origin", 2)
    if len(argv) < 2 or argv[1].startswith("--") or not bounds or len(bounds) != 4 or ("--origin" in argv and (not origin or len(origin) != 2)):
        print("usage: python -m ardudwy_pipeline new-region ID --bounds E0 N0 E1 N1 [--origin E N]", file=sys.stderr)
        return 2
    pack = new_region(argv[1], tuple(bounds), tuple(origin) if origin else None, REGIONS, checksum=_cached_checksum(argv[1]))
    print(f"{pack} written; next: refresh-osm, refresh-places, refresh-railway, fetch, build (each --region {argv[1]})")
    return 0


def main(argv: list[str]) -> int:
    global REGION
    if argv and argv[0] == "new-region":
        return cmd_new_region(argv)
    if argv and argv[0] == "add-area":
        return cmd_add_area(argv)
    parsed = parse_args(argv)
    if parsed is None:
        print(f"usage: python -m ardudwy_pipeline [--region ID] {{{'|'.join(COMMANDS)}}}", file=sys.stderr)
        return 2
    command, REGION = parsed
    load_region(REGION)  # (refused by name here if there's no such pack)
    COMMANDS[command]()
    return 0


# A failure that running again can't change (a mistake in the code or the data, a world over its budgets, a
# missing input) exits with this, and scripts/until-done.sh stops at once rather than running it again and again;
# a network or input/output failure (a dropped download, a busy disk) exits 1, worth trying again.
EXIT_FIXED = 3


def exit_status_of(error: BaseException) -> int:
    if isinstance(error, FileNotFoundError):
        return EXIT_FIXED
    if isinstance(error, OSError):  # (urllib's URLError, timeouts and dropped connections are OSErrors)
        return 1
    return EXIT_FIXED


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except SystemExit as e:
        if e.code is None or isinstance(e.code, int):
            raise
        print(e.code, file=sys.stderr)
        sys.exit(exit_status_of(e))
    except KeyboardInterrupt:
        sys.exit(130)
    except BaseException as e:  # noqa: BLE001 (every failure gets its status)
        import traceback

        traceback.print_exc()
        sys.exit(exit_status_of(e))
