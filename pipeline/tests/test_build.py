import hashlib
import json

import numpy as np
import pytest

from ardudwy_pipeline.build import build_world
from ardudwy_pipeline.config import WorldConfig
from ardudwy_pipeline.fetch import Source
from fixtures import write_geotiff

SMALL = WorldConfig(
    origin_e=258100,
    origin_n=331250,
    tile_size=256,
    bounds_e=(257900, 258300),
    bounds_n=(331050, 331450),
    backdrop_spacing=50,
    backdrop_samples=5,
)
SOURCES = [
    Source("a", "u", "s", "OGL-UK-3.0", "Attribution A", "dtm"),
    Source("b", "u", "s", "OGL-UK-3.0", "Attribution B", "terrain50"),
    Source("c", "u", "s", "OGL-UK-3.0", "Attribution A", "dtm"),
]


@pytest.fixture
def rasters(tmp_path):
    cols = rows = 700
    e_centres = 257750 + np.arange(cols) + 0.5
    n_centres = 331600 - np.arange(rows) - 0.5
    data = 0.1 * (e_centres - 258100)[None, :] + 0.05 * (331250 - n_centres)[:, None]
    dtm = write_geotiff(tmp_path / "dtm.tif", 257750, 331600, 1.0, data)
    t50 = write_geotiff(tmp_path / "t50.tif", 257700, 331650, 50.0, np.full((16, 16), 7.0))
    return dtm, t50


@pytest.fixture
def out(tmp_path, rasters):
    dest = tmp_path / "world"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest)
    return dest


def hashes(root):
    return {
        str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(root.rglob("*"))
        if p.is_file()
    }


def test_build_writes_every_tile_and_backdrop(out):
    tiles = sorted(p.parent.name for p in out.glob("tiles/*/height.bin"))
    assert tiles == ["-1_-1", "-1_0", "0_-1", "0_0"]
    assert all(p.stat().st_size == 257 * 257 * 2 for p in out.glob("tiles/*/height.bin"))
    assert (out / "backdrop/height.bin").stat().st_size == 5 * 5 * 2


def test_manifest_matches_format(out):
    m = json.loads((out / "manifest.json").read_text())
    assert m["version"] == 1 and m["tileSize"] == 256 and m["samples"] == 257
    assert m["height"] == {"offset": -100, "scale": 0.02}
    assert m["origin"] == {"e": 258100, "n": 331250}
    assert m["backdrop"] == {"file": "backdrop/height.bin", "samples": 5, "spacing": 50}
    assert m["tiles"][0] == {"file": "tiles/-1_-1/height.bin", "tx": -1, "tz": -1}
    assert [(t["tx"], t["tz"]) for t in m["tiles"]] == [(-1, -1), (0, -1), (-1, 0), (0, 0)]


def test_manifest_text_is_sorted_and_newline_terminated(out):
    text = (out / "manifest.json").read_text()
    assert text == json.dumps(json.loads(text), indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def test_attribution_is_deduplicated_in_source_order(out):
    m = json.loads((out / "manifest.json").read_text())
    assert m["attribution"] == ["Attribution A", "Attribution B"]


def test_files_are_little_endian(out):
    raw = (out / "tiles/0_0/height.bin").read_bytes()
    assert int.from_bytes(raw[:2], "little") == 5000
    assert int.from_bytes(raw[2 * 200 : 2 * 200 + 2], "little") == 6000


def test_build_is_deterministic(tmp_path, rasters):
    a, b = tmp_path / "a", tmp_path / "b"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, a)
    build_world(SMALL, rasters[0], rasters[1], SOURCES, b)
    assert hashes(a) == hashes(b) and len(hashes(a)) == 6


def test_build_clears_stale_output(tmp_path, rasters):
    dest = tmp_path / "world"
    stale = dest / "tiles/9_9/height.bin"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"old")
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest)
    assert not stale.exists()


def test_all_shared_edges_agree(out):
    def tile(tx, tz):
        raw = (out / f"tiles/{tx}_{tz}/height.bin").read_bytes()
        return np.frombuffer(raw, dtype="<u2").reshape(257, 257)

    assert (tile(-1, -1)[:, 256] == tile(0, -1)[:, 0]).all()
    assert (tile(-1, 0)[:, 256] == tile(0, 0)[:, 0]).all()
    assert (tile(-1, -1)[256, :] == tile(-1, 0)[0, :]).all()
    assert (tile(0, -1)[256, :] == tile(0, 0)[0, :]).all()
    assert tile(0, 0)[0, 0] != tile(0, 0)[256, 256]


def test_build_with_missing_input_keeps_the_existing_world(tmp_path, rasters):
    dest = tmp_path / "world"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest)
    before = hashes(dest)
    with pytest.raises(FileNotFoundError, match="missing.vrt"):
        build_world(SMALL, tmp_path / "missing.vrt", rasters[1], SOURCES, dest)
    assert hashes(dest) == before


def test_build_that_fails_part_way_keeps_the_existing_world(tmp_path, rasters):
    dest = tmp_path / "world"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest)
    before = hashes(dest)
    bad = tmp_path / "bad.tif"
    bad.write_bytes(b"not a raster")
    with pytest.raises(Exception):
        build_world(SMALL, bad, rasters[1], SOURCES, dest)
    assert hashes(dest) == before
    assert [p.name for p in tmp_path.iterdir() if p.name.startswith("world")] == ["world"]
