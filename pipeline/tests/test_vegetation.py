import numpy as np
import pytest

from ardudwy_pipeline.vegetation import build_vegetation, pack
from fixtures import write_geotiff


def way(wid, pts, **tags):
    return {"id": wid, "tags": tags, "points": [[258100 + x, 331250 - z] for x, z in pts]}


def snap(*ways):
    return {"crs": "EPSG:27700", "ways": list(ways)}


def square(x, z, size):
    return [(x, z), (x + size, z), (x + size, z + size), (x, z + size), (x, z)]


@pytest.fixture
def rasters(tmp_path):
    ground = np.full((300, 300), 20.0)  # X -100..200, Z -100..200
    surface = ground.copy()
    surface[100:170, 100:170] += 12.0  # 12 m canopy over X 0..70, Z 0..70
    surface[100:130, 250:280] += 40.0  # an absurd 40 m reading over X 150..180, Z 0..30
    dtm = write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258000, 331350, 1.0, surface)
    return dsm, dtm


def test_a_wood_is_filled_with_trees_at_canopy_height(cfg, rasters):
    v = build_vegetation(snap(way(1, square(0, 0, 70), natural="wood")), cfg, *rasters)
    trees = v["trees"]
    assert 150 <= len(trees) <= 230  # 70 x 70 m at one tree per 5 x 5 m
    assert all(0 <= x <= 70 and 0 <= z <= 70 for x, z, _ in trees)
    assert all(h == pytest.approx(12.0, abs=0.01) for _, _, h in trees)
    assert v["bushes"] == []


def test_scrub_becomes_bushes_packed_closer_and_kept_low(cfg, rasters):
    v = build_vegetation(snap(way(2, square(0, 0, 40), natural="scrub")), cfg, *rasters)
    assert v["trees"] == []
    assert 70 <= len(v["bushes"]) <= 130  # 40 x 40 m at one bush per 4 x 4 m
    assert all(h == 3.0 for _, _, h in v["bushes"])  # 12 m canopy capped at bush height


def test_forestry_counts_as_trees_and_height_is_capped(cfg, rasters):
    v = build_vegetation(snap(way(3, square(150, 0, 30), landuse="forest")), cfg, *rasters)
    assert len(v["trees"]) > 5 and all(h == 15.0 for _, _, h in v["trees"])


def test_where_lidar_shows_no_canopy_plants_get_a_default_height(cfg, rasters):
    v = build_vegetation(
        snap(way(4, square(-90, -90, 40), natural="wood"), way(5, square(-90, 100, 40), natural="scrub")),
        cfg,
        *rasters,
    )
    assert all(h == 7.0 for _, _, h in v["trees"]) and all(h == 1.5 for _, _, h in v["bushes"])


def test_planting_is_the_same_every_time_and_follows_the_outline(cfg, rasters):
    tri = [(0, 0), (60, 0), (0, 60), (0, 0)]
    a = build_vegetation(snap(way(6, tri, natural="wood")), cfg, *rasters)
    b = build_vegetation(snap(way(6, tri, natural="wood")), cfg, *rasters)
    assert a == b
    assert all(x + z <= 60.01 for x, z, _ in a["trees"])


def test_plants_outside_the_detailed_tiles_are_dropped(cfg, rasters):
    v = build_vegetation(snap(way(7, square(1250, 0, 60), natural="wood")), cfg, *rasters)
    assert v["trees"] and all(x <= 1276 for x, _, _ in v["trees"])


def test_other_ways_grow_nothing(cfg, rasters):
    v = build_vegetation(
        snap(way(8, square(0, 0, 50), building="yes"), way(9, [(0, 0), (50, 0), (50, 50)], natural="wood")),
        cfg,
        *rasters,
    )
    assert v == {"trees": [], "bushes": []}


def test_pack_is_little_endian_float32_triples():
    raw = pack([(1.0, 2.0, 3.0), (-4.5, 0.25, 8.0)])
    assert np.frombuffer(raw, dtype="<f4").tolist() == [1.0, 2.0, 3.0, -4.5, 0.25, 8.0]
    assert pack([]) == b""


