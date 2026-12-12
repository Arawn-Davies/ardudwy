"""Command line: python -m ardudwy_pipeline fetch | coverage"""

import sys
from pathlib import Path

from .config import load_config
from .fetch import build_vrt, fetch, load_sources, terrain50_members
from .grid import slice_tiles
from .terrain import tile_void_percent

CONFIG = Path("world.toml")
SOURCES = Path("pipeline/sources.toml")
CACHE = Path("data/cache")
DTM_VRT = CACHE / "dtm.vrt"
TERRAIN50_VRT = CACHE / "terrain50.vrt"


def cmd_fetch() -> None:
    cfg = load_config(CONFIG)
    dtm, terrain50 = [], []
    for source in load_sources(SOURCES):
        path = fetch(source, CACHE)
        print(f"ok {source.name}")
        if source.kind == "dtm":
            dtm.append(path)
        elif source.kind == "terrain50":
            terrain50.extend(terrain50_members(path, cfg))
    build_vrt("dtm", dtm, DTM_VRT)
    build_vrt("terrain50", terrain50, TERRAIN50_VRT)
    print(f"dtm files: {len(dtm)}, terrain50 grids: {len(terrain50)}")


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


COMMANDS = {"fetch": cmd_fetch, "coverage": cmd_coverage}


def main(argv: list[str]) -> int:
    if len(argv) != 1 or argv[0] not in COMMANDS:
        print(f"usage: python -m ardudwy_pipeline {{{'|'.join(COMMANDS)}}}", file=sys.stderr)
        return 2
    COMMANDS[argv[0]]()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
