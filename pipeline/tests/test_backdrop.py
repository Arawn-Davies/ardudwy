import numpy as np
import pytest

from ardudwy_pipeline.backdrop import build_backdrop
from ardudwy_pipeline.terrain import decode_heights
from fixtures import write_geotiff

# With world.toml: 801 samples at 100 m; sample (j, i) is X = (i - 400) * 100,
# Z = (j - 400) * 100. Detailed tiles cover X -1536..1280, Z -1280..1280.
TILES_WEST_E, TILES_NORTH_N = 258100 - 1536, 331250 + 1280


def t50(tmp_path, value, name="t50.tif"):
    """50 m raster covering the whole backdrop square."""
    data = np.full((1640, 1640), float(value))
    return write_geotiff(tmp_path / name, 217100, 372250, 50.0, data)


def dtm(tmp_path, data=None):
    """4 m raster exactly covering the detailed tiles, 50.0 m unless given."""
    if data is None:
        data = np.full((640, 704), 50.0)
    return write_geotiff(tmp_path / "dtm.tif", TILES_WEST_E, TILES_NORTH_N, 4.0, data)


def test_backdrop_shape(cfg, tmp_path):
    b = build_backdrop(cfg, t50(tmp_path, 100), dtm(tmp_path))
    assert b.shape == (801, 801) and b.dtype == np.uint16


def test_backdrop_away_from_tiles_is_true_height(cfg, tmp_path):
    b = build_backdrop(cfg, t50(tmp_path, 100), dtm(tmp_path))
    assert b[0, 0] == 10000  # 100.0 m
    assert b[400, 414] == 10000  # X = 1400: more than one cell beyond the tiles


def test_backdrop_under_tiles_sits_5m_below_the_lowest_ground_nearby(cfg, tmp_path):
    b = build_backdrop(cfg, t50(tmp_path, 100), dtm(tmp_path))
    assert b[400, 400] == 7250  # ground 50.0 m -> 45.0 m


def test_backdrop_first_ring_outside_tiles_is_lowered_too(cfg, tmp_path):
    # X = 1300 is outside the tiles (edge at 1280) but its cell reaches under them
    b = build_backdrop(cfg, t50(tmp_path, 100), dtm(tmp_path))
    assert b[400, 413] == 7250


def test_backdrop_follows_a_pit_within_one_cell(cfg, tmp_path):
    data = np.full((640, 704), 50.0)
    # pit at X -50..50, Z 500..560 (20.0 m): rows (1280+500)/4.., cols (1536-50)/4..
    data[445:460, 371:397] = 20.0
    b = build_backdrop(cfg, t50(tmp_path, 100), dtm(tmp_path, data))
    assert b[405, 400] == 5750  # X 0, Z 500: in the pit -> 15.0 m
    assert b[406, 401] == 5750  # X 100, Z 600: pit is within one cell
    assert b[405, 402] == 7250  # X 200, Z 500: pit is more than one cell away


def test_backdrop_never_raised_above_its_own_height(cfg, tmp_path):
    b = build_backdrop(cfg, t50(tmp_path, 30), dtm(tmp_path))
    assert b[400, 400] == 6500  # backdrop 30.0 m is already below ground - 5


def test_backdrop_treats_lidar_voids_at_sea_as_sea_bed(cfg, tmp_path):
    b = build_backdrop(cfg, t50(tmp_path, 0), dtm(tmp_path, np.full((640, 704), -9999.0)))
    assert b[400, 400] == 4600  # sea bed -3.0 m, less 5 m


def test_backdrop_where_there_is_no_lidar_on_land_follows_terrain50(cfg, tmp_path):
    # no 1 m LiDAR over hills (an area built from Terrain 50 alone, or a gap between areas): not the sea bed
    b = build_backdrop(cfg, t50(tmp_path, 100), dtm(tmp_path, np.full((640, 704), -9999.0)))
    assert decode_heights(np.array([b[400, 400]]))[0] == pytest.approx(95.0, abs=0.1)  # 100 m, less 5 m


