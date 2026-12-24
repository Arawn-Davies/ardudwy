from dataclasses import replace

from ardudwy_pipeline.config import WorldConfig
from ardudwy_pipeline.grid import (
    bng_to_world,
    on_tiles,
    slice_tiles,
    split_on_tiles,
    tile_of,
    tile_origin_bng,
    world_to_bng,
)

# Harlech on its own, as the world was first built
CFG = WorldConfig(
    origin_e=258100, origin_n=331250, tile_size=256,
    bounds_e=(256800, 259200), bounds_n=(330200, 332400),
    backdrop_spacing=100, backdrop_samples=801,
)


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


def test_areas_take_the_tiles_of_each_rectangle_and_none_between():
    two = replace(CFG, areas=((258100, 331250 - 256, 258100 + 256, 331250), (258100 + 1024, 331250 - 256, 258100 + 1280, 331250)))
    assert slice_tiles(two) == [(0, 0), (4, 0)]


def test_without_areas_the_bounds_are_the_one_area():
    assert slice_tiles(replace(CFG, areas=())) == slice_tiles(CFG)


def test_on_tiles_keeps_a_margin_from_the_edge_of_the_tiles():
    one = replace(CFG, areas=((258100, 331250 - 256, 258100 + 256, 331250),))
    assert on_tiles(128, 128, one)
    assert not on_tiles(300, 128, one)
    assert not on_tiles(1, 128, one)  # within the edge margin
    assert on_tiles(1, 128, one, margin=0)


def test_a_line_running_off_the_tiles_and_back_is_split_into_the_parts_on_them():
    two = replace(CFG, areas=((258100, 331250 - 256, 258100 + 256, 331250), (258100 + 1024, 331250 - 256, 258100 + 1280, 331250)))
    runs = split_on_tiles([(10.0, 128.0), (1270.0, 128.0)], two)
    assert len(runs) == 2
    assert runs[0][0] == (10.0, 128.0)
    assert 240 < runs[0][-1][0] <= 252
    assert 1028 <= runs[1][0][0] < 1040
    assert runs[1][-1] == (1270.0, 128.0)


def test_a_world_beside_another_leaves_out_the_tiles_it_already_has(tmp_path):
    from ardudwy_pipeline.config import load_config

    def pack(name, bounds_e, origin_e, beside=""):
        (tmp_path / name).mkdir()
        path = tmp_path / name / "region.toml"
        path.write_text(
            f"origin_e = {origin_e}\norigin_n = 331250\ntile_size = 256\nbounds_e = {bounds_e}\nbounds_n = [331000, 331250]\n"
            f"backdrop_spacing = 100\nbackdrop_samples = 801\n{beside}"
        )
        return load_config(path)

    first = pack("first", [258100, 259000], 258100)
    alone = pack("alone", [258800, 259600], 258100)
    beside = pack("beside", [258800, 259600], 258100, 'beside = ["first"]\n')
    assert (3, 0) in slice_tiles(first) and (3, 0) in slice_tiles(alone)
    assert slice_tiles(beside) == [t for t in slice_tiles(alone) if t not in slice_tiles(first)] == [(4, 0), (5, 0)]
    # (their tiles must be the same squares)
    import pytest

    with pytest.raises(ValueError, match="same origin"):
        slice_tiles(pack("askew", [258800, 259600], 258200, 'beside = ["first"]\n'))
