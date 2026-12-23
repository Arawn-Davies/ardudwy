import hashlib

import pytest

from ardudwy_pipeline.fetch import ChecksumError, Source, fetch, load_sources


def make_origin(tmp_path, data=b"lidar bytes"):
    origin = tmp_path / "origin" / "tile.tif"
    origin.parent.mkdir()
    origin.write_bytes(data)
    return origin, hashlib.sha256(data).hexdigest()


def source_for(origin, sha):
    return Source("demo", origin.as_uri(), sha, "OGL-3.0", "Demo attribution", "dtm")


def test_fetch_downloads_and_verifies(tmp_path):
    origin, sha = make_origin(tmp_path)
    cache = tmp_path / "cache"
    got = fetch(source_for(origin, sha), cache)
    assert got.parent == cache
    assert hashlib.sha256(got.read_bytes()).hexdigest() == sha


def test_fetch_is_idempotent(tmp_path):
    origin, sha = make_origin(tmp_path)
    cache = tmp_path / "cache"
    first = fetch(source_for(origin, sha), cache)
    origin.unlink()
    assert fetch(source_for(origin, sha), cache) == first


def test_fetch_checksum_mismatch_raises_and_leaves_no_file(tmp_path):
    origin, _ = make_origin(tmp_path)
    cache = tmp_path / "cache"
    with pytest.raises(ChecksumError, match="demo"):
        fetch(source_for(origin, "0" * 64), cache)
    assert list(cache.iterdir()) == []


def test_fetch_replaces_corrupt_cached_file(tmp_path):
    origin, sha = make_origin(tmp_path)
    cache = tmp_path / "cache"
    good = fetch(source_for(origin, sha), cache)
    good.write_bytes(b"truncated")
    again = fetch(source_for(origin, sha), cache)
    assert hashlib.sha256(again.read_bytes()).hexdigest() == sha


def test_fetch_unreachable_source_names_it_and_leaves_no_file(tmp_path):
    cache = tmp_path / "cache"
    missing = (tmp_path / "nope.tif").as_uri()
    with pytest.raises(Exception, match="demo"):
        fetch(Source("demo", missing, "0" * 64, "OGL-3.0", "x", "dtm"), cache)
    assert list(cache.iterdir()) == []


def test_load_sources_reads_entries_in_order(tmp_path):
    p = tmp_path / "sources.toml"
    p.write_text(
        '[[source]]\nname = "b"\nurl = "u1"\nsha256 = "s1"\nlicence = "OGL-3.0"\n'
        'attribution = "A"\nkind = "dtm"\n'
        '[[source]]\nname = "a"\nurl = "u2"\nsha256 = "s2"\nlicence = "OGL-3.0"\n'
        'attribution = "B"\nkind = "terrain50"\n'
    )
    assert [s.name for s in load_sources(p)] == ["b", "a"]


def test_load_sources_requires_every_field(tmp_path):
    p = tmp_path / "sources.toml"
    p.write_text('[[source]]\nname = "demo"\nurl = "u"\nlicence = "x"\nattribution = "y"\nkind = "dtm"\n')
    with pytest.raises(ValueError, match="demo.*sha256"):
        load_sources(p)


def window_source(raster, sha, window=(258000, 331200, 258004, 331203)):
    return Source("win", str(raster), sha, "OGL-3.0", "x", "dtm", window)


def test_fetch_window_extracts_only_the_window(plane, tmp_path):
    from osgeo import gdal

    from ardudwy_pipeline.fetch import window_sha256

    cache = tmp_path / "cache"
    sha = window_sha256(plane, (258000, 331200, 258004, 331203))
    got = fetch(window_source(plane, sha), cache)
    ds = gdal.Open(str(got))
    assert (ds.RasterXSize, ds.RasterYSize) == (4, 3)
    gt = ds.GetGeoTransform()
    assert (gt[0], gt[3], gt[1]) == (258000.0, 331203.0, 1.0)


def test_fetch_window_checksum_mismatch_leaves_no_file(plane, tmp_path):
    cache = tmp_path / "cache"
    with pytest.raises(ChecksumError, match="win"):
        fetch(window_source(plane, "0" * 64), cache)
    assert list(cache.iterdir()) == []


