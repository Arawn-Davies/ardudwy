from types import SimpleNamespace
import numpy as np
import pytest

from ardudwy_pipeline.buildings import build_buildings
from fixtures import write_geotiff


def way(wid, pts, **tags):
    return {"id": wid, "tags": tags, "points": [[258100 + x, 331250 - z] for x, z in pts]}


def snap(*ways):
    return {"crs": "EPSG:27700", "ways": list(ways)}


def square(x, z, size=10):
    return [(x, z), (x + size, z), (x + size, z + size), (x, z + size), (x, z)]


@pytest.fixture
def rasters(tmp_path):
    """Ground slopes down to the south: 50 m at Z=-100 falling 0.1 m per metre."""
    rows = cols = 200  # covers X -100..100, Z -100..100
    z_centres = -100 + np.arange(rows) + 0.5
    ground = np.tile((50.0 - 0.1 * (z_centres + 100))[:, None], (1, cols))
    surface = ground.copy()
    surface[100:110, 100:110] += 8.0  # an 8 m building on X 0..10, Z 0..10
    dtm = write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258000, 331350, 1.0, surface)
    return dsm, dtm


def test_building_takes_its_height_from_the_surface_model(cfg, rasters):
    b = build_buildings(snap(way(7, square(0, 0), building="house")), cfg, *rasters)[0]
    assert b["id"] == 7
    assert b["points"] == [0.0, 0.0, 10.0, 0.0, 10.0, 10.0, 0.0, 10.0]
    # ground under it runs 39.95 (north) down to 39.05 (south); median 39.5
    assert b["base"] == pytest.approx(39.05, abs=0.01)
    assert b["top"] == pytest.approx(47.5, abs=0.01)


def test_building_with_nothing_standing_is_drawn_low(cfg, rasters):
    # the LiDAR looked and saw nothing 1 m tall: a low structure, not a 5 m block
    b = build_buildings(snap(way(8, square(40, 40), building="yes")), cfg, *rasters)[0]
    assert b["top"] - b["base"] == pytest.approx(2.2 + 0.45, abs=0.02)


def test_ruin_with_nothing_standing_is_not_drawn(cfg, rasters):
    assert build_buildings(snap(way(8, square(40, 40), building="ruins")), cfg, *rasters) == []


def test_ruin_that_still_stands_is_drawn_at_its_height(cfg, rasters):
    b = build_buildings(snap(way(7, square(0, 0), building="ruins")), cfg, *rasters)[0]
    assert b["top"] == pytest.approx(47.5, abs=0.01)


def test_building_where_the_surface_model_has_no_data_gets_the_default(cfg, tmp_path):
    ground = np.full((200, 200), 10.0)
    dtm = write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258000, 331350, 1.0, np.full((200, 200), -9999.0))
    b = build_buildings(snap(way(9, square(0, 0), building="yes")), cfg, dsm, dtm)[0]
    assert b["top"] == pytest.approx(15.0)


def test_height_is_the_80th_percentile_of_what_stands(cfg, tmp_path):
    ground = np.full((200, 200), 10.0)
    surface = ground.copy()
    surface[100:110, 100:108] += 4.0  # 80 cells at 4 m
    surface[100:110, 108:110] += 9.0  # 20 cells at 9 m (a chimney stack or a tree)
    dtm = write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258000, 331350, 1.0, surface)
    b = build_buildings(snap(way(9, square(0, 0), building="yes")), cfg, dsm, dtm)[0]
    assert 14.0 <= b["top"] <= 15.1  # 4 m, not the 9 m outlier


def test_building_height_is_capped(cfg, tmp_path):
    ground = np.full((200, 200), 10.0)
    surface = ground.copy()
    surface[100:110, 100:110] += 90.0
    dtm = write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258000, 331350, 1.0, surface)
    b = build_buildings(snap(way(9, square(0, 0), building="yes")), cfg, dsm, dtm)[0]
    assert b["top"] == pytest.approx(10.0 + 25.0)


def test_things_that_are_not_whole_buildings_in_the_slice_are_dropped(cfg, rasters):
    out = build_buildings(
        snap(
            way(1, square(0, 0), highway="residential"),
            way(2, [(0, 0), (10, 0), (10, 10)], building="yes"),  # not closed
            way(3, square(1275, 0), building="yes"),  # crosses the tile edge
            way(4, [(0, 0), (5, 0), (0, 0)], building="yes"),  # no area
        ),
        cfg,
        *rasters,
    )
    assert out == []


def test_buildings_are_sorted_by_id(cfg, rasters):
    out = build_buildings(
        snap(way(30, square(20, 20), building="yes"), way(4, square(0, 0), building="yes")), cfg, *rasters
    )
    assert [b["id"] for b in out] == [4, 30]


