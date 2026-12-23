from ardudwy_pipeline.stagecache import kept


def test_a_stage_is_made_once_for_its_inputs_and_again_for_others(tmp_path):
    made = []

    def make(v):
        made.append(v)
        return [{"id": v, "points": [1.5, 2.25]}]

    assert kept(tmp_path, "buildings", ["a", 1], lambda: make(1)) == [{"id": 1, "points": [1.5, 2.25]}]
    assert kept(tmp_path, "buildings", ["a", 1], lambda: make(2)) == [{"id": 1, "points": [1.5, 2.25]}]
    assert made == [1]
    assert kept(tmp_path, "buildings", ["a", 2], lambda: make(3))[0]["id"] == 3
    assert made == [1, 3]


def test_a_kept_stage_cut_short_is_made_again(tmp_path):
    kept(tmp_path, "buildings", ["a"], lambda: [1, 2, 3])
    for f in (tmp_path / "stages").iterdir():
        f.write_bytes(f.read_bytes()[:5])
    assert kept(tmp_path, "buildings", ["a"], lambda: [4]) == [4]


def test_without_a_cache_the_stage_is_just_made(tmp_path):
    assert kept(None, "buildings", ["a"], lambda: [4]) == [4]


def test_the_code_a_stage_uses_is_its_modules_and_all_they_import(tmp_path):
    from ardudwy_pipeline.stagecache import code_of

    for name, text in {"a": "from .b import x\n", "b": "def f():\n    from .c import y\n", "c": "y = 1\n", "d": "z = 1\n"}.items():
        (tmp_path / f"{name}.py").write_text(text)
    first = code_of("a", package=tmp_path)
    (tmp_path / "d.py").write_text("z = 2\n")  # (nothing of a's)
    assert code_of("a", package=tmp_path) == first
    (tmp_path / "c.py").write_text("y = 2\n")  # (imported inside a function of what a imports)
    assert code_of("a", package=tmp_path) != first
