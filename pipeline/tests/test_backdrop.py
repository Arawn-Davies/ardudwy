import numpy as np
import pytest

from ardudwy_pipeline.backdrop import build_backdrop
from fixtures import write_geotiff


@pytest.fixture
def hills50(tmp_path):
    """50 m raster covering the whole backdrop square, 100.0 m everywhere."""
    data = np.full((1620, 1620), 100.0)
    return write_geotiff(tmp_path / "hills50.tif", 217600, 371750, 50.0, data)


def test_backdrop_shape(cfg, hills50):
    b = build_backdrop(cfg, hills50)
    assert b.shape == (1601, 1601) and b.dtype == np.uint16


def test_backdrop_outside_slice_is_true_height(cfg, hills50):
    assert build_backdrop(cfg, hills50)[0, 0] == 10000  # 100.0 m


def test_backdrop_inside_slice_is_sunk_10m(cfg, hills50):
    assert build_backdrop(cfg, hills50)[800, 800] == 9500  # origin: 90.0 m


def test_backdrop_just_outside_slice_is_not_sunk(cfg, hills50):
    # sample (800, 826) is X = 1300, outside the tile extent (X = 1280)
    assert build_backdrop(cfg, hills50)[800, 826] == 10000


def test_backdrop_under_tile_margin_beyond_bounds_is_sunk(cfg, hills50):
    # sample (800, 825) is X = 1250: outside bounds_e (X = 1100) but under tile 4 (X < 1280)
    assert build_backdrop(cfg, hills50)[800, 825] == 9500


def test_backdrop_north_margin_follows_tile_extent(cfg, hills50):
    # tiles reach Z = -1280; sample row 775 is Z = -1250 (sunk), row 774 is Z = -1300 (not)
    b = build_backdrop(cfg, hills50)
    assert b[775, 800] == 9500
    assert b[774, 800] == 10000


def test_backdrop_void_is_sea_level(cfg, tmp_path):
    data = np.full((1620, 1620), -9999.0)
    void = write_geotiff(tmp_path / "void50.tif", 217600, 371750, 50.0, data)
    b = build_backdrop(cfg, void)
    assert b[0, 0] == 5000  # 0.0 m outside the slice
    assert b[800, 800] == 4500  # sunk 10 m inside it
