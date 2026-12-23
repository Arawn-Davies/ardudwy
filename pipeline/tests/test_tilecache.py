from ardudwy_pipeline import tilecache


def test_the_code_key_can_be_given(monkeypatch):
    # (an edit that doesn't touch how a tile is made: the last run's key given, and its 139,025 tiles are kept)
    monkeypatch.delenv("ARDUDWY_CODE_KEY", raising=False)
    own = tilecache._code_key()
    assert len(own) == 64
    monkeypatch.setenv("ARDUDWY_CODE_KEY", "f" * 64)
    assert tilecache._code_key() == "f" * 64
    monkeypatch.setenv("ARDUDWY_CODE_KEY", "")
    assert tilecache._code_key() == own


def test_only_producers_invalidate_cached_tiles(tmp_path, monkeypatch):
    import shutil
    monkeypatch.delenv("ARDUDWY_CODE_KEY", raising=False)
    for path in tilecache.PACKAGE.glob("*.py"):
        shutil.copyfile(path, tmp_path / path.name)
    def keys():
        return {kind: tilecache._code_key(kind, tmp_path) for kind in tilecache.PRODUCERS}
    old = keys()
    (tmp_path / "roofs.py").write_text("changed = True")
    assert keys() == old
    with (tmp_path / "landcover.py").open("a") as f:
        f.write("\nnew_cover = True\n")
    assert {k for k, v in keys().items() if v != old[k]} == {"cover"}
    with (tmp_path / "levelling.py").open("a") as f:
        f.write("\nnew_level = True\n")
    assert {k for k, v in keys().items() if v != old[k]} == {"cover", "level"}
