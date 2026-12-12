from pathlib import Path

from ardudwy_pipeline.config import load_config
from ardudwy_pipeline.grid import (
    bng_to_world,
    slice_tiles,
    tile_of,
    tile_origin_bng,
    world_to_bng,
)

CFG = load_config(Path("world.toml"))


def test_origin_maps_to_zero():
    assert bng_to_world(258100, 331250, CFG) == (0.0, 0.0)


def test_north_is_negative_z_east_is_positive_x():
    assert bng_to_world(258200, 331350, CFG) == (100.0, -100.0)


def test_round_trip():
    assert world_to_bng(*bng_to_world(257123.5, 330999.25, CFG), CFG) == (257123.5, 330999.25)


def test_tile_of_negative_and_edges():
    assert tile_of(0.0, 0.0, 256) == (0, 0)
    assert tile_of(-0.5, -0.5, 256) == (-1, -1)
    assert tile_of(256.0, 255.999, 256) == (1, 0)
    assert tile_of(-256.0, -257.0, 256) == (-1, -2)


def test_slice_tiles_cover_bounds():
    tiles = slice_tiles(CFG)
    assert len(tiles) == 110
    assert tiles[0] == (-6, -5)
    assert tiles[-1] == (4, 4)
    assert tiles[1] == (-5, -5)


def test_tile_origin_bng():
    assert tile_origin_bng(0, 0, CFG) == (258100, 331250)
    assert tile_origin_bng(-6, -5, CFG) == (256564, 332530)


def test_grid_ref_10km():
    from ardudwy_pipeline.grid import grid_ref_10km

    assert grid_ref_10km(258100, 331250) == "sh53"
    assert grid_ref_10km(538000, 181000) == "tq38"
    assert grid_ref_10km(0, 0) == "sv00"
