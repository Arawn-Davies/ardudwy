import hashlib
import json

import numpy as np
import pytest

from ardudwy_pipeline.build import build_world
from ardudwy_pipeline.landcover import CLASSES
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
    assert hashes(a) == hashes(b) and len(hashes(a)) == 7  # with coarse.bin


def test_build_clears_stale_output(tmp_path, rasters):
    dest = tmp_path / "world"
    stale = dest / "tiles/9_9/height.bin"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"old")
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest)
    assert not stale.exists()


def test_build_keeps_what_the_other_stages_wrote(tmp_path, rasters):
    # places, the railway and the airfield are written by their own stages: a rebuild mustn't lose them
    dest = tmp_path / "world"
    dest.mkdir()
    for name in ("places.json", "railway.json", "airfield.json"):
        (dest / name).write_text('{"kept": true}')
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest)
    for name in ("places.json", "railway.json", "airfield.json"):
        assert (dest / name).read_text() == '{"kept": true}'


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


@pytest.fixture
def extras(tmp_path):
    import json as _json

    snap = {
        "crs": "EPSG:27700",
        "ways": [
            {"id": 9, "tags": {"highway": "residential", "name": "Stryd Fawr"},
             "points": [[258100, 331250], [258150, 331250]]},
            {"id": 11, "tags": {"barrier": "wall"}, "points": [[258110, 331200], [258160, 331200]]},
            {"id": 8, "tags": {"landuse": "farmland"},
             "points": [[257950, 331300], [258250, 331300], [258250, 331100], [257950, 331100], [257950, 331300]]},
            {"id": 7, "tags": {"natural": "wood"},
             "points": [[258000, 331150], [258060, 331150], [258060, 331210], [258000, 331210], [258000, 331150]]},
            {"id": 6, "tags": {"natural": "water"},
             "points": [[258060, 331290], [258070, 331290], [258070, 331300], [258060, 331300], [258060, 331290]]},
            {"id": 5, "tags": {"building": "house"},
             "points": [[258140, 331290], [258150, 331290], [258150, 331300], [258140, 331300], [258140, 331290]]},
            {"id": 3, "tags": {"historic": "castle", "name:cy": "Castell Harlech"},
             "points": [[258090, 331240], [258110, 331240], [258110, 331260], [258090, 331260], [258090, 331240]]},
        ],
    }  # fmt: skip
    osm = tmp_path / "osm.json"
    osm.write_text(_json.dumps(snap))
    cols = rows = 700
    e_centres = 257750 + np.arange(cols) + 0.5
    n_centres = 331600 - np.arange(rows) - 0.5
    surface = 0.1 * (e_centres - 258100)[None, :] + 0.05 * (331250 - n_centres)[:, None]
    surface[345:355, 345:355] += 12.0  # masonry E 258095-258105, N 331245-331255
    dsm = write_geotiff(tmp_path / "dsm.tif", 257750, 331600, 1.0, surface)
    return osm, dsm


