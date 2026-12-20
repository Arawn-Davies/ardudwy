"""A detailed area added to a region (pipeline add-area): its box in the region's areas and bounds, and its 1 m LiDAR
(Wales's or England's, as the starter kit gives them) in its sources, with their checksums."""

import re
from collections.abc import Callable
from pathlib import Path

from .fetch import window_sha256
from .starter import EA_DSM, EA_DTM, EA_LIDAR_ATTRIBUTION, WALES_DSM, WALES_DTM, WALES_EAST, WALES_LIDAR_ATTRIBUTION, _toml

AREA_NAME = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def add_area(
    pack: Path,
    name: str,
    box: tuple[int, int, int, int],
    checksum: Callable[[str, tuple[int, int, int, int]], str] = window_sha256,
    note: str = "",
) -> None:
    """Add `box` (E0, N0, E1, N1) to the region in `pack` as the detailed area `name`. The checksums are worked out
    first (the slow part, downloading the windows): if they fail, nothing is written."""
    if not AREA_NAME.match(name):
        raise ValueError(f"{name!r} isn't an area name (lower-case letters, digits and dashes)")
    e0, n0, e1, n1 = box
    if not (e0 < e1 and n0 < n1):
        raise ValueError(f"{box} isn't a box (E0 < E1, N0 < N1)")
    if e0 < WALES_EAST < e1:
        raise ValueError(f"the box (E {e0} to {e1}) runs across the border's line at E {WALES_EAST}")
    region_toml, sources_toml = pack / "region.toml", pack / "sources.toml"
    region_text, sources_text = region_toml.read_text(encoding="utf-8"), sources_toml.read_text(encoding="utf-8")
    lidar = "england" if e0 >= WALES_EAST else "wales"
    if f'name = "{lidar}-dtm-1m-{name}"' in sources_text:
        raise ValueError(f"an area {name!r} is already in {pack.name}")
    dtm, dsm = (EA_DTM, EA_DSM) if lidar == "england" else (WALES_DTM, WALES_DSM)
    attribution = EA_LIDAR_ATTRIBUTION if lidar == "england" else WALES_LIDAR_ATTRIBUTION
    window = [e0, n0, e1, n1]
    sha_dtm, sha_dsm = checksum(dtm, tuple(window)), checksum(dsm, tuple(window))

    # the area, before the areas' closing bracket; the bounds widened to take it in
    m = re.search(r"^areas = \[\n(.*?)^\]", region_text, re.M | re.S)
    if not m:
        raise ValueError(f"{region_toml} has no areas = [ ... ] list")
    line = f"  [{e0}, {n0}, {e1}, {n1}],  # {name}{': ' + note if note else ''}\n"
    region_text = region_text[: m.end(1)] + line + region_text[m.end(1) :]

    def widen(key: str, lo: int, hi: int) -> None:
        nonlocal region_text
        b = re.search(rf"^{key} = \[(-?\d+), (-?\d+)\]", region_text, re.M)
        if not b:
            raise ValueError(f"{region_toml} has no {key}")
        a0, a1 = int(b.group(1)), int(b.group(2))
        region_text = region_text[: b.start()] + f"{key} = [{min(a0, lo)}, {max(a1, hi)}]" + region_text[b.end() :]

    widen("bounds_e", e0, e1)
    widen("bounds_n", n0, n1)
    lines = [] if sources_text.endswith("\n\n") else [""]
    for kind, url, sha in (("dtm", dtm, sha_dtm), ("dsm", dsm, sha_dsm)):
        lines.append("[[source]]")
        for k, v in (("name", f"{lidar}-{kind}-1m-{name}"), ("kind", kind), ("url", url), ("window", window), ("sha256", sha), ("licence", "OGL-UK-3.0"), ("attribution", attribution)):
            lines.append(f"{k} = {_toml(v)}")
        lines.append("")
    # (both written whole, then named: never one changed and not the other on the way)
    for path, text in ((region_toml, region_text), (sources_toml, sources_text.rstrip("\n") + "\n" + "\n".join(lines))):
        tmp = path.with_name(path.name + ".part")
        tmp.write_text(text, encoding="utf-8")
        tmp.replace(path)
