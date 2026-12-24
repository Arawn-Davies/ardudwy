"""Fast bake regression checks. Run python3 -m unittest discover -s ports."""
from array import array
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import bake
from bakeblocks import block_keys


class IncrementalBake(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(folder.name)
        self.world = Path("public/regions/test")
        self.world.mkdir(parents=True)
        self.out = Path("ports/build/world-test")
        self.out.mkdir(parents=True)
        self.extras = Path("ports/build/extras-test.json")
        self.vector = Path("ports/core/js/mapVector.ts")
        self.vector.parent.mkdir(parents=True)
        self.vector.write_text("map")
        self.code(map="map")
        self.old = dict(inputs=self.keys(), outputs=bake.inventory(self.out))

    def code(self, **hashes):
        """The bundle's sources by hash, as the vite build leaves them."""
        at = dict(map=str(self.vector), world="src/world/world.ts", picture="ports/core/js/mapRaster.ts", other="regions/other/index.ts")
        bake.DEPS.write_text(json.dumps({at[k]: v for k, v in hashes.items()}))
        bake.JOINED.write_text(json.dumps([at["picture"]]))

    def keys(self):
        return bake.inputs(self.world, "test", self.extras, "desktop")

    def dirty(self):
        return bake.plan(self.old, self.keys(), bake.inventory(self.out), bake.TARGETS, False)

    def test_dependencies(self):
        self.assertEqual(self.dirty(), [])
        Path("ports/build/extras.json").write_text("other region")
        (self.world / "map.png").write_text("output")
        self.assertEqual(self.dirty(), [])
        self.code(map="changed")
        self.assertEqual(self.dirty(), ["map"])
        self.code(map="map")
        (self.world / "places.json").write_text("{}")
        self.assertEqual(self.dirty(), ["places"])
        self.extras.write_text("[]")
        self.assertEqual(self.dirty(), ["geometry", "places"])

    def test_replace_via_symlink_and_preserve_unchanged_pack(self):
        (self.out / "pack.bin").write_bytes(b"old")
        (self.out / "map-shapes.bin").write_bytes(b"map")
        link = Path("alias")
        link.symlink_to(self.out)
        stage = Path("stage")
        stage.mkdir()
        bake.link_tree(link.resolve(), stage, ["map"])
        self.assertFalse((stage / "map-shapes.bin").exists())
        (stage / "map-shapes.bin").write_bytes(b"new")
        bake.exchange(stage, link.resolve())
        self.assertTrue(link.is_symlink())
        self.assertEqual((stage / "map-shapes.bin").read_bytes(), b"map")
        self.assertEqual((link / "map-shapes.bin").read_bytes(), b"new")
        self.assertTrue((stage / "pack.bin").samefile(link / "pack.bin"))

    def test_code_that_reaches_a_block_and_code_that_doesnt(self):
        self.code(world="1", picture="1", map="1", other="1")
        was = self.keys()["geometry"]
        self.code(world="1", picture="2", map="2", other="2")
        now = self.keys()["geometry"]
        self.assertEqual(now["blocks"], was["blocks"])
        self.assertNotEqual(now["code"], was["code"])  # (the whole map's picture is made again)
        self.code(world="2", picture="1", map="1", other="1")
        self.assertNotEqual(self.keys()["geometry"]["blocks"], was["blocks"])
        self.code(world="1", picture="2", map="1", other="1")
        bake.JOINED.unlink()  # (not known: taken to reach every block)
        self.assertNotEqual(self.keys()["geometry"]["blocks"], was["blocks"])

    def test_only_whole_matching_blocks_survive_a_retry(self):
        calls = []
        def run(dest, block):
            calls.append(block)
            (dest / f"floor-b{block}.bin").write_bytes(b"floor")
            if len(calls) == 1:
                raise RuntimeError("cancelled")
            (dest / f"block-{block}.units").write_bytes(b"units")
            (dest / f"block-{block}.json").write_text(json.dumps(dict(parts=[dict(file=f"pack.b{block}.bin")])))
            (dest / f"pack.b{block}.bin").write_bytes(b"geometry")
        store = Path("blocks")
        def attempt(**keys):
            bake.bake_blocks({"0_0": "a", "1_0": "b", **keys}, store, run, 1, False)
        with self.assertRaises(RuntimeError):
            attempt()
        self.assertEqual(len(calls), 1)  # (the rest left alone)
        attempt()
        self.assertEqual(len(calls), 3)
        attempt()
        self.assertEqual(len(calls), 3)  # (all kept)
        attempt(**{"1_0": "edited"})
        self.assertEqual(calls[3:], ["1_0"])
        (store / "0_0" / "pack.b0_0.bin").write_bytes(b"")
        attempt(**{"1_0": "edited"})
        self.assertEqual(calls[4:], ["0_0"])


class WhatABlockIsMadeFrom(unittest.TestCase):
    """bakeblocks.py: three blocks in a row, a road and trees in the first."""

    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.world = Path(folder.name)
        self.tiles = [(tx, 0) for tx in range(0, 192, 8)]
        self.ground = {t: 1 for t in self.tiles}
        self.roads = {(0, 0): [dict(n=5, id="a", points=[1, 1])], (11, 0): [dict(n=9, id="b", points=[2, 2])]}
        self.trees = {(0, 0): [3, 4]}
        self.write()

    def write(self):
        put = lambda name, data: ((self.world / name).parent.mkdir(parents=True, exist_ok=True), (self.world / name).write_bytes(data if isinstance(data, bytes) else json.dumps(data).encode()))
        put("backdrop/height.bin", b"far off")
        put("coarse.bin", b"".join(bytes([self.ground[t]] * 2) for t in self.tiles))
        sectors = sorted({(x // 16, z // 16) for x, z in self.tiles})
        for x, z in self.tiles:
            put(f"tiles/{x}_{z}/height.bin", bytes([self.ground[x, z]] * 8))
        for s in sectors:
            put(f"sectors/{s[0]}_{s[1]}/roads.json", dict(roads=self.roads.get(s, [])))
            put(f"sectors/{s[0]}_{s[1]}/trees.bin", b"trees")
            put(f"sectors/{s[0]}_{s[1]}/trees.idx", array("I", self.trees.get(s, [])).tobytes())
        put("manifest.json", dict(tileSize=256, tiles=[dict(tx=x, tz=z, file=f"tiles/{x}_{z}/height.bin") for x, z in self.tiles], coarse=dict(file="coarse.bin"),
                                  backdrop=dict(file="backdrop/height.bin"), structures=[], roads=dict(file="roads.json"), sectors=dict(size=4096, list=sectors, layers=["roads"])))

    def keys(self, common="code"):
        self.write()
        return block_keys(self.world, common, self.world / "digests.json")

    def changed(self, was):
        now = self.keys()
        return sorted(k for k in {*was, *now} if was.get(k) != now.get(k))

    def test_written_again_the_same_is_no_change(self):
        was = self.keys()
        self.assertEqual(sorted(was), ["0_0", "1_0", "2_0"])
        self.assertEqual(self.changed(was), [])
        self.assertEqual(sorted(k for k, v in self.keys("other code").items() if v != was[k]), ["0_0", "1_0", "2_0"])

    def test_only_the_blocks_a_change_reaches(self):
        was = self.keys()
        self.ground[24, 0] = 2  # (well inside the first)
        self.assertEqual(self.changed(was), ["0_0"])
        was = self.keys()
        self.ground[72, 0] = 2  # (the second's, and within the first's margin)
        self.assertEqual(self.changed(was), ["0_0", "1_0"])
        was = self.keys()
        self.roads[11, 0][0]["points"] = [3, 3]
        self.assertEqual(self.changed(was), ["2_0"])

    def test_a_road_or_a_tree_added_elsewhere_only_renumbers(self):
        was = self.keys()
        self.roads[11, 0][0]["n"] = 10
        self.roads[0, 0][0]["n"] = 6
        self.trees[0, 0] = [30, 40]
        self.assertEqual(self.changed(was), [])
        self.trees[0, 0] = [40, 30]
        self.assertEqual(self.changed(was), ["0_0"])

    def test_a_new_tile_far_away_changes_no_other_block(self):
        was = self.keys()
        self.tiles.append((400, 0))
        self.ground[400, 0] = 1
        self.assertEqual(self.changed(was), ["6_0"])