# the fixture's block as found: numbered by its middle, 5 m east and south of the origin (E 258100, N 331250)
FOUND = -(258105 * 2_000_000 + 331245)


def test_roofs_the_map_lacks_are_recovered_from_the_lidar(cfg, rasters):
    # the fixture's 8 m block on X 0..10, Z 0..10 is not in this snapshot
    out = build_buildings(snap(way(8, square(40, 40), building="yes")), cfg, *rasters, recover=True)
    assert [b["id"] for b in out] == [8, FOUND]
    found = out[1]
    assert found["origin"] == "lidar" and "origin" not in out[0]
    xs, zs = found["points"][0::2], found["points"][1::2]
    assert min(xs) == pytest.approx(0, abs=1.5) and max(xs) == pytest.approx(10, abs=1.5)
    assert min(zs) == pytest.approx(0, abs=1.5) and max(zs) == pytest.approx(10, abs=1.5)
    assert found["top"] == pytest.approx(47.5, abs=0.3)


def test_recovery_does_not_duplicate_a_mapped_building(cfg, rasters):
    out = build_buildings(snap(way(7, square(0, 0), building="house")), cfg, *rasters, recover=True)
    assert [b["id"] for b in out] == [7]


def test_recovery_leaves_the_castle_to_the_castle_model(cfg, rasters):
    castle = way(2, square(-2, -2, 14), historic="castle")
    assert build_buildings(snap(castle), cfg, *rasters, recover=True) == []


def test_recovery_skips_roof_shapes_inside_mapped_woodland(cfg, rasters):
    wood = way(11, square(-5, -5, 30), natural="wood")
    assert build_buildings(snap(wood), cfg, *rasters, recover=True) == []


def test_each_building_records_what_kind_it_is(cfg, rasters):
    b = build_buildings(snap(way(7, square(0, 0), building="retail")), cfg, *rasters)[0]
    assert b["kind"] == "retail"


def test_a_building_has_its_door_on_the_wall_facing_the_nearest_road(cfg, rasters):
    road = way(20, [(-30, 14), (40, 14)], highway="residential")  # runs along the south side
    b = build_buildings(snap(way(7, square(0, 0), building="house"), road), cfg, *rasters)[0]
    assert b["door"] == [5.0, 10.0]  # the middle of the 10 m south wall


def test_with_no_road_near_the_door_is_on_the_longest_wall(cfg, rasters):
    long = [(0, 0), (20, 0), (20, 8), (0, 8), (0, 0)]
    b = build_buildings(snap(way(7, long, building="house")), cfg, *rasters)[0]
    assert b["door"] in ([10.0, 0.0], [10.0, 8.0])


def test_small_sheds_and_ruins_have_no_door(cfg, rasters):
    shed = way(7, square(0, 0, 3), building="shed")
    tiny = way(8, square(30, 30, 3), building="house")
    out = build_buildings(snap(shed, tiny), cfg, *rasters)
    assert all("door" not in b for b in out)


def test_a_building_with_no_lidar_under_it_stands_on_terrain50_not_at_zero(cfg, rasters, tmp_path):
    # outside the LiDAR (X 300..310): the coarse ground there is 30 m; at 0 it was buried under the hillside
    coarse = write_geotiff(tmp_path / "t50.tif", 257800, 331650, 50.0, np.full((20, 20), 30.0))
    b = build_buildings(snap(way(8, square(300, 0), building="house")), cfg, *rasters, coarse=coarse)[0]
    assert b["base"] == pytest.approx(30.0, abs=0.01)


def test_a_sliver_of_a_building_gets_no_door(cfg, rasters):
    # 10 m long and 0.6 m deep: there's no room behind a door
    sliver = [(0, 0), (10, 0), (10, 0.6), (0, 0.6), (0, 0)]
    b = build_buildings(snap(way(9, sliver, building="yes")), cfg, *rasters)[0]
    assert "door" not in b


def test_recovery_searches_each_detailed_area_not_the_box_round_them_all(cfg, rasters, monkeypatch):
    # areas miles apart (the coast and Bala): one window round them all is a billion 1 m cells; each area's own
    # window (within the tiles) is searched instead, and a roof in two areas' overlap is found once
    from dataclasses import replace

    from ardudwy_pipeline import roofs

    windows = []
    real = roofs.find_unmapped_buildings

    def spy(dsm, dtm, window, mapped, avoid=(), inner=(False, False, False, False)):
        windows.append(window)
        return real(dsm, dtm, window, mapped, avoid, inner)

    monkeypatch.setattr(roofs, "find_unmapped_buildings", spy)
    monkeypatch.setenv("ARDUDWY_WORKERS", "1")  # (the spy sees the searches in this process, not in forked workers)
    e0, n0 = cfg.origin_e, cfg.origin_n
    split = replace(cfg, areas=((e0 - 300, n0 - 300, e0 + 8, n0 + 300), (e0 - 2, n0 - 300, e0 + 300, n0 + 300)))
    out = build_buildings(snap(way(8, square(40, 40), building="yes")), split, *rasters, recover=True)
    assert len(windows) == 2 and all(w[2] - w[0] < 400 for w in windows)
    # the fixture's block, across both areas' overlap: once (as the first area has it, cut at its edge)
    assert [b["id"] for b in out][0] == 8 and [b.get("origin") for b in out] == [None, "lidar"]


