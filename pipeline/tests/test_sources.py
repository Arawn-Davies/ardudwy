"""Checks on the real repository files."""

import hashlib
from pathlib import Path

from ardudwy_pipeline.fetch import load_sources
from ardudwy_pipeline.osm import load_snapshot


def local_sources():
    return [s for s in load_sources(Path("pipeline/sources.toml")) if "://" not in s.url]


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
    osm = [s for s in load_sources(Path("pipeline/sources.toml")) if s.kind == "osm"][0]
    assert "openstreetmap.org/copyright" in osm.attribution
    assert "opendatacommons.org/licenses/odbl" in osm.attribution


def test_committed_snapshot_covers_the_tiles():
    # the committed snapshot against the real world.toml (not the tests' fixed Harlech config)
    from ardudwy_pipeline.config import load_config
    from ardudwy_pipeline.osm import coverage_for
    from ardudwy_pipeline.roads import build_roads

    world = load_config(Path("world.toml"))
    osm = [s for s in load_sources(Path("pipeline/sources.toml")) if s.kind == "osm"][0]
    assert load_snapshot(Path(osm.url))["coverage_bng"] == list(coverage_for(world))
    assert len(build_roads(load_snapshot(Path(osm.url)), world)) > 500
