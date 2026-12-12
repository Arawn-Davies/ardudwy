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
    ground[100:102, 100:110] = 29.0  # with a bank along its north side
    return write_geotiff(tmp_path / "dtm.tif", 258000, 331350, 1.0, ground)


def test_water_surface_sits_at_the_typical_lidar_level_inside_the_outline(cfg, dtm):
    w = build_water(snap(way(3, square(0, 0), natural="water", water="reservoir")), cfg, dtm)
    assert w == [{"id": 3, "level": 27.4, "points": [0.0, 0.0, 10.0, 0.0, 10.0, 10.0, 0.0, 10.0]}]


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
        snap(way(9, square(30, 30), natural="water"), way(2, square(0, 0), natural="water")), cfg, dtm
    )
    assert [w["id"] for w in out] == [2, 9]