def test_build_writes_roads_and_castle_when_given_osm_and_dsm(tmp_path, rasters, extras):
    dest = tmp_path / "world"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest, osm=extras[0], dsm=extras[1])
    m = json.loads((dest / "manifest.json").read_text())
    assert m["roads"] == {"file": "roads.json"}
    roads = json.loads((dest / "roads.json").read_text())["roads"]
    assert roads[0]["id"] == "9:0" and roads[0]["points"] == [0.0, 0.0, 50.0, 0.0]
    doc = json.loads((dest / "roads.json").read_text())
    assert "opendatacommons.org/licenses/odbl" in doc["licence"]
    assert "openstreetmap.org/copyright" in doc["source"]
    assert m["barriers"] == {"file": "barriers.json"}
    bars = json.loads((dest / "barriers.json").read_text())
    assert [b["id"] for b in bars["barriers"]] == ["11:0"] and "opendatacommons" in bars["licence"]
    assert m["cover"] == {"classes": list(CLASSES), "samples": 129, "step": 2}
    tile = next(t for t in m["tiles"] if (t["tx"], t["tz"]) == (0, 0))
    assert tile["cover"] == "tiles/0_0/cover.bin"
    cover = np.frombuffer((dest / tile["cover"]).read_bytes(), dtype=np.uint8).reshape(129, 129)
    assert cover[10, 10] == CLASSES.index("field")  # x 20, z 20 is inside the farmland
    veg = m["vegetation"]
    assert veg["trees"]["file"] == "vegetation/trees.bin" and veg["bushes"]["count"] == 0
    assert (dest / veg["trees"]["file"]).stat().st_size == veg["trees"]["count"] * 12
    assert 80 <= veg["trees"]["count"] <= 200  # a 60 x 60 m wood, one tree per 5 x 5 m
    assert m["water"] == {"file": "water.json"}
    wdoc = json.loads((dest / "water.json").read_text())
    assert [w["id"] for w in wdoc["water"]] == [6] and "opendatacommons" in wdoc["licence"]
    assert m["buildings"] == {"file": "buildings.json"}
    bdoc = json.loads((dest / "buildings.json").read_text())
    assert [b["id"] for b in bdoc["buildings"]] == [5]
    assert bdoc["buildings"][0]["points"] == [40.0, -40.0, 50.0, -40.0, 50.0, -50.0, 40.0, -50.0]
    assert "opendatacommons.org/licenses/odbl" in bdoc["licence"]
    assert "openstreetmap.org/copyright" in bdoc["source"]
    s = m["structures"][0]
    assert s == {"cell": 1, "cols": 32, "file": "structures/castle.bin", "name": "Castell Harlech",
                 "rows": 32, "x": -16, "z": -16}  # fmt: skip
    raw = np.frombuffer((dest / s["file"]).read_bytes(), dtype="<u2").reshape(32, 32)
    assert int((raw > 0).sum()) == 100


def test_build_with_roads_and_castle_is_deterministic(tmp_path, rasters, extras):
    a, b = tmp_path / "a", tmp_path / "b"
    for d in (a, b):
        build_world(SMALL, rasters[0], rasters[1], SOURCES, d, osm=extras[0], dsm=extras[1])
    assert hashes(a) == hashes(b)
    assert len(hashes(a)) == 19  # with coarse.bin and coarse_cover.bin


def test_the_coarse_level_has_its_land_cover_every_8_m(tmp_path, rasters, extras):
    dest = tmp_path / "w"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest, osm=extras[0], dsm=extras[1])
    m = json.loads((dest / "manifest.json").read_text())
    assert m["coarse"]["cover"] == {"file": "coarse_cover.bin", "samples": 33}
    coarse = np.frombuffer((dest / "coarse_cover.bin").read_bytes(), np.uint8).reshape(len(m["tiles"]), 33, 33)
    for k, t in enumerate(m["tiles"]):
        full = np.frombuffer((dest / t["cover"]).read_bytes(), np.uint8).reshape(129, 129)
        assert (coarse[k] == full[::4, ::4]).all()


def test_build_without_osm_has_no_roads_or_structures(out):
    m = json.loads((out / "manifest.json").read_text())
    assert "roads" not in m and "structures" not in m and "buildings" not in m and "water" not in m and "vegetation" not in m and "cover" not in m and "barriers" not in m
    assert all("cover" not in t for t in m["tiles"])


def test_every_tile_also_goes_into_one_coarse_file_on_a_4_m_grid(out):
    m = json.loads((out / "manifest.json").read_text())
    assert m["coarse"] == {"file": "coarse.bin", "samples": 65, "stride": 4}
    coarse = np.frombuffer((out / "coarse.bin").read_bytes(), dtype="<u2").reshape(len(m["tiles"]), 65, 65)
    for k, t in enumerate(m["tiles"]):
        full = np.frombuffer((out / t["file"]).read_bytes(), dtype="<u2").reshape(257, 257)
        assert (coarse[k] == full[::4, ::4]).all()


def test_cached_rebuild_is_identical_and_builds_nothing(tmp_path, rasters, extras, capsys):
    cache = tmp_path / "cache"
    a, b, c = tmp_path / "a", tmp_path / "b", tmp_path / "c"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, a, osm=extras[0], dsm=extras[1])
    build_world(SMALL, rasters[0], rasters[1], SOURCES, b, osm=extras[0], dsm=extras[1], cache=cache)
    assert "0 from the cache" in capsys.readouterr().out
    build_world(SMALL, rasters[0], rasters[1], SOURCES, c, osm=extras[0], dsm=extras[1], cache=cache)
    assert " 0 built" in capsys.readouterr().out
    assert hashes(a) == hashes(b) == hashes(c)