def test_a_roof_the_lidar_shows_standing_on_a_road_is_not_a_building(cfg, rasters):
    # the fixture's 8 m block on X 0..10, Z 0..10, a road straight through it: a van, a lorry, a tree over the
    # road, not a house (a building beside the road, its edge 3 m off, is still recovered)
    through = way(20, [(-30, 5), (40, 5)], highway="primary")
    assert [b["id"] for b in build_buildings(snap(through), cfg, *rasters, recover=True)] == []
    beside = way(20, [(-30, 16), (40, 16)], highway="primary")  # (6.5 m wide: its edge at Z 12.75)
    assert [b["id"] for b in build_buildings(snap(beside), cfg, *rasters, recover=True)] == [FOUND]
    path = way(20, [(-30, 5), (40, 5)], highway="footway")  # (a path through a building is mapped under it)
    assert [b["id"] for b in build_buildings(snap(path), cfg, *rasters, recover=True)] == [FOUND]


def test_a_roof_the_lidar_shows_across_the_middle_of_a_road_is_not_a_building_however_little_of_it_is_on_it(cfg, rasters):
    # a lane's middle half a metre inside the roof recovered from the fixture's block (found as X 1..9, Z 1..9):
    # a quarter of it on the lane, but no house stands across the middle of a road
    lane = way(20, [(-30, 1.5), (40, 1.5)], highway="service")
    assert [b["id"] for b in build_buildings(snap(lane), cfg, *rasters, recover=True)] == []


def test_an_outline_running_far_down_a_hillside_isnt_drawn_as_one_block(cfg, tmp_path):
    # the hydro station's pipes at Maentwrog, mapped as building=yes: 350 m down the hill, drawn from the
    # bottom of it to the middle as one slab 100 m tall. Ground rising 0.5 m a metre to -z here; a pipe 2 m wide
    # running 150 m up it (75 m of fall), and a house beside it
    rows = cols = 200  # X -100..100, Z -100..100
    z_centres = -100 + np.arange(rows) + 0.5
    ground = np.tile((80.0 - 0.5 * (z_centres + 100))[:, None], (1, cols))
    surface = ground + 3.0
    dtm = write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258000, 331350, 1.0, surface)
    pipe = way(1, [(0, -80), (2, -80), (2, 70), (0, 70), (0, -80)], building="yes")
    house = way(2, square(20, 0), building="house")
    assert [b["id"] for b in build_buildings(snap(pipe, house), cfg, dsm, dtm)] == [2]


def test_a_roof_on_a_carriageway_is_judged_the_same_from_the_roads_indexed_as_from_the_whole_list():
    """A county's roofs each tested against every carriageway piece was ~10^11 steps (a build stuck for hours): the
    pieces are gridded and only those near a roof tested. The answer must not change."""
    import random

    from ardudwy_pipeline.buildings import CarriagewayIndex, _on_carriageway

    rnd = random.Random(7)
    ways = []
    for _ in range(300):
        e0, n0 = rnd.uniform(0, 2000), rnd.uniform(0, 2000)
        ways.append((e0, n0, e0 + rnd.uniform(-120, 120), n0 + rnd.uniform(-120, 120), rnd.choice([2.5, 3.5, 5.0])))
    index = CarriagewayIndex(ways)
    roofs = []
    for _ in range(400):
        e, n, w, h = rnd.uniform(0, 2000), rnd.uniform(0, 2000), rnd.uniform(4, 20), rnd.uniform(4, 20)
        roofs.append([(e, n), (e + w, n), (e + w, n - h), (e, n - h), (e, n)])
    brute = [_on_carriageway(r, ways) for r in roofs]
    assert sum(brute) > 10  # (some do stand on a road)
    assert [_on_carriageway(r, index) for r in roofs] == brute


