import json
import struct

from ardudwy_pipeline.sectors import SECTOR, write_sectors


def _world(tmp_path):
    out = tmp_path / "world"
    out.mkdir()
    (out / "manifest.json").write_text(json.dumps({"version": 1, "tileSize": 256, "tiles": [], "roads": {"file": "roads.json"}, "buildings": {"file": "buildings.json"}, "barriers": {"file": "barriers.json"}, "water": {"file": "water.json"}, "vegetation": {"tree": {"file": "vegetation/trees.bin"}}}))
    # a road along x from one sector into the next; a short one in the first; buildings and a wall each side
    roads = [
        {"id": "1:0", "kind": "primary", "width": 6, "points": [100, 100, SECTOR + 500, 100]},
        {"id": "2:0", "kind": "residential", "width": 4, "points": [200, 300, 260, 300]},
    ]
    (out / "roads.json").write_text(json.dumps({"roads": roads, "source": "s", "licence": "l"}))
    (out / "buildings.json").write_text(json.dumps({"buildings": [{"id": 5, "points": [10, 10, 20, 10, 20, 20], "base": 0, "top": 5}, {"id": 6, "points": [SECTOR + 10, 10, SECTOR + 20, 10, SECTOR + 20, 20], "base": 0, "top": 5}]}))
    (out / "barriers.json").write_text(json.dumps({"barriers": [{"id": "9:0", "kind": "wall", "points": [-50, 50, 50, 50]}]}))
    (out / "water.json").write_text(json.dumps({"water": []}))
    (out / "vegetation").mkdir()
    (out / "vegetation" / "trees.bin").write_bytes(struct.pack("<9f", 5, 0, 1, SECTOR + 5, 0, 1, 7, 0, 1))
    return out


def test_each_sector_holds_what_touches_it_whole_and_where_it_was_in_the_map(tmp_path):
    out = _world(tmp_path)
    write_sectors(out)
    man = json.loads((out / "manifest.json").read_text())
    assert man["sectors"]["size"] == SECTOR
    assert sorted(map(tuple, man["sectors"]["list"])) == [(-1, 0), (0, 0), (1, 0)]
    first = json.loads((out / "sectors" / "0_0" / "roads.json").read_text())["roads"]
    second = json.loads((out / "sectors" / "1_0" / "roads.json").read_text())["roads"]
    # the long road whole in both sectors it crosses, with its place in the map's list; the short one in its own
    assert [(r["id"], r["n"]) for r in first] == [("1:0", 0), ("2:0", 1)]
    assert [(r["id"], r["n"]) for r in second] == [("1:0", 0)]
    assert second[0]["points"] == [100, 100, SECTOR + 500, 100]
    # a wall across the sectors' edge at x 0: in both
    assert [b["id"] for b in json.loads((out / "sectors" / "-1_0" / "barriers.json").read_text())["barriers"]] == ["9:0"]
    # a building by its middle: in one
    assert [b["id"] for b in json.loads((out / "sectors" / "1_0" / "buildings.json").read_text())["buildings"]] == [6]
    # trees by where they stand, with their places in the map's list
    trees0 = (out / "sectors" / "0_0" / "trees.bin").read_bytes()
    assert struct.unpack("<6f", trees0) == (5, 0, 1, 7, 0, 1)
    assert struct.unpack("<2I", (out / "sectors" / "0_0" / "trees.idx").read_bytes()) == (0, 2)
    # every layer's file in every sector, empty where there's nothing
    assert json.loads((out / "sectors" / "-1_0" / "buildings.json").read_text())["buildings"] == []
    assert (out / "sectors" / "-1_0" / "trees.bin").read_bytes() == b""


