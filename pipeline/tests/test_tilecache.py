from ardudwy_pipeline import tilecache
from ardudwy_pipeline.stagecache import _names as code_names


def test_the_code_key_can_be_given(monkeypatch):
    # (an edit that doesn't touch how a tile is made: the last run's key given, and its 139,025 tiles are kept)
    monkeypatch.delenv("ARDUDWY_CODE_KEY", raising=False)
    own = tilecache._code_key()
    assert len(own) == 64
    monkeypatch.setenv("ARDUDWY_CODE_KEY", "f" * 64)
    assert tilecache._code_key() == "f" * 64
    monkeypatch.setenv("ARDUDWY_CODE_KEY", "")
    assert tilecache._code_key() == own


def test_only_the_code_that_makes_a_tile_invalidates_it(tmp_path, monkeypatch):
    import shutil
    monkeypatch.delenv("ARDUDWY_CODE_KEY", raising=False)
    monkeypatch.setattr(tilecache, "SAME", {})
    for path in tilecache.PACKAGE.glob("*.py"):
        shutil.copyfile(path, tmp_path / path.name)
    def keys():
        code_names.cache_clear()
        return {kind: tilecache._code_key(kind, tmp_path) for kind in tilecache.PRODUCERS}
    def edit(name, was, now):
        text = (tmp_path / name).read_text()
        assert text.count(was) >= 1
        (tmp_path / name).write_text(text.replace(was, now, 1))
    old = keys()
    changed = lambda: {k for k, v in keys().items() if v != old[k]}
    (tmp_path / "roofs.py").write_text("changed = True")
    # beside what makes them, or no more than words: a comment, a docstring, a type
    edit("grid.py", "def slice_tiles(cfg: WorldConfig)", "def another():\n    return 1\n\n\ndef slice_tiles(cfg)")
    edit("landcover.py", "def build_landcover(", "# a comment\ndef build_landcover(")
    edit("terrain.py", "def encode_heights(", "UNUSED = 3\n\n\ndef encode_heights(")
    assert changed() == set()
    edit("landcover.py", "ROCK_SLOPE = ", "ROCK_SLOPE = 1 + ")
    assert changed() == {"cover"}
    edit("levelling.py", "def level_tile(", "def level_tile(another=None, *, ")
    assert changed() == {"cover", "level"}
    edit("terrain.py", "HEIGHT_SCALE = ", "HEIGHT_SCALE = 1 * ")
    assert changed() == {"height", "cover", "level"}
