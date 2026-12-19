"""Checks on the real repository files."""

import hashlib
from pathlib import Path

from ardudwy_pipeline.fetch import load_sources
from ardudwy_pipeline.osm import load_snapshot


def local_sources():
    return [s for s in load_sources(Path("regions/gogledd-cymru/sources.toml")) if "://" not in s.url]


def test_every_repository_source_exists_and_matches_its_checksum():
    assert local_sources(), "expected at least the OpenStreetMap snapshot"
    for s in local_sources():
        data = Path(s.url).read_bytes()
        assert hashlib.sha256(data).hexdigest() == s.sha256, s.name


def test_repository_sources_are_not_git_ignored():
    patterns = [ln.strip() for ln in Path(".gitignore").read_text().splitlines() if ln.strip()]
    for s in local_sources():
        for pattern in patterns:
            name = pattern.strip("/")
            unanchored = not pattern.startswith("/")
            assert not (unanchored and name in Path(s.url).parts[:-1]), (
                f".gitignore pattern {pattern!r} hides {s.url}"
            )


def test_osm_attribution_carries_the_licence_and_copyright_links():
    osm = [s for s in load_sources(Path("regions/gogledd-cymru/sources.toml")) if s.kind == "osm"][0]
    assert "openstreetmap.org/copyright" in osm.attribution
    assert "opendatacommons.org/licenses/odbl" in osm.attribution


def test_committed_snapshot_covers_the_tiles():
    # the committed snapshot against the real world.toml (not the tests' fixed Harlech config)
    from ardudwy_pipeline.config import load_config
    from ardudwy_pipeline.osm import coverage_for
    from ardudwy_pipeline.roads import build_roads

    world = load_config(Path("regions/gogledd-cymru/region.toml"))
    osm = [s for s in load_sources(Path("regions/gogledd-cymru/sources.toml")) if s.kind == "osm"][0]
    assert load_snapshot(Path(osm.url))["coverage_bng"] == list(coverage_for(world))
    assert len(build_roads(load_snapshot(Path(osm.url)), world)) > 500


def test_the_map_has_no_holes_between_its_detailed_areas():
    # ground no area covers but shut in by areas all round, or a narrow strip between two, shows as a pit or a
    # trench of coarse backdrop in the map (the Dwyryd's south bank between the Vale and the Rhinogydd, seen
    # from the air). The estuaries' water and sands
    # may be left out: they're named here.
    from ardudwy_pipeline.config import load_config

    left_out = [
        (256800, 335300, 259300, 336800),  # Traeth Bach: the estuary's sands, between Morfa Harlech and Portmeirion
        (262900, 314800, 267000, 317500),  # the Mawddach estuary, east of Barmouth Bridge
    ]
    areas = [a for a in load_config(Path("regions/gogledd-cymru/region.toml")).areas if a[0] < 280000]  # (the coast's, not Bala's island)
    inside = lambda boxes, e, n: any(a[0] <= e < a[2] and a[1] <= n < a[3] for a in boxes)
    step = 100
    e0, n0 = min(a[0] for a in areas) - step, min(a[1] for a in areas) - step
    cols, rows = (max(a[2] for a in areas) + step - e0) // step, (max(a[3] for a in areas) + step - n0) // step
    open_ = {(i, j) for i in range(cols) for j in range(rows) if not inside(areas, e0 + i * step + step / 2, n0 + j * step + step / 2)}
    # (the outside: every uncovered cell reachable from the edge of the box round the map)
    seen, todo = set(), [c for c in open_ if c[0] in (0, cols - 1) or c[1] in (0, rows - 1)]
    seen.update(todo)
    while todo:
        i, j = todo.pop()
        for c in ((i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)):
            if c in open_ and c not in seen:
                seen.add(c)
                todo.append(c)
    holes = sorted((e0 + i * step, n0 + j * step) for i, j in open_ - seen)
    # (and a strip under a kilometre wide left between two areas, open at its end: a trench through the map)
    for i, j in seen:
        ce, cn = e0 + i * step + step / 2, n0 + j * step + step / 2
        near = lambda de, dn: any(inside(areas, ce + de * d, cn + dn * d) for d in range(step, 1001, step))
        if (near(-1, 0) and near(1, 0)) or (near(0, -1) and near(0, 1)):
            holes.append((ce - step / 2, cn - step / 2))
    holes = [h for h in holes if not inside(left_out, h[0] + step / 2, h[1] + step / 2)]
    assert holes == [], f"{len(holes)} 100 m cells shut in by the areas, uncovered: {sorted(holes)[:10]}"
