import numpy as np
import pytest

from ardudwy_pipeline.config import load_config
from ardudwy_pipeline.ease import CLOSE, REACH, lift, shared_edge, write_ease
from ardudwy_pipeline.grid import on_tiles, slice_tiles, split_on_tiles, tile_near
from ardudwy_pipeline.terrain import ease_path, ease_under, encode_heights, forget_eases, sample_grid
from fixtures import write_geotiff


def pack(root, name, bounds_e, bounds_n, origin, more=""):
    (root / name).mkdir()
    (root / name / "region.toml").write_text(
        f"origin_e = {origin[0]}\norigin_n = {origin[1]}\ntile_size = 256\nbounds_e = {bounds_e}\nbounds_n = {bounds_n}\n"
        f"backdrop_spacing = 100\nbackdrop_samples = 801\n{more}"
    )
    return load_config(root / name / "region.toml")


JOINED = '[[joined]]\nregion = "east"\neast = 2560\nsouth = 256\n'


@pytest.fixture
def worlds(tmp_path):
    """A world of 10 x 4 tiles and a bit, and one of its own origin set down over its last column and beyond."""
    pack(tmp_path, "east", [500000, 500512], [299488, 300000], (500000, 300000))
    return tmp_path, pack(tmp_path, "west", [100000, 102600], [198976, 200000], (100000, 200000), JOINED)


def test_a_joined_world_keeps_its_own_tiles(worlds):
    _, west = worlds
    tiles = slice_tiles(west)
    # (its last 40 m reach a column the other has in rows 1 and 2 only)
    assert (10, 0) in tiles and (10, 3) in tiles
    assert (10, 1) not in tiles and (10, 2) not in tiles and (9, 1) in tiles


def test_a_world_set_down_part_way_across_a_tile_is_refused(tmp_path):
    pack(tmp_path, "east", [500000, 500512], [299488, 300000], (500000, 300000))
    with pytest.raises(ValueError, match="whole number"):
        slice_tiles(pack(tmp_path, "west", [100000, 102600], [198976, 200000], (100000, 200000), JOINED.replace("256\n", "100\n")))


def test_roads_run_just_over_an_edge_a_neighbour_goes_on_from(worlds):
    _, west = worlds
    assert not on_tiles(2558, 400, west)
    assert on_tiles(2558, 400, west, over=True) and on_tiles(2567, 400, west, over=True)
    assert not on_tiles(2570, 400, west, over=True)
    assert tile_near(2567, 400, west) == (9, 1)
    ((x, _), *_, (end, _)), = split_on_tiles([(2400.0, 400.0), (2700.0, 400.0)], west)
    assert x == 2400.0 and 2564 <= end <= 2568
    # not off the world, where there's nothing to meet
    ((_, _), *_, (end, _)), = split_on_tiles([(100.0, 400.0), (-100.0, 400.0)], west)
    assert end >= 4


def test_the_lift_closes_the_gap_at_the_edge_and_fades_out_from_it():
    d = 20 + 5 * np.sin(np.arange(3000) / 40.0)
    up = lift(d)
    edge = REACH // 4
    assert np.allclose(up[REACH : REACH + 3000, edge], d, atol=0.01)
    assert np.allclose(up[REACH : REACH + 3000, edge + 5], d, atol=0.01)  # (and carried on past it)
    assert np.abs(up[:, 0]).max() == 0 and np.abs(up[0]).max() < 0.01 and np.abs(up[-1]).max() < 0.01
    # no step anywhere: across, it climbs no more steeply than a hill
    assert np.abs(np.diff(up[:, : edge - CLOSE // 4], axis=1)).max() / 4 < 0.03


def test_the_two_worlds_meet_at_the_same_height(worlds, tmp_path):
    _, west = worlds
    out = tmp_path / "built"
    for tz in (0, 1):
        for tx in (0, 1):
            folder = out / "tiles" / f"{tx}_{tz}"
            folder.mkdir(parents=True)
            z = np.arange(257)[:, None] + 256 * tz
            encode_heights(np.broadcast_to(80 + z / 50, (257, 257))).astype("<u2").tofile(folder / "height.bin")
    dtm = write_geotiff(tmp_path / "west.dtm.vrt", 99000, 201000, 4.0, np.full((1000, 1200), 60.0))
    assert shared_edge(west_only(west), west.joined[0]) == (9, 1, 2)
    before = sample_grid(dtm, 100000 + 2560, 200000 - 256, 1.0, 1, 513)
    assert np.allclose(before, 60)
    write_ease(west_only(west), dtm, dtm, lambda region: out)
    at = lambda e, n: float(sample_grid(dtm, e, n, 1.0, 1, 1)[0, 0])  # noqa: E731
    assert at(102560, 199744) == pytest.approx(80, abs=0.05)
    assert at(102560, 199744 - 400) == pytest.approx(88, abs=0.05)
    assert at(101000, 199500) == pytest.approx(60, abs=0.01)
    assert 60 < at(101800, 199500) < 85
    # and what's cached knows of it: only the ground it reaches
    assert ease_under(dtm) and ease_under(dtm, 102000, 199000, 102256, 199256)
    assert ease_under(dtm, 100000, 199000, 100256, 199256) is None
    ease_path(dtm).unlink()
    forget_eases()
    assert ease_under(dtm) is None


def west_only(cfg):
    """The world without the scraps of its last column north and south of the other."""
    from dataclasses import replace

    return replace(cfg, bounds_e=(100000, 102560))


def test_the_snapshots_unwanted_ways_are_left_out(tmp_path):
    import json

    from ardudwy_pipeline.osm import load_snapshot

    ways = [{"id": k, "points": [[0, 0], [1, 1]], "tags": {}} for k in (1, 2, 3)]
    (tmp_path / "osm.json").write_text(json.dumps({"crs": "EPSG:27700", "ways": ways, "places": []}))
    (tmp_path / "osm-additions.json").write_text(json.dumps({"crs": "EPSG:27700", "without": [2], "ways": [{**ways[0], "id": -1}]}))
    assert [w["id"] for w in load_snapshot(tmp_path / "osm.json")["ways"]] == [1, 3, -1]
