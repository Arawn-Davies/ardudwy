import numpy as np
import pytest

from ardudwy_pipeline.water import build_water
from fixtures import write_geotiff


def way(wid, pts, **tags):
    return {"id": wid, "tags": tags, "points": [[258100 + x, 331250 - z] for x, z in pts]}


def snap(*ways):
    return {"crs": "EPSG:27700", "ways": list(ways)}


def square(x, z, size=10):
    return [(x, z), (x + size, z), (x + size, z + size), (x, z + size), (x, z)]


@pytest.fixture
def dtm(tmp_path):
    ground = np.full((200, 200), 30.0)
    ground[100:110, 100:110] = 27.4  # a basin on X 0..10, Z 0..10
    ground[98:100, 98:112] = 29.0  # a bank along its north side
    ground[110:112, 98:112] = 28.2  # a lower lip (the dam) along its south side
    return write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)


def test_water_level_is_the_lowest_point_of_its_rim(cfg, dtm):
    # outline drawn just outside the basin, on the banks: the water can be no
    # higher than the lowest bank, or it would overhang it
    w = build_water(snap(way(3, square(-1, -1, 12), natural="water", water="reservoir")), cfg, dtm)
    assert w == [{"id": 3, "level": 28.2, "points": [-1.0, -1.0, 11.0, -1.0, 11.0, 11.0, -1.0, 11.0]}]


def test_water_mapped_across_a_steep_slope_is_skipped(cfg, tmp_path):
    rows = np.arange(200, dtype=np.float64)
    ground = np.tile((90.0 - 0.8 * rows)[:, None], (1, 200))  # falls 0.8 m per metre southwards
    steep = write_geotiff(tmp_path / "steep.tif", 258000, 331350, 1.0, ground)
    assert build_water(snap(way(3, square(0, 0), natural="water")), cfg, steep) == []


def test_only_closed_water_areas_inside_the_slice_are_kept(cfg, dtm):
    out = build_water(
        snap(
            way(1, [(0, 0), (50, 0)], waterway="stream"),
            way(2, square(0, 0), building="yes"),
            way(4, [(0, 0), (10, 0), (10, 10)], natural="water"),
            way(5, square(1275, 0), natural="water"),
        ),
        cfg,
        dtm,
    )
    assert out == []


def test_water_with_no_lidar_under_it_is_skipped(cfg, dtm):
    assert build_water(snap(way(6, square(500, 500), natural="water")), cfg, dtm) == []


def test_water_is_sorted_by_id(cfg, dtm):
    out = build_water(
        snap(way(9, square(30, 30), natural="water"), way(2, square(-1, -1, 12), natural="water")), cfg, dtm
    )
    assert [w["id"] for w in out] == [2, 9]


def test_a_reservoir_with_four_metre_banks_is_kept(cfg, tmp_path):
    # the Harlech reservoir's outline spans about 3.8 m of ground; it must still be drawn
    ground = np.full((200, 200), 30.0)
    ground[100:110, 100:110] = 26.0
    ground[110:112, 98:112] = 26.2  # the dam
    banks = write_geotiff(tmp_path / "banks.tif", 258000, 331350, 1.0, ground)
    w = build_water(snap(way(3, square(-1, -1, 12), natural="water", water="reservoir")), cfg, banks)
    assert [b["level"] for b in w] == [26.2]


def test_a_lakes_island_goes_with_it_as_a_hole(cfg, dtm):
    lake = way(5, square(0, 0, 10), natural="water")
    lake["holes"] = [[[258100 + x, 331250 - z] for x, z in square(4, 4, 2)]]
    [body] = build_water(snap(lake), cfg, dtm)
    assert body["holes"] == [[4.0, 4.0, 6.0, 4.0, 6.0, 6.0, 4.0, 6.0]]


def test_a_reservoir_with_an_islet_or_a_bank_the_outline_takes_in_is_kept(cfg, tmp_path):
    # Llyn Celyn: 0.3% of the ground inside its outline stands more than MAX_FALL above the water (islets, and
    # banks the outline overlaps); a whole reservoir mustn't be lost for a few high cells
    ground = np.full((200, 200), 30.0)
    ground[100:160, 100:160] = 26.0
    ground[160:162, 98:162] = 26.2  # the dam
    ground[130:132, 130:132] = 35.0  # an islet, 8.8 m above the water
    lake = write_geotiff(tmp_path / "lake.tif", 258000, 331350, 1.0, ground)
    w = build_water(snap(way(3, square(-1, -1, 62), natural="water", water="reservoir")), cfg, lake)
    assert [b["level"] for b in w] == [26.2]


def test_the_lakes_levelled_side_by_side_are_the_ones_levelled_one_after_another(cfg, dtm):
    """A county's thousands of ponds and lakes, each its own read of the LiDAR, levelled on several cores: the same
    bodies, levels and order."""
    s = snap(*[way(10 + k, square(-1 + 3 * k, -1, 2 + k % 3), natural="water") for k in range(6)])
    one = build_water(s, cfg, dtm, workers=1)
    many = build_water(s, cfg, dtm, workers=3)
    assert len(one) >= 3 and many == one
