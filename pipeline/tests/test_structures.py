import numpy as np
import pytest

from ardudwy_pipeline.structures import build_structure, castle_polygon, structure_window
from fixtures import write_geotiff

SQUARE = [(258090, 331240), (258110, 331240), (258110, 331260), (258090, 331260), (258090, 331240)]
WINDOW = (258080, 331230, 258120, 331270)


@pytest.fixture
def rasters(tmp_path):
    ground = np.full((60, 60), 50.0)
    surface = ground.copy()
    # raster top-left edge at E 258070, N 331280; row = 331280 - N, col = E - 258070
    surface[25:35, 25:35] = 60.0  # wall block E 258095-258105, N 331245-331255
    surface[4:8, 4:8] = 58.0  # a tree outside the polygon
    surface[21:23, 21:23] = 51.0  # a low bump inside the polygon
    dtm = write_geotiff(tmp_path / "dtm.tif", 258070, 331280, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258070, 331280, 1.0, surface)
    return dsm, dtm


def test_structure_grid_matches_the_window(rasters):
    s = build_structure(SQUARE, *rasters, WINDOW)
    assert s.shape == (40, 40) and s.dtype == np.uint16


def test_structure_holds_surface_height_where_there_is_masonry(rasters):
    s = build_structure(SQUARE, *rasters, WINDOW)
    assert s[20, 20] == 8000  # cell E 258100-258101, N 331249-331250: 60.0 m
    assert int((s > 0).sum()) == 100  # exactly the 10 x 10 m block


def test_structure_is_empty_on_bare_ground_and_low_bumps(rasters):
    s = build_structure(SQUARE, *rasters, WINDOW)
    assert s[12, 12] == 0  # inside the polygon, bare ground
    assert s[11, 11] == 0  # the 1 m bump is under the 1.5 m threshold


def test_structure_ignores_tall_things_outside_the_outline(rasters):
    wide = (258070, 331230, 258120, 331280)
    s = build_structure(SQUARE, *rasters, wide)
    assert s[5, 5] == 0  # the tree


def test_structure_window_pads_and_snaps_to_whole_metres():
    assert structure_window([(10.4, 20.6), (30.2, 40.9)], pad=6) == (4, 14, 37, 47)


def test_castle_polygon_finds_the_castle_way():
    snap = {
        "ways": [
            {"id": 1, "tags": {"highway": "path"}, "points": [[0, 0], [1, 1]]},
            {"id": 2, "tags": {"historic": "castle"}, "points": [[5, 5], [6, 5], [6, 6], [5, 5]]},
        ]
    }
    assert castle_polygon(snap) == [(5, 5), (6, 5), (6, 6), (5, 5)]


def test_castle_polygon_is_none_without_a_castle():
    assert castle_polygon({"ways": []}) is None


def test_structure_rows_run_north_to_south_and_columns_west_to_east(tmp_path):
    # one off-centre block, so a flipped or transposed grid cannot pass
    ground = np.full((60, 60), 50.0)
    surface = ground.copy()
    surface[13:15, 30:36] = 70.0  # E 258100-258106, N 331265-331267
    dtm = write_geotiff(tmp_path / "dtm.tif", 258070, 331280, 1.0, ground)
    dsm = write_geotiff(tmp_path / "dsm.tif", 258070, 331280, 1.0, surface)
    big = [(258075, 331235), (258115, 331235), (258115, 331275), (258075, 331275), (258075, 331235)]
    s = build_structure(big, dsm, dtm, WINDOW)
    filled = np.argwhere(s > 0)
    assert filled[:, 0].min() == 3 and filled[:, 0].max() == 4  # rows: N 331267 down to 331265
    assert filled[:, 1].min() == 20 and filled[:, 1].max() == 25  # cols: E 258100 to 258106


def test_the_castle_built_is_the_regions_own_the_nearest_its_origin_not_the_first_on_the_map():
    """With the north coast came Conwy's and Caernarfon's castles, mapped before Harlech's: the structure built is the
    one nearest the region's origin (Harlech's, the world is centred on it)."""
    from ardudwy_pipeline.structures import castle_polygon

    def ring(e, n):
        return [[e, n], [e + 50, n], [e + 50, n + 50], [e, n + 50], [e, n]]

    snap = {"ways": [
        {"id": 1, "tags": {"historic": "castle", "name": "Conwy"}, "points": ring(278000, 377400)},
        {"id": 9, "tags": {"historic": "castle", "name": "Harlech"}, "points": ring(258080, 331220)},
    ]}
    got = castle_polygon(snap, (258100, 331250))
    assert got[0] == (258080, 331220)
