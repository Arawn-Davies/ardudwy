"""Whether the code as it is makes the same tiles as the code that made those kept: some hundreds, spread over a region,
made again and compared byte for byte with the kept ones. If every one's the same, the lines to put in tilecache.py's
SAME are written out, so an edit that changes no tile doesn't have a county's built again.

    docker compose run --rm pipeline python scripts/same-tiles.py REGION [HOW MANY] [height=KEY cover=KEY]

The kept tiles' code keys are those of the region's last build (data/cache/tiles/code.json), or as given."""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, "pipeline")
import numpy as np  # noqa: E402

from ardudwy_pipeline import build, tilecache  # noqa: E402
from ardudwy_pipeline.config import load_config  # noqa: E402
from ardudwy_pipeline.fetch import load_sources  # noqa: E402
from ardudwy_pipeline.osm import load_snapshot  # noqa: E402

region = sys.argv[1]
many = int(next((a for a in sys.argv[2:] if a.isdigit()), 400))
root, cache = Path("regions") / region, Path("data/cache")
was = json.loads((cache / "tiles/code.json").read_text()).get(region, {}) if (cache / "tiles/code.json").exists() else {}
was.update(a.split("=") for a in sys.argv[2:] if "=" in a)
cfg, sources = load_config(root / "region.toml"), load_sources(root / "sources.toml")
dtm, terrain50 = cache / f"{region}.dtm.vrt", cache / f"{region}.terrain50.vrt"
water = json.loads((Path("public/regions") / region / "water.json").read_text())["water"]
carve = build.carved(water, cfg)
areas = build.prepare_areas(load_snapshot(next(Path(s.url) for s in sources if s.kind == "osm"))["ways"])
c = dict(cfg=cfg, dtm=dtm, terrain50=terrain50, areas=areas, area_index=build.area_index(areas, cfg))
index = build._carve_index(carve, cfg)
every = build.slice_tiles(cfg)
same = {"height": 0, "cover": 0}
other, missing, took = [], 0, 0.0
now = dict(tilecache.CODE_KEYS)
for tx, tz in every[:: max(1, len(every) // many)]:
    here = build._carve_on_tile(tx, tz, cfg, carve, index)
    tilecache.CODE_KEYS.update(was)
    height_key = build.height_key_of(tx, tz, cfg, sources, here, dtm)
    cover_key = tilecache.key("cover", height_key, build.areas_on_tile(areas, tx, tz, cfg, c["area_index"]))
    tilecache.CODE_KEYS.update(now)
    kept = [tilecache.TileCache(cache / "tiles").get(k) for k in (height_key, cover_key)]
    if None in kept:
        missing += 1
        continue
    start = time.monotonic()
    heights = np.ascontiguousarray(build._heights_of(tx, tz, c, here), dtype="<u2")
    cover = build._cover_of(tx, tz, c, heights)
    took += time.monotonic() - start
    for kind, made, k in (("height", heights.tobytes(), kept[0]), ("cover", cover, kept[1])):
        if made == k:
            same[kind] += 1
        else:
            other.append((kind, tx, tz))
print(f"{same} the same, {len(other)} different {other[:6]}, {missing} not kept; {1000 * took / max(1, sum(same.values()) / 2):.0f} ms a tile")
if not other and same["height"]:
    print("SAME:", {k: {tilecache._fingerprint(k, tilecache.PACKAGE): was[k]} for k in ("height", "cover") if k in was})
sys.exit(1 if other else 0)