def test_fetch_window_is_idempotent(plane, tmp_path):
    from ardudwy_pipeline.fetch import window_sha256

    cache = tmp_path / "cache"
    sha = window_sha256(plane, (258000, 331200, 258004, 331203))
    first = fetch(window_source(plane, sha), cache)
    plane.unlink()
    assert fetch(window_source(plane, sha), cache) == first


def test_load_sources_reads_optional_window(tmp_path):
    p = tmp_path / "sources.toml"
    p.write_text(
        '[[source]]\nname = "w"\nurl = "u"\nsha256 = "s"\nlicence = "OGL-3.0"\n'
        'attribution = "A"\nkind = "dtm"\nwindow = [1, 2, 3, 4]\n'
    )
    assert load_sources(p)[0].window == (1, 2, 3, 4)


def test_terrain50_members_selects_tiles_under_the_backdrop(cfg, tmp_path):
    import io
    import zipfile

    from ardudwy_pipeline.fetch import terrain50_members

    def inner(name):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr(f"{name.upper()}.asc", "ncols 1\n")
            z.writestr(f"{name.upper()}.gml", "<x/>")
        return buf.getvalue()

    outer = tmp_path / "terrain50"
    with zipfile.ZipFile(outer, "w") as z:
        for name in ("sh53", "sh75", "tq38"):
            z.writestr(f"data/{name[:2]}/{name}_OST50GRID_20260529.zip", inner(name))
    got = terrain50_members(outer, cfg)
    assert got == [
        f"/vsizip/{{/vsizip/{{{outer}}}/data/sh/sh53_OST50GRID_20260529.zip}}/SH53.asc",
        f"/vsizip/{{/vsizip/{{{outer}}}/data/sh/sh75_OST50GRID_20260529.zip}}/SH75.asc",
    ]


