from pathlib import Path

from ardudwy_pipeline.__main__ import world_out


def test_a_regions_world_is_written_under_its_own_path():
    assert world_out("gogledd-cymru") == Path("public/regions/gogledd-cymru")


import pytest

from ardudwy_pipeline.__main__ import load_region, main, parse_args


def test_the_default_region_is_todays_world():
    cfg, pack = load_region("gogledd-cymru")
    assert (cfg.origin_e, cfg.origin_n, cfg.tile_size) == (258100, 331250, 256)
    # Ardudwy's 34, and Phase 3's: Cadair Idris and Dolgellau, then the north coast (five towns, the A487 and the A55)
    # the whole of Gogledd Cymru: the towns and Ynys Mon, and every 10 km square of land between (its six counties)
    assert len(cfg.areas) == 134
    assert (222000, 363000, 266000, 396000) in cfg.areas and (318000, 339000, 324500, 345000) in cfg.areas
    assert (cfg.bounds_e, cfg.bounds_n) == ((215000, 350000), (293000, 396000))
    assert (269000, 310500, 275500, 319500) in cfg.areas and (246000, 360000, 251500, 365500) in cfg.areas
    assert pack == Path("regions/gogledd-cymru")


def test_an_unknown_region_is_refused_by_name(tmp_path):
    with pytest.raises(ValueError, match="nowhere-land"):
        load_region("nowhere-land", tmp_path)


def test_a_region_id_is_lower_case_letters_digits_and_dashes(tmp_path):
    with pytest.raises(ValueError, match="region id"):
        load_region("../etc", tmp_path)


def test_the_region_argument_picks_the_pack_either_side_of_the_command():
    assert parse_args(["build"]) == ("build", "gogledd-cymru")
    assert parse_args(["--region", "test-x", "places"]) == ("places", "test-x")
    assert parse_args(["railway", "--region", "test-x"]) == ("railway", "test-x")
    assert parse_args(["nonsense"]) is None
    assert parse_args(["build", "--region"]) is None
    assert main(["nonsense"]) == 2
