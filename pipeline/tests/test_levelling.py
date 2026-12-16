import numpy as np
import pytest

from ardudwy_pipeline.levelling import VERGE, centre_heights, level_tile, road_corridors


def street(points, kind="residential", width=5.0, **more):
    return {"id": "1:0", "kind": kind, "width": width, "points": points, **more}


def plane(x0, z0, n, f):
    """A tile's heights (j, i) at world (x0 + i, z0 + j)."""
    zz, xx = np.mgrid[0:n, 0:n].astype(np.float64)
    return f(x0 + xx, z0 + zz)


def test_the_ground_across_a_road_is_level_at_its_middle_and_eases_back_to_the_hillside_beyond_its_verge():
    # a hillside rising 0.2 m a metre to +z and 0.1 m a metre along +x; a 5 m road along z = 20
    ground = lambda x, z: 10 + 0.1 * x + 0.2 * z
    [c] = road_corridors([street([0.0, 20.0, 40.0, 20.0])])
    centre_heights([c], lambda x, z: ground(x, z))
    h = level_tile(plane(0, 0, 41, ground), 0, 0, [c])
    for x in (5, 20, 35):
        for z in (18, 20, 22):  # (across the carriageway: its middle's height, not the hillside's)
            assert h[z, x] == pytest.approx(ground(x, 20), abs=0.02)
        assert h[20, x] - h[20, x - 1] == pytest.approx(0.1, abs=0.02)  # (it still climbs along its length)
        for z in (20 - 2.5 - VERGE - 1, 20 + 2.5 + VERGE + 1):  # (beyond the verge, the hillside as it was)
            assert h[int(z), x] == pytest.approx(ground(x, int(z)))
        assert ground(x, 25) > h[25, x] > ground(x, 20)  # (in the verge: between)


def test_a_road_fitted_between_houses_is_level_to_its_own_edges():
    ground = lambda x, z: 0.3 * z
    [c] = road_corridors([street([0.0, 10.0, 20.0, 10.0], edges=[1.0, 2.0] * 2)])  # (1 m left, -z; 2 m right)
    centre_heights([c], ground)
    h = level_tile(plane(0, 0, 21, ground), 0, 0, [c])
    assert h[11, 10] == pytest.approx(3.0, abs=0.02) and h[12, 10] == pytest.approx(3.0, abs=0.02)  # (right: 2 m)
    assert h[9, 10] == pytest.approx(3.0, abs=0.02) and h[8, 10] != pytest.approx(3.0, abs=0.05)  # (left: 1 m)


def test_its_height_along_is_smoothed_a_bump_in_the_lidar_doesnt_make_one_in_the_road():
    bump = lambda x, z: 1.0 if abs(x - 20) < 1 else 0.0
    [c] = road_corridors([street([0.0, 0.0, 40.0, 0.0])])
    centre_heights([c], bump)
    assert max(c["heights"]) < 0.5


def test_bridges_footpaths_and_tracks_are_left_on_the_ground_as_it_is():
    assert road_corridors([street([0.0, 0.0, 9.0, 0.0], bridge=True)]) == []
    assert road_corridors([street([0.0, 0.0, 9.0, 0.0], kind="footway", width=1.5)]) == []
    assert road_corridors([street([0.0, 0.0, 9.0, 0.0], kind="track", width=2.5)]) == []


def test_a_tile_no_road_reaches_is_left_alone():
    ground = lambda x, z: 0.3 * z
    [c] = road_corridors([street([0.0, 100.0, 40.0, 100.0])])
    centre_heights([c], ground)
    before = plane(0, 0, 41, ground)
    assert np.array_equal(level_tile(before.copy(), 0, 0, [c]), before)