@pytest.mark.parametrize("junk", [b"", b"not a tiff", None])
def test_fetch_window_repairs_a_corrupt_cached_file(plane, tmp_path, junk):
    from ardudwy_pipeline.fetch import window_sha256

    cache = tmp_path / "cache"
    window = (258000, 331200, 258004, 331203)
    sha = window_sha256(plane, window)
    good = fetch(window_source(plane, sha), cache)
    data = good.read_bytes()
    good.write_bytes(data[: len(data) // 2] if junk is None else junk)
    again = fetch(window_source(plane, sha), cache)
    assert window_sha256(again, window) == sha


def test_fetch_local_repo_file_is_verified_in_place(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "data").mkdir()
    f = tmp_path / "data" / "snap.json"
    f.write_bytes(b"{}")
    sha = hashlib.sha256(b"{}").hexdigest()
    got = fetch(Source("osm", "data/snap.json", sha, "ODbL-1.0", "x", "osm"), tmp_path / "cache")
    assert got.resolve() == f.resolve()


def test_fetch_local_repo_file_mismatch_raises_and_keeps_the_file(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    f = tmp_path / "snap.json"
    f.write_bytes(b"{}")
    with pytest.raises(ChecksumError, match="osm"):
        fetch(Source("osm", "snap.json", "0" * 64, "ODbL-1.0", "x", "osm"), tmp_path / "cache")
    assert f.exists()


def test_a_window_checksum_streams_the_window_never_holding_it_whole(plane, monkeypatch):
    """A county's window is tens of GB: its checksum reads it row by row (a virtual raster), not into memory."""
    from osgeo import gdal

    from ardudwy_pipeline import fetch
    from ardudwy_pipeline.fetch import window_sha256

    window = (258000, 331200, 258004, 331203)
    formats = []
    translate = gdal.Translate

    def spy(dest, src, **kw):
        formats.append(kw.get("format"))
        return translate(dest, src, **kw)

    monkeypatch.setattr(fetch.gdal, "Translate", spy)
    sha = window_sha256(plane, window)
    assert formats == ["VRT"]
    monkeypatch.setattr(fetch.gdal, "Translate", translate)
    # the same checksum as the pixels read whole
    assert sha == fetch._pixels_sha256(gdal.Translate("", str(plane), format="MEM", projWin=(window[0], window[3], window[2], window[1])))


def test_a_checksum_read_in_strips_of_rows_is_the_row_by_row_one(tmp_path):
    """Read a strip of rows at a time (a remote raster's blocks fetched together), hashed row by row: the same."""
    import hashlib

    import numpy as np
    from osgeo import gdal

    from ardudwy_pipeline import fetch

    ds = gdal.GetDriverByName("MEM").Create("", 37, 1100, 1, gdal.GDT_Float32)
    ds.GetRasterBand(1).WriteArray(np.arange(37 * 1100, dtype="<f4").reshape(1100, 37) * 0.37)
    band = ds.GetRasterBand(1)
    h = hashlib.sha256(b"37x1100:")
    for row in range(1100):
        h.update(band.ReadAsArray(0, row, 37, 1).astype("<f4").tobytes())
    assert fetch._pixels_sha256(ds) == h.hexdigest()
    assert fetch.STRIP_ROWS > 1


def test_a_window_downloaded_in_bands_at_once_is_the_window_read_whole(plane, tmp_path):
    from ardudwy_pipeline.fetch import download_window, window_sha256

    window = (258000, 331200, 258004, 331203)
    (tmp_path / "out").mkdir()
    dest = download_window(plane, window, tmp_path / "out" / "w.tif", parts=3)
    from osgeo import gdal

    from ardudwy_pipeline.fetch import _pixels_sha256

    assert _pixels_sha256(gdal.Open(str(dest))) == window_sha256(plane, window)
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == ["w.tif"]  # (its bands cleared away)


def test_a_wcs_window_comes_in_pieces_and_is_the_window_of_the_coverage(plane, tmp_path, monkeypatch):
    """England's LiDAR (the Environment Agency's WCS, a few km a request): the window asked for in pieces, at
    once, joined: the same pixels as the coverage's own window."""
    from osgeo import gdal

    from ardudwy_pipeline import fetch

    asked = []

    def fake_get(endpoint, coverage, box):
        asked.append((endpoint, coverage, box))
        e0, n0, e1, n1 = box
        out = tmp_path / f"piece-{e0}-{n0}.tif"
        gdal.Translate(str(out), str(plane), format="GTiff", projWin=(e0, n1, e1, n0))
        return out.read_bytes()

    monkeypatch.setattr(fetch, "_wcs_get", fake_get)
    monkeypatch.setattr(fetch, "WCS_PIECE", 100)
    window = (258000, 331200, 258250, 331390)
    (tmp_path / "out").mkdir()
    dest = fetch.download_window("wcs:https://example.test/wcs#cov-1", window, tmp_path / "out" / "w.tif")
    assert {(e, c) for e, c, _ in asked} == {("https://example.test/wcs", "cov-1")}
    assert len(asked) == 3 * 2  # (250 m by 190 m in 100 m pieces)
    assert fetch._pixels_sha256(gdal.Open(str(dest))) == fetch.window_sha256(plane, window)
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == ["w.tif"]
    # and its checksum, asked of the WCS itself, the same
    assert fetch.window_sha256("wcs:https://example.test/wcs#cov-1", window) == fetch.window_sha256(plane, window)


def test_a_wcs_that_says_too_many_requests_is_waited_for_and_asked_again(monkeypatch):
    import io
    import urllib.error

    from ardudwy_pipeline import fetch

    answers = [429, 429, 200]
    waits = []

    class Reply(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def urlopen(url, timeout=0):
        code = answers.pop(0)
        if code != 200:
            raise urllib.error.HTTPError(url, code, "Too Many Requests", {"Retry-After": "7"} if not waits else {}, None)
        return Reply(b"II*\0rest-of-a-tiff")

    monkeypatch.setattr("urllib.request.urlopen", urlopen)
    monkeypatch.setattr(fetch.time, "sleep", waits.append)
    assert fetch._wcs_get("https://example.test/wcs", "cov", (0, 0, 10, 10)).startswith(b"II*\0")
    assert waits[0] == 7  # (as it asked)
    assert waits[1] > 0 and len(waits) == 2
    assert fetch.WCS_AT_ONCE <= 4


def test_a_wcs_window_that_fails_part_way_keeps_its_pieces_and_a_second_run_asks_only_for_the_rest(plane, tmp_path, monkeypatch):
    from osgeo import gdal

    from ardudwy_pipeline import fetch

    asked = []
    broken = {"on": True}

    def fake_get(endpoint, coverage, box):
        asked.append(box)
        if broken["on"] and len(asked) == 4:
            raise OSError("the server went away")
        e0, n0, e1, n1 = box
        out = tmp_path / f"piece-{e0}-{n0}.tif"
        gdal.Translate(str(out), str(plane), format="GTiff", projWin=(e0, n1, e1, n0))
        return out.read_bytes()

    monkeypatch.setattr(fetch, "_wcs_get", fake_get)
    monkeypatch.setattr(fetch, "WCS_PIECE", 100)
    monkeypatch.setattr(fetch, "WCS_AT_ONCE", 1)
    window = (258000, 331200, 258250, 331390)
    (tmp_path / "out").mkdir()
    import pytest

    with pytest.raises(OSError):
        fetch.download_window("wcs:https://example.test/wcs#cov", window, tmp_path / "out" / "w.tif")
    got = set(asked[:3]) | set(asked[4:])  # (all but the fourth, which failed)
    first = len(asked)
    broken["on"] = False
    dest = fetch.download_window("wcs:https://example.test/wcs#cov", window, tmp_path / "out" / "w.tif")
    again = asked[first:]
    assert not got & set(again)  # (none it had kept asked for again)
    assert asked[3] in again and len(set(asked)) == 6
    assert fetch._pixels_sha256(gdal.Open(str(dest))) == fetch.window_sha256(plane, window)
    assert sorted(p.name for p in (tmp_path / "out").iterdir()) == ["w.tif"]


def test_a_band_that_fails_is_tried_again_and_kept_bands_are_not_fetched_again(plane, tmp_path, monkeypatch):
    from ardudwy_pipeline import fetch

    calls = []
    real = fetch._read_window

    def flaky(raster, window, dest=""):
        calls.append(window)
        if len(calls) == 2:
            raise RuntimeError("Cannot read offset/size for strile")
        return real(raster, window, dest)

    monkeypatch.setattr(fetch, "_read_window", flaky)
    monkeypatch.setattr(fetch.time, "sleep", lambda s: None)
    window = (258000, 331200, 258004, 331203)
    (tmp_path / "out").mkdir()
    dest = fetch.download_window(plane, window, tmp_path / "out" / "w.tif", parts=3)
    assert len(calls) == 4  # (three bands, one of them twice)
    from osgeo import gdal

    assert fetch._pixels_sha256(gdal.Open(str(dest))) == fetch.window_sha256(plane, window)


def test_a_wcs_piece_cut_short_or_failing_any_way_is_asked_for_again(plane, tmp_path, monkeypatch):
    """Whatever goes wrong with a piece (a read cut short, a broken TIFF, any exception), it's asked for again; and
    a piece is kept only once it reads whole."""
    import http.client

    from osgeo import gdal

    from ardudwy_pipeline import fetch

    whole = tmp_path / "whole.tif"
    gdal.Translate(str(whole), str(plane), format="GTiff", projWin=(258000, 331300, 258100, 331200))
    good = whole.read_bytes()
    answers = [http.client.IncompleteRead(b"II*\0"), ValueError("odd"), good[: len(good) // 2], good]

    def urlopen(url, timeout=0):
        a = answers.pop(0)
        if isinstance(a, Exception):
            raise a

        class Reply:
            def __enter__(self):
                return self

            def __exit__(self, *e):
                return False

            def read(self):
                return a

        return Reply()

    monkeypatch.setattr("urllib.request.urlopen", urlopen)
    monkeypatch.setattr(fetch.time, "sleep", lambda s: None)
    (tmp_path / "out").mkdir()
    dest = fetch.download_window("wcs:https://example.test/wcs#cov", (258000, 331200, 258100, 331300), tmp_path / "out" / "w.tif")
    assert answers == []
    assert fetch._pixels_sha256(gdal.Open(str(dest))) == fetch.window_sha256(plane, (258000, 331200, 258100, 331300))


def test_a_band_written_short_is_read_again(plane, tmp_path, monkeypatch):
    from ardudwy_pipeline import fetch

    real = fetch._read_window
    n = {"calls": 0}

    def short(raster, window, dest=""):
        n["calls"] += 1
        ds = real(raster, window, dest)
        if n["calls"] == 1 and dest:
            ds = None
            Path(dest).write_bytes(Path(dest).read_bytes()[:200])  # (cut short on the way to the disk)
            from osgeo import gdal

            return gdal.Open(str(plane))
        return ds

    from pathlib import Path

    monkeypatch.setattr(fetch, "_read_window", short)
    monkeypatch.setattr(fetch.time, "sleep", lambda s: None)
    (tmp_path / "out").mkdir()
    window = (258000, 331200, 258004, 331203)
    dest = fetch.download_window(plane, window, tmp_path / "out" / "w.tif", parts=1)
    assert n["calls"] == 2
    from osgeo import gdal

    assert fetch._pixels_sha256(gdal.Open(str(dest))) == fetch.window_sha256(plane, window)


def test_a_kept_piece_that_doesnt_read_whole_is_fetched_again(plane, tmp_path, monkeypatch):
    from osgeo import gdal

    from ardudwy_pipeline import fetch

    asked = []

    def fake_get(endpoint, coverage, box):
        asked.append(box)
        e0, n0, e1, n1 = box
        out = tmp_path / f"piece-{e0}-{n0}.tif"
        gdal.Translate(str(out), str(plane), format="GTiff", projWin=(e0, n1, e1, n0))
        return out.read_bytes()

    monkeypatch.setattr(fetch, "_wcs_get", fake_get)
    monkeypatch.setattr(fetch, "WCS_PIECE", 100)
    (tmp_path / "out").mkdir()
    dest = tmp_path / "out" / "w.tif"
    pieces = tmp_path / "out" / ".w.tif.pieces"
    pieces.mkdir()
    (pieces / "0.tif").write_bytes(b"II*\0 a piece cut short by an earlier run")
    window = (258000, 331200, 258200, 331300)
    fetch.download_window("wcs:https://example.test/wcs#cov", window, dest)
    assert len(asked) == 2  # (the broken one fetched again, with the other)
    assert fetch._pixels_sha256(gdal.Open(str(dest))) == fetch.window_sha256(plane, window)


def test_a_download_that_drops_part_way_is_tried_again(tmp_path, monkeypatch):
    import hashlib
    import io

    from ardudwy_pipeline import fetch as f

    body = b"terrain50 zip bytes" * 1000
    sha = hashlib.sha256(body).hexdigest()
    answers = [ConnectionResetError("reset"), body[:500], body]

    class Reply(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def urlopen(req, timeout=0):
        a = answers.pop(0)
        if isinstance(a, BaseException):
            raise a
        return Reply(a)

    monkeypatch.setattr(f.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(f.time, "sleep", lambda s: None)
    got = fetch(Source("t50", "https://example.test/t50.zip", sha, "OGL-3.0", "x", "terrain50"), tmp_path / "cache")
    assert got.read_bytes() == body and answers == []


def test_terrain50_members_cover_the_regions_bounds_beyond_the_backdrop(cfg, tmp_path):
    # a county-sized region reaches past the backdrop's square (Rhyl, Wrexham): its far ground needs Terrain 50 too
    import dataclasses
    import io
    import zipfile

    from ardudwy_pipeline.fetch import terrain50_members

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("SJ38.asc", "ncols 1\n")
    outer = tmp_path / "terrain50"
    with zipfile.ZipFile(outer, "w") as z:
        z.writestr("data/sj/sj38_OST50GRID_20260529.zip", buf.getvalue())
    wide = dataclasses.replace(cfg, bounds_e=(cfg.bounds_e[0], 340000), bounds_n=(cfg.bounds_n[0], 390000))
    assert terrain50_members(outer, wide) == [f"/vsizip/{{/vsizip/{{{outer}}}/data/sj/sj38_OST50GRID_20260529.zip}}/SJ38.asc"]
