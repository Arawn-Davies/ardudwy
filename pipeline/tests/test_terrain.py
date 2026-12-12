import numpy as np

from ardudwy_pipeline.terrain import (
    build_tile,
    decode_heights,
    encode_heights,
    fill_voids,
    sample_grid,
)
from fixtures import write_geotiff


def test_encode_decode_round_trip_within_1cm():
    m = np.array([-100.0, 0.0, 12.34, 1085.0], dtype=np.float32)
    assert np.allclose(decode_heights(encode_heights(m)), m, atol=0.01)


def test_encode_clamps():
    assert encode_heights(np.array([-500.0, 5000.0])).tolist() == [0, 65535]


def test_encode_zero_is_5000():
    assert encode_heights(np.array([0.0])).tolist() == [5000]


def test_sample_grid_hits_integer_coordinates(plane):
    g = sample_grid(plane, 258100, 331250, 1.0, 3, 2)
    assert g.shape == (2, 3)
    assert np.allclose(g[0], [0.0, 0.1, 0.2], atol=1e-4)


def test_sample_grid_outside_raster_is_nan(plane):
    assert np.isnan(sample_grid(plane, 100000, 100000, 1.0, 2, 2)).all()


def test_sample_grid_nodata_is_nan(tmp_path):
    data = np.full((10, 10), -9999.0, dtype=np.float32)
    r = write_geotiff(tmp_path / "void.tif", 258095, 331255, 1.0, data)
    assert np.isnan(sample_grid(r, 258100, 331250, 1.0, 2, 2)).all()


def test_fill_voids_order():
    p = np.array([1.0, np.nan], dtype=np.float32)
    f = np.array([9.0, 7.0], dtype=np.float32)
    assert fill_voids(p, f).tolist() == [1.0, 7.0]


def test_fill_voids_drowns_tidal_fallback_below_the_sea():
    # OS Terrain 50 flattens tidal water to a constant such as +0.6 m; a void
    # filled from it must end up under water, not as a shelf of land.
    p = np.array([np.nan, np.nan, np.nan], dtype=np.float32)
    f = np.array([0.6, -1.3, np.nan], dtype=np.float32)
    assert fill_voids(p, f).tolist() == [-3.0, -3.0, -3.0]


def test_fill_voids_keeps_real_low_lidar():
    p = np.array([0.6, -2.2], dtype=np.float32)
    f = np.array([9.0, 9.0], dtype=np.float32)
    assert np.allclose(fill_voids(p, f), [0.6, -2.2])


def test_build_tile_shape_and_values(cfg, plane, flat50):
    t = build_tile(0, 0, cfg, plane, flat50)
    assert t.shape == (257, 257) and t.dtype == np.uint16
    assert t[0, 0] == 5000  # 0.0 m at the origin
    assert t[0, 200] == 6000  # 20.0 m, 200 m east


def test_build_tile_falls_back_where_lidar_missing(cfg, plane, flat50):
    t = build_tile(0, 0, cfg, plane, flat50)
    assert t[256, 0] == 5350  # 256 m south is outside `plane`; 7.0 m from flat50


def test_neighbouring_tiles_share_edge(cfg, plane, flat50):
    a = build_tile(0, 0, cfg, plane, flat50)
    b = build_tile(1, 0, cfg, plane, flat50)
    assert (a[:, 256] == b[:, 0]).all()


def test_tile_void_percent_full_coverage_is_zero(cfg, tmp_path):
    from ardudwy_pipeline.terrain import tile_void_percent

    full = write_geotiff(tmp_path / "full.tif", 258090, 331260, 1.0, np.ones((276, 276)))
    assert tile_void_percent(0, 0, cfg, full) == 0.0


def test_tile_void_percent_no_coverage_is_hundred(cfg, plane):
    from ardudwy_pipeline.terrain import tile_void_percent

    assert tile_void_percent(-6, -5, cfg, plane) == 100.0


def test_build_tile_void_over_tidal_water_is_below_the_lidar_edge(cfg, plane, tmp_path):
    tidal = write_geotiff(tmp_path / "tidal.tif", 257800, 331500, 50.0, np.full((14, 18), 0.6))
    t = build_tile(0, 0, cfg, plane, tidal)
    assert t[256, 0] == 4850  # -3.0 m: under the sea, not a 0.6 m shelf
