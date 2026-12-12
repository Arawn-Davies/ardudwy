import numpy as np
import pytest

from ardudwy_pipeline.backdrop import build_backdrop
from fixtures import write_geotiff


@pytest.fixture
def hills50(tmp_path):
    """50 m raster covering the whole backdrop square, 100.0 m everywhere."""
    data = np.full((820, 820), 100.0)
    return write_geotiff(tmp_path / "hills50.tif", 237600, 351750, 50.0, data)


def test_backdrop_shape(cfg, hills50):
    b = build_backdrop(cfg, hills50)
    assert b.shape == (801, 801) and b.dtype == np.uint16


def test_backdrop_outside_slice_is_true_height(cfg, hills50):
    assert build_backdrop(cfg, hills50)[0, 0] == 10000  # 100.0 m


def test_backdrop_inside_slice_is_sunk_10m(cfg, hills50):
    assert build_backdrop(cfg, hills50)[400, 400] == 9500  # origin: 90.0 m


def test_backdrop_just_outside_slice_is_not_sunk(cfg, hills50):
    # sample (400, 426) is X = 1300, outside bounds_e max (X = 1100)
    assert build_backdrop(cfg, hills50)[400, 426] == 10000


def test_backdrop_on_slice_boundary_is_not_sunk(cfg, hills50):
    # sample (400, 422) is X = 1100, exactly on bounds_e max
    assert build_backdrop(cfg, hills50)[400, 422] == 10000


def test_backdrop_void_is_sea_level(cfg, tmp_path):
    data = np.full((820, 820), -9999.0)
    void = write_geotiff(tmp_path / "void50.tif", 237600, 351750, 50.0, data)
    b = build_backdrop(cfg, void)
    assert b[0, 0] == 5000  # 0.0 m outside the slice
    assert b[400, 400] == 4500  # sunk 10 m inside it
