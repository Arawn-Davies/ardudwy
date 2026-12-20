"""The starter kit: a new region pack (regions/<id>/) from national data alone.

`new-region <id> --bounds E0 N0 E1 N1 [--origin E N]` writes the pack's region.toml (its box as one detailed area),
sources.toml (the Welsh Government's 1 m LiDAR read as windows of the box, OS Terrain 50, and an OpenStreetMap
snapshot that `refresh-osm --region <id>` fills) and index.ts (the game's side: the region, with nothing of its own
yet). Hand work then improves it.
"""

import json
import math
import re
from pathlib import Path
from typing import Callable

from .fetch import window_sha256

REGION_ID = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
WALES_DTM = "https://dmwproductionblob.blob.core.windows.net/cogs/lidar/wales_dtm_32bit_cog.tif"
WALES_DSM = "https://dmwproductionblob.blob.core.windows.net/cogs/lidar/wales_dsm_32bit_cog.tif"
# a box ending west of this (British National Grid easting) is Wales's (its LiDAR, DataMapWales'), one starting east
# of it England's (the Environment Agency's); the border runs about E 320000 to 340000, and a box across this line
# is refused (neither's LiDAR covers it all)
WALES_EAST = 340000
# England's 1 m LiDAR: the Environment Agency's WCS, the terrain and the surface's first return (fetch.py: "wcs:")
EA_DTM = "wcs:https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wcs#13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m"
EA_DSM = "wcs:https://environment.data.gov.uk/spatialdata/lidar-composite-digital-surface-model-first-return-dsm-1m/wcs#df4e3ec3-315e-48aa-aaaf-b5ae74d7b2bb__Lidar_Composite_Elevation_FZ_DSM_1m"
EA_LIDAR_ATTRIBUTION = "Contains public sector information licensed under the Open Government Licence v3.0 (Environment Agency 1 m LiDAR Composite)."
WALES_LIDAR_ATTRIBUTION = "Contains public sector information licensed under the Open Government Licence v3.0 (Welsh Government 1 m LiDAR, DataMapWales)."
TERRAIN50 = {
    "url": "https://api.os.uk/downloads/v1/products/Terrain50/downloads?area=GB&format=ASCII+Grid+and+GML+%28Grid%29&redirect",
    "sha256": "d03e91d3adcf5927b2f2e2ef0d7b6ccf18a2e63728d6ebef83c6c9aa2a3c64a7",
    "attribution": "Contains OS data © Crown copyright and database right 2026.",
}
OSM_ATTRIBUTION = "Map data © OpenStreetMap contributors (openstreetmap.org/copyright), under the Open Database Licence (opendatacommons.org/licenses/odbl/1-0)."


def _toml(value) -> str:
    return json.dumps(value, ensure_ascii=False)


def new_region(
    region_id: str,
    bounds: tuple[int, int, int, int],
    origin: tuple[int, int] | None,
    root: Path,
    checksum: Callable[[str, tuple[int, int, int, int]], str] = window_sha256,
) -> Path:
    """Write a new region pack for the box `bounds` (E0, N0, E1, N1) under `root`; its folder."""
    if not REGION_ID.match(region_id):
        raise ValueError(f"{region_id!r} isn't a region id (lower-case letters, digits and dashes)")
    e0, n0, e1, n1 = bounds
    if not (e0 < e1 and n0 < n1):
        raise ValueError(f"bounds {bounds} aren't a box (E0 < E1, N0 < N1)")
    if e1 > WALES_EAST and e0 < WALES_EAST:
        raise ValueError(f"the box (E {e0} to {e1}) runs across the border's line at E {WALES_EAST}: Wales's LiDAR or England's, not both")
    england = e0 >= WALES_EAST
    dtm, dsm = (EA_DTM, EA_DSM) if england else (WALES_DTM, WALES_DSM)
    lidar_attribution = EA_LIDAR_ATTRIBUTION if england else WALES_LIDAR_ATTRIBUTION
    lidar = "england" if england else "wales"
    pack = root / region_id
    if pack.exists():
        raise FileExistsError(f"{pack} already exists: a pack is never overwritten")
    # (the box's middle, to the 100 m below: positions stay small, so precise, round it)
    oe, on = origin if origin else (math.floor((e0 + e1) / 200) * 100, math.floor((n0 + n1) / 200) * 100)
    # where a new game starts: the box's middle, in world metres (x east of the origin, z south of it)
    sx, sz = round((e0 + e1) / 2 - oe), round(on - (n0 + n1) / 2)
    osm_snapshot = f"{root}/{region_id}/osm/osm.json"
    name = region_id.replace("-", " ").title()

    # (the checksums first, the slow part: if they fail, nothing is written)
    window = [e0, n0, e1, n1]
    sources = [
        {"name": f"{lidar}-dtm-1m-{region_id}", "kind": "dtm", "url": dtm, "window": window, "sha256": checksum(dtm, tuple(window)), "licence": "OGL-UK-3.0", "attribution": lidar_attribution},
        {"name": "terrain50", "kind": "terrain50", "url": TERRAIN50["url"], "sha256": TERRAIN50["sha256"], "licence": "OGL-UK-3.0", "attribution": TERRAIN50["attribution"]},
        {"name": f"{lidar}-dsm-1m-{region_id}", "kind": "dsm", "url": dsm, "window": window, "sha256": checksum(dsm, tuple(window)), "licence": "OGL-UK-3.0", "attribution": lidar_attribution},
        # (recorded by `refresh-osm --region <id>`, which writes the snapshot)
        {"name": f"osm-{region_id}", "kind": "osm", "url": osm_snapshot, "sha256": "", "licence": "ODbL-1.0", "attribution": OSM_ATTRIBUTION},
    ]
    (pack / "osm").mkdir(parents=True)
    (pack / "region.toml").write_text(
        f"""# {name}: made by the starter kit (pipeline new-region), from national data alone.
origin_e = {oe}
origin_n = {on}
tile_size = 256
bounds_e = [{e0}, {e1}]
bounds_n = [{n0}, {n1}]
backdrop_spacing = 100
backdrop_samples = 801
areas = [
  [{e0}, {n0}, {e1}, {n1}],
]

[region]
id = {_toml(region_id)}
name_en = {_toml(name)}
languages = ["en"]
sea_level = 0.0
""",
        encoding="utf-8",
    )
    lines = ["# Every dataset this region's pipeline reads (see docs/data-sources.md).", ""]
    for s in sources:
        lines.append("[[source]]")
        for k, v in s.items():
            lines.append(f"{k} = {_toml(v)}")
        lines.append("")
    (pack / "sources.toml").write_text("\n".join(lines), encoding="utf-8")
    var = re.sub(r"-(\w)", lambda m: m.group(1).upper(), region_id)
    (pack / "index.ts").write_text(
        f"""import {{ REGION_API, type Region }} from "../../src/region/api";

/** {name}: made by the starter kit, from national data alone (no content of its own yet). */
export const {var}: Region = {{
  api: REGION_API,
  id: "{region_id}",
  names: {{ en: "{name}" }},
  languages: ["en"],
  worldPath: "regions/{region_id}/",
  seaLevel: 0,
  bridgeDatum: 0,
  start: {{ x: {sx}, z: {sz}, y: 120, yaw: 0, pitch: -0.2 }},
}};
""",
        encoding="utf-8",
    )
    return pack
