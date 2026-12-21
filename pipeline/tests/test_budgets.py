from ardudwy_pipeline.budgets import Budgets, over_budget


def _world(tmp_path, sizes: dict[str, int]):
    """A built world with files of the given sizes (paths under it)."""
    out = tmp_path / "world"
    for rel, n in sizes.items():
        p = out / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b"\0" * n)
    return out


SMALL = Budgets(sector_file={"roads.json": 100, "trees.bin": 400}, sector_file_other=50, sector_total=450, tile_file=200)


def test_a_world_within_its_budgets_has_nothing_over(tmp_path):
    out = _world(tmp_path, {"sectors/0_0/roads.json": 100, "sectors/0_0/trees.bin": 300, "sectors/0_0/water.json": 50, "tiles/0_0/height.bin": 200})
    assert over_budget(out, SMALL) == []


def test_a_sector_file_over_its_budget_is_named_with_both_sizes(tmp_path):
    out = _world(tmp_path, {"sectors/1_-2/roads.json": 101, "sectors/0_0/trees.bin": 400})
    assert over_budget(out, SMALL) == ["sectors/1_-2/roads.json: 101 bytes, over its 100"]


def test_a_file_no_budget_names_has_the_others_budget(tmp_path):
    out = _world(tmp_path, {"sectors/0_0/water.json": 51})
    assert over_budget(out, SMALL) == ["sectors/0_0/water.json: 51 bytes, over its 50"]


def test_a_sector_whose_files_together_are_over_is_named(tmp_path):
    out = _world(tmp_path, {"sectors/3_4/roads.json": 100, "sectors/3_4/trees.bin": 400})
    assert over_budget(out, SMALL) == ["sectors/3_4: 500 bytes in all, over its 450"]


def test_a_tile_file_over_its_budget_is_named(tmp_path):
    out = _world(tmp_path, {"tiles/-3_7/height.bin": 201, "tiles/-3_7/cover.bin": 10})
    assert over_budget(out, SMALL) == ["tiles/-3_7/height.bin: 201 bytes, over its 200"]


def test_todays_budgets_hold_todays_biggest_files_with_room():
    b = Budgets()
    # today's biggest (Ardudwy, 2026-12-20): trees.bin 7.2 MB, roads.json 0.7 MB, a tile's height 132 KB
    assert b.sector_file["trees.bin"] >= 2 * 7_183_932
    assert b.sector_file["roads.json"] >= 2 * 695_151
    assert b.tile_file >= 2 * 132_098
    # a full sector's 4 m ground: 16 x 16 tiles of 65 x 65 heights (u16), and their 33 x 33 cover
    assert b.sector_file["coarse.bin"] >= 256 * 65 * 65 * 2
    assert b.sector_file["coarse_cover.bin"] >= 256 * 33 * 33


def test_a_city_centre_sector_has_room_for_its_buildings_and_roads():
    """Leicester's centre packs 5 MB of buildings into one sector (Gwynedd's biggest is a fraction): a city's files
    get 8 MB; the sector's total (what's held in memory) stays as it was."""
    from ardudwy_pipeline.budgets import Budgets

    b = Budgets()
    assert b.sector_file["buildings.json"] == 8 * 1024 * 1024 and b.sector_file["roads.json"] == 8 * 1024 * 1024
    assert b.sector_total == 48 * 1024 * 1024