def _with_coarse(out, tiles):
    """`out`'s manifest given `tiles` (tx, tz) and a coarse level: each tile's 65x65 heights k*10000 + row*65 + col
    (mod 65536), its 33x33 cover k + row + col (mod 256)."""
    man = json.loads((out / "manifest.json").read_text())
    man["tiles"] = [{"tx": tx, "tz": tz, "height": f"tiles/{tx}_{tz}/height.bin"} for tx, tz in tiles]
    man["coarse"] = {"file": "coarse.bin", "samples": 65, "stride": 4, "cover": {"file": "coarse_cover.bin", "samples": 33}}
    (out / "manifest.json").write_text(json.dumps(man))
    (out / "coarse.bin").write_bytes(b"".join(struct.pack("<4225H", *[(k * 10000 + i) % 65536 for i in range(65 * 65)]) for k in range(len(tiles))))
    (out / "coarse_cover.bin").write_bytes(b"".join(bytes((k + r + c) % 256 for r in range(33) for c in range(33)) for k in range(len(tiles))))
    return out


def test_far_level_is_every_fourth_coarse_sample_of_every_tile(tmp_path):
    out = _with_coarse(_world(tmp_path), [(0, 0), (3, -2), (-1, 5)])
    write_sectors(out)
    man = json.loads((out / "manifest.json").read_text())
    assert man["far"] == {"file": "far.bin", "samples": 17, "cover": {"file": "far_cover.bin", "samples": 17}}
    far = struct.unpack("<867H", (out / "far.bin").read_bytes())
    for k in range(3):
        for r in range(17):
            for c in range(17):
                assert far[k * 289 + r * 17 + c] == (k * 10000 + (r * 4) * 65 + c * 4) % 65536
    cover = (out / "far_cover.bin").read_bytes()
    assert len(cover) == 3 * 289
    assert cover[1 * 289 + 5 * 17 + 7] == (1 + 10 + 14) % 256


def test_each_tile_in_one_sector_with_its_coarse_rows(tmp_path):
    per = SECTOR // 256
    # a tile at a sector's last column, one at the next sector's first, one where nothing else is (a sector of its own)
    tiles = [(0, 0), (per - 1, 0), (per, 0), (5 * per + 2, -3 * per)]
    out = _with_coarse(_world(tmp_path), tiles)
    write_sectors(out)
    man = json.loads((out / "manifest.json").read_text())
    assert "coarse" in man["sectors"]["layers"]
    assert [5, -3] in man["sectors"]["list"]
    whole = (out / "coarse.bin").read_bytes()
    seen = []
    for s in man["sectors"]["list"]:
        d = out / "sectors" / f"{s[0]}_{s[1]}"
        held = [tuple(t) for t in json.loads((d / "tiles.json").read_text())["tiles"]]
        seen += held
        assert all(tx // per == s[0] and tz // per == s[1] for tx, tz in held)
        rows = (d / "coarse.bin").read_bytes()
        assert rows == b"".join(whole[tiles.index(t) * 8450 : (tiles.index(t) + 1) * 8450] for t in held)
        assert len((d / "coarse_cover.bin").read_bytes()) == len(held) * 1089
    assert sorted(seen) == sorted(tiles)


def test_no_coarse_no_far(tmp_path):
    out = _world(tmp_path)
    write_sectors(out)
    man = json.loads((out / "manifest.json").read_text())
    assert "far" not in man and "coarse" not in man["sectors"]["layers"]
    assert not (out / "far.bin").exists()


def test_a_plant_is_in_the_sector_where_it_stands_not_where_its_height_puts_it(tmp_path):
    # (a plant is x, z, height: read as x, y, z, every tree went in the row its height is in, row 0, and three
    # sectors of the six counties held a whole column of the map's woods each)
    out = _world(tmp_path)
    (out / "vegetation" / "trees.bin").write_bytes(struct.pack("<6f", 5, SECTOR + 7, 12, 9, -3, 6))
    write_sectors(out)
    assert struct.unpack("<3f", (out / "sectors" / "0_1" / "trees.bin").read_bytes()) == (5, SECTOR + 7, 12)
    assert struct.unpack("<I", (out / "sectors" / "0_1" / "trees.idx").read_bytes()) == (0,)
    assert struct.unpack("<3f", (out / "sectors" / "0_-1" / "trees.bin").read_bytes()) == (9, -3, 6)