def test_the_buildings_are_kept_for_the_same_map_and_lidar(tmp_path, rasters, extras, monkeypatch):
    # (an hour for the six counties, made again on every run that failed after them, and for a road moved anywhere)
    from dataclasses import replace

    from ardudwy_pipeline import buildings

    monkeypatch.setenv("ARDUDWY_WORKERS", "1")
    made = []
    real = buildings._one_building
    monkeypatch.setattr(buildings, "_one_building", lambda w, c: made.append(w["id"]) or real(w, c))
    sources = [*SOURCES, Source("d", "u", "s", "OGL-UK-3.0", "Attribution A", "dsm")]

    def world(name, sources, cfg=SMALL):
        made.clear()
        build_world(cfg, rasters[0], rasters[1], sources, tmp_path / name, osm=extras[0], dsm=extras[1], cache=tmp_path / "cache")
        return len(made)

    assert world("a", sources) > 0
    assert world("b", sources) == 0
    assert hashes(tmp_path / "a") == hashes(tmp_path / "b")
    assert world("c", [*sources[:-1], replace(sources[-1], sha256="s2")]) > 0  # (other LiDAR)
    extras[0].write_text(extras[0].read_text() + "\n")
    assert world("e", sources) == 0  # (the map's file written again, nothing on it moved)


def test_a_changed_raster_rebuilds_its_tiles(tmp_path, rasters, capsys):
    cache = tmp_path / "cache"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, tmp_path / "a", cache=cache)
    capsys.readouterr()
    changed = [Source("a", "u", "s2", "OGL-UK-3.0", "Attribution A", "dtm"), *SOURCES[1:]]
    build_world(SMALL, rasters[0], rasters[1], changed, tmp_path / "b", cache=cache)
    assert "0 from the cache" in capsys.readouterr().out


def test_the_built_ground_is_level_across_a_road_and_as_it_was_away_from_it(tmp_path, rasters, extras):
    # the fixture's ground falls 0.05 m a metre to +z, across Stryd Fawr (x 0..50 along z = 0)
    from ardudwy_pipeline.terrain import decode_heights

    dest = tmp_path / "world"
    build_world(SMALL, rasters[0], rasters[1], SOURCES, dest, osm=extras[0], dsm=extras[1])
    n = SMALL.tile_size + 1
    h = decode_heights(np.frombuffer((dest / "tiles/0_0/height.bin").read_bytes(), dtype="<u2").reshape(n, n))
    for x in (15, 25, 35):
        assert h[2, x] == pytest.approx(h[0, x], abs=0.03)  # (across the road: level)
        assert h[14, x] - h[12, x] == pytest.approx(0.1, abs=0.03)  # (beyond its verge: the hillside as it was)


def test_the_world_built_on_several_cores_is_the_world_built_on_one(tmp_path, rasters, monkeypatch):
    """The tiles measured and levelled side by side (parallel.py): every file the same, byte for byte."""
    out = {}
    for n in (1, 3):
        monkeypatch.setenv("ARDUDWY_WORKERS", str(n))
        dest = tmp_path / f"w{n}"
        build_world(SMALL, rasters[0], rasters[1], SOURCES, dest)
        out[n] = {p.relative_to(dest).as_posix(): p.read_bytes() for p in sorted(dest.rglob("*")) if p.is_file()}
    assert len(out[1]) > 3 and out[3] == out[1]


def test_flat_seabed_requires_every_sample_including_edges():
    from ardudwy_pipeline.build import _flat_seabed
    from ardudwy_pipeline.terrain import SEA_BED, encode_heights

    bed = encode_heights(np.full((257, 257), SEA_BED))
    assert _flat_seabed(bed)
    for index in [(0, 256), (153, 87), (256, 256)]:
        coast = bed.copy()
        coast[index] += 1
        assert not _flat_seabed(coast)
