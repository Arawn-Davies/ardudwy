"""Fast bake regression checks. Run python3 -m unittest discover -s ports."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import bake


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
        bake.DEPS.write_text(json.dumps([str(self.vector)]))
        self.old = dict(inputs=self.keys(), outputs=bake.inventory(self.out))

    def keys(self):
        return bake.inputs(self.world, "test", self.extras, "desktop", 2)

    def dirty(self):
        return bake.plan(self.old, self.keys(), bake.inventory(self.out), bake.TARGETS, False)

    def test_dependencies(self):
        self.assertEqual(self.dirty(), [])
        Path("ports/build/extras.json").write_text("other region")
        (self.world / "map.png").write_text("output")
        self.assertEqual(self.dirty(), [])
        self.vector.write_text("changed")
        self.assertEqual(self.dirty(), ["map"])
        self.vector.write_text("map")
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

    def test_only_complete_matching_shards_survive_a_retry(self):
        calls = []
        def run(dest, k):
            calls.append(k)
            (dest / "floor-s1.bin").write_bytes(b"floor")
            if len(calls) == 1:
                raise RuntimeError("cancelled")
            (dest / "shard-1.units").write_bytes(b"units")
            (dest / "shard-1.json").write_text('{"parts":[{"file":"pack.s1.bin"}]}')
            (dest / "pack.s1.bin").write_bytes(b"geometry")
        folder = Path("shard")
        def attempt(key="inputs"):
            bake.checkpoint(folder, key, run, 1, False)
        with self.assertRaises(RuntimeError):
            attempt()
        attempt()
        attempt()
        self.assertEqual(len(calls), 2)
        (folder / "pack.s1.bin").write_bytes(b"")
        attempt()
        attempt("edited")
        self.assertEqual(len(calls), 4)