def test_a_door_faces_the_same_road_found_among_the_roads_near_as_among_them_all():
    """Each of a county's 425,000 buildings searched a million road pieces for its door: they're gridded, and only
    those near looked at (in their order: a tie goes the same way)."""
    import random

    from ardudwy_pipeline.buildings import RoadSegments, _door

    rnd = random.Random(5)
    segs = []
    for _ in range(2000):
        x, z = rnd.uniform(0, 3000), rnd.uniform(0, 3000)
        segs.append((x, z, x + rnd.uniform(-60, 60), z + rnd.uniform(-60, 60)))
    arr = np.array(segs, dtype=np.float64)
    index = RoadSegments(arr)
    doors = 0
    for _ in range(500):
        x, z, w, h = rnd.uniform(0, 3000), rnd.uniform(0, 3000), rnd.uniform(6, 25), rnd.uniform(6, 25)
        ring = [(x, z), (x + w, z), (x + w, z + h), (x, z + h)]
        want = _door(ring, arr)
        doors += want is not None
        assert _door(ring, index) == want
    assert doors > 100


def test_the_buildings_made_on_several_cores_are_the_ones_made_on_one(cfg, rasters, monkeypatch):
    s = snap(
        *[way(100 + k, square(5 + 40 * (k % 4), 5 + 40 * (k // 4)), building="house") for k in range(8)],
        way(200, [(-30, 2), (200, 2)], highway="residential"),
    )
    out = {}
    for n in (1, 3):
        monkeypatch.setenv("ARDUDWY_WORKERS", str(n))
        out[n] = build_buildings(s, cfg, *rasters)
    assert len(out[1]) >= 2 and out[3] == out[1]


def test_only_the_squares_a_change_reaches_are_measured_again(cfg, rasters, tmp_path, monkeypatch):
    from ardudwy_pipeline import buildings
    monkeypatch.setenv("ARDUDWY_WORKERS", "1")
    calls = []
    stop = []
    def measure(w, c):
        calls.append(w["id"])
        if w["id"] in stop:
            raise RuntimeError("interrupted")
        return {"id": w["id"]}
    monkeypatch.setattr(buildings, "_one_building", measure)
    monkeypatch.setattr(buildings, "find_unmapped_buildings_in_areas", lambda *a, **kw: [])
    monkeypatch.setattr(buildings, "by_square", lambda ways: [[k for k, w in enumerate(ways) if w["id"] % 3 == r] for r in range(3)])
    house = lambda i: way(i, square(i * 2, 0), building="house")
    snapshot = snap(*(house(i) for i in range(6)))
    source = lambda sha, window: SimpleNamespace(kind="dtm", sha256=sha, window=window)
    def run(*sources):
        calls.clear()
        return [b["id"] for b in build_buildings(snapshot, cfg, *rasters, recover=True, cache_root=tmp_path, sources=sources)]
    stop.append(5)
    with pytest.raises(RuntimeError):
        run()
    stop.clear()
    assert run() == list(range(6))
    assert sorted(calls) == [2, 5]  # (the squares done before it stopped are kept)
    assert run() == list(range(6))
    assert calls == []
    snapshot["ways"][4]["tags"]["name"] = "Local edit"
    run()
    assert sorted(calls) == [1, 4]
    snapshot["ways"].append(way(99, [(1e6, 1e6), (1e6 + 50, 1e6)], highway="residential"))  # (a road nowhere near)
    run(source("far", (10**6, 10**6, 10**6 + 10, 10**6 + 10)))
    assert calls == []
    run(source("here", None))
    assert sorted(calls) == list(range(6))


def test_a_house_the_map_lacks_is_numbered_by_where_it_is():
    from ardudwy_pipeline.buildings import found_id
    a, b = [(258100.2, 331250.1), (258110.2, 331250.1), (258110.2, 331258.1), (258100.2, 331258.1), (258100.2, 331250.1)], None
    b = [(e + 40, n) for e, n in a]
    assert found_id(a) < 0 and found_id(a) != found_id(b) and found_id(a) == found_id(list(a))
    assert abs(found_id([(e + 400_000, n + 900_000) for e, n in a])) < 2**53  # (whole in JavaScript)


def test_measured_through_the_square_or_by_itself_the_same(cfg, rasters, tmp_path):
    from ardudwy_pipeline.buildings import _measure
    from ardudwy_pipeline.squares import Held
    dsm, dtm = rasters
    ring = [(x + 0.3, n - 0.4) for x, n in square(3, 5)]
    box = (min(p[0] for p in ring) - 20, min(p[1] for p in ring) - 20, max(p[0] for p in ring) + 20, max(p[1] for p in ring) + 20)
    alone = _measure(ring, dsm, dtm)
    assert _measure(ring, Held(dsm, box), Held(dtm, box)) == alone
    assert _measure(ring, Held(dsm, (box[0], box[1], ring[0][0] + 1, box[3])), Held(dtm, box)) == alone  # (reaching out of what's held)


def test_negative_building_tag_is_not_a_second_building(cfg, rasters):
    block = way(7, square(0, 0), building="yes")
    shop = way(8, square(1, 1, 6), building="no")
    assert [b["id"] for b in build_buildings(snap(block, shop), cfg, *rasters)] == [7]