def test_backdrop_drowns_flat_tidal_water(cfg, tmp_path):
    b = build_backdrop(cfg, t50(tmp_path, 0.6), dtm(tmp_path))
    assert b[0, 0] == 4850  # -3.0 m, below the sea surface
    assert b[200, 600] == 4850


def test_backdrop_void_is_sea_bed(cfg, tmp_path):
    b = build_backdrop(cfg, t50(tmp_path, -9999.0), dtm(tmp_path))
    assert b[0, 0] == 4850


def test_backdrop_keeps_low_sloping_land(cfg, tmp_path):
    cols = np.arange(1640, dtype=np.float64)
    data = np.tile(0.2 + 0.0005 * cols, (1640, 1))  # 0.2 .. 1.02 m, rising eastwards
    land = write_geotiff(tmp_path / "low.tif", 217100, 372250, 50.0, data)
    b = build_backdrop(cfg, land, dtm(tmp_path))
    assert b[0, 0] > 5000 and b[0, 800] > b[0, 0]


def test_backdrop_in_a_gap_between_areas_keeps_its_own_height(cfg, tmp_path):
    # two areas with a gap between them (no tiles at X 0): the backdrop there isn't lowered under the tiles'
    # ground (it sank below the sea in the gaps, the bounding box taking them in)
    from dataclasses import replace

    gapped = replace(cfg, areas=((256800, 330200, 257300, 332400), (258700, 330200, 259200, 332400)))
    b = build_backdrop(gapped, t50(tmp_path, 100), dtm(tmp_path))
    assert decode_heights(np.array([b[400, 400]]))[0] == pytest.approx(100.0, abs=0.1)  # untouched
    assert decode_heights(np.array([b[400, 400 - 12]]))[0] == pytest.approx(45.0, abs=0.1)  # X -1200, under a tile: 50 m less 5


def test_backdrop_low_ground_joined_to_the_sea_goes_under_it():
    from ardudwy_pipeline.backdrop import drown_foreshore
    from ardudwy_pipeline.terrain import SEA_BED

    # sea | a sloping foreshore (0.5..1.2 m) | a 5 m dune | low land behind it (0.8 m)
    row = np.array([SEA_BED, 0.5, 0.9, 1.2, 5.0, 0.8, 0.8])
    out = drown_foreshore(np.tile(row, (3, 1)).astype(np.float32))
    assert (out[1, :4] == SEA_BED).all()  # the foreshore: sea
    assert out[1, 4] == 5.0 and (out[1, 5:] == 0.8).all()  # the dune, and the land behind it, kept


def test_backdrop_in_strips_is_the_whole_ones_own(cfg, tmp_path, monkeypatch):
    """The lowest ground is read a strip of rows at a time (six counties at 4 m were 869 million cells, held several
    times over: 20 GB, and the build was killed): the same backdrop, whatever the strip."""
    from ardudwy_pipeline import backdrop

    rng = np.random.default_rng(7)
    data = 40 + 30 * rng.random((640, 704))
    data[100:140, 200:260] = -9999.0  # (a gap in the LiDAR: Terrain 50's there)
    ground, land = dtm(tmp_path, data), t50(tmp_path, 60)
    cells = []
    real = backdrop.sample_grid

    def spy(raster, e0, n0, spacing, cols, rows, *a, **k):
        if spacing == backdrop.FLOOR_CELL:
            cells.append(cols * rows)
        return real(raster, e0, n0, spacing, cols, rows, *a, **k)

    monkeypatch.setattr(backdrop, "sample_grid", spy)
    monkeypatch.setattr(backdrop, "STRIP_ROWS", 10_000)
    whole = build_backdrop(cfg, land, ground)
    most = max(cells)
    for strip in (1, 7):
        cells.clear()
        monkeypatch.setattr(backdrop, "STRIP_ROWS", strip)
        assert np.array_equal(build_backdrop(cfg, land, ground), whole)
        assert max(cells) < most / 2
