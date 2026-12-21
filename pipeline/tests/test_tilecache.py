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
