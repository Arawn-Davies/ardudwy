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