def test_nothing_is_planted_on_or_overhanging_a_road_or_path(cfg, rasters):
    wood = way(1, square(0, 0, 70), natural="wood")
    lane = way(2, [(35, -10), (35, 80)], highway="track")
    path = way(3, [(-10, 20), (80, 20)], highway="footway")
    v = build_vegetation(snap(wood, lane, path), cfg, *rasters)
    assert v["trees"]
    for x, z, _ in v["trees"]:
        assert abs(x - 35) >= 1.25 + 2.5 - 1e-6  # half the track's 2.5 m width, plus clearance
        assert abs(z - 20) >= 0.75 + 2.5 - 1e-6


def test_woods_are_planted_more_densely_than_before(cfg, rasters):
    v = build_vegetation(snap(way(1, square(0, 0, 70), natural="wood")), cfg, *rasters)
    assert len(v["trees"]) >= 170  # one per 5 x 5 m


def test_the_woods_planted_side_by_side_are_the_ones_planted_one_after_another(cfg, rasters, monkeypatch):
    # a region's 45,000 woods and scrubs were planted one after another on one core (each a read of the LiDAR
    # round it): on all the cores now, the same plants in the same order
    ways = [
        way(1, square(0, 0, 70), natural="wood"),
        way(2, square(-60, -60, 40), natural="scrub"),
        way(3, square(100, 0, 60), landuse="forest"),
        way(4, square(20, 100, 50), natural="wood"),
    ]
    monkeypatch.setenv("ARDUDWY_WORKERS", "1")
    one = build_vegetation(snap(*ways), cfg, *rasters)
    monkeypatch.setenv("ARDUDWY_WORKERS", "4")
    many = build_vegetation(snap(*ways), cfg, *rasters)
    assert one["trees"] and one["bushes"]
    assert many == one


def test_a_wood_wholly_outside_the_detailed_tiles_is_not_read(cfg, rasters, monkeypatch):
    # (its plants would all be dropped: the LiDAR round it isn't read at all)
    from ardudwy_pipeline import vegetation

    read = []
    real = vegetation.window
    monkeypatch.setattr(vegetation, "window", lambda *a, **k: read.append(a[1:3]) or real(*a, **k))
    monkeypatch.setenv("ARDUDWY_WORKERS", "1")
    far = way(9, square(50000, 50000, 70), natural="wood")
    assert build_vegetation(snap(far), cfg, *rasters) == {"trees": [], "bushes": []}
    assert read == []


def test_the_plants_packed_as_they_come_are_the_ones_packed_after(cfg, rasters):
    # (six counties have 40 million: as Python tuples gigabytes, as the file has them 12 bytes each)
    from ardudwy_pipeline.vegetation import packed_vegetation

    ways = [way(1, square(0, 0, 70), natural="wood"), way(2, square(-60, -60, 40), natural="scrub"), way(4, square(20, 100, 50), natural="wood")]
    plants = build_vegetation(snap(*ways), cfg, *rasters)
    assert packed_vegetation(snap(*ways), cfg, *rasters) == {k: pack(v) for k, v in plants.items()}


def test_the_plants_packed_a_square_at_a_time_are_the_same_and_kept(cfg, rasters, tmp_path, monkeypatch):
    from ardudwy_pipeline import vegetation

    monkeypatch.setenv("ARDUDWY_WORKERS", "1")
    snapshot = snap(way(5, square(-40, -40, 30), natural="wood"), way(6, square(10, 10, 25), natural="scrub"), way(7, square(20, -30, 20), natural="wood"))
    plain = vegetation.build_vegetation(snapshot, cfg, *rasters)
    assert plain["trees"] and plain["bushes"]
    packed = lambda: vegetation.packed_vegetation(snapshot, cfg, *rasters, tmp_path)
    first = packed()
    assert first == {kind: vegetation.pack(plants) for kind, plants in plain.items()}
    monkeypatch.setattr(vegetation, "_plant_job", lambda *a: pytest.fail("planted again"))
    assert packed() == first
