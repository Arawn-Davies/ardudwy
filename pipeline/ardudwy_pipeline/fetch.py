"""Checksum-verified downloads into a local cache, and VRT assembly."""

import hashlib
import time
import math
import os
import tomllib
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from osgeo import gdal

gdal.UseExceptions()

FIELDS = ("name", "url", "sha256", "licence", "attribution", "kind")
USER_AGENT = "ardudwy-pipeline"


@dataclass(frozen=True)
class Source:
    name: str
    url: str
    sha256: str
    licence: str
    attribution: str
    kind: str
    window: tuple[int, int, int, int] | None = None


class ChecksumError(Exception):
    pass


class FetchError(Exception):
    pass


def load_sources(path: Path) -> list[Source]:
    with open(path, "rb") as f:
        raw = tomllib.load(f)
    out = []
    for i, entry in enumerate(raw.get("source", [])):
        label = entry.get("name", f"#{i}")
        missing = [k for k in FIELDS if k not in entry]
        if missing:
            raise ValueError(f"source {label}: missing {', '.join(missing)}")
        window = tuple(entry["window"]) if "window" in entry else None
        out.append(Source(**{k: entry[k] for k in FIELDS}, window=window))
    return out


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _read_window(raster: str | Path, window: tuple[int, int, int, int], dest: str = ""):
    """Open `window` (e_min, n_min, e_max, n_max) of `raster`; write it to `dest` if given. Not written, it's a
    virtual raster over the source, read as it's asked for (a county's window is tens of GB: never held whole)."""
    e_min, n_min, e_max, n_max = window
    path = str(raster)
    if path.startswith(("http://", "https://")):
        path = "/vsicurl/" + path
    return gdal.Translate(
        dest,
        path,
        format="GTiff" if dest else "VRT",
        projWin=(e_min, n_max, e_max, n_min),
        creationOptions=["COMPRESS=DEFLATE", "TILED=YES"] if dest else None,
    )


# Rows read at a time: a whole strip of a remote raster's blocks (a COG's are 512 square) fetched together, not a
# row's handful of bytes from each block over and over (row by row, a county's window took days).
STRIP_ROWS = 512

# Reading a remote raster (/vsicurl): HTTP/2, ranges merged, a cache big enough for a strip of a county's width.
for _k, _v in {
    "GDAL_HTTP_VERSION": "2",
    "GDAL_HTTP_MULTIPLEX": "YES",
    "GDAL_HTTP_MERGE_CONSECUTIVE_RANGES": "YES",
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "GDAL_CACHEMAX": "1024",
    "CPL_VSIL_CURL_CHUNK_SIZE": str(4 * 1024 * 1024),
    "GDAL_HTTP_MAX_RETRY": "5",
    "GDAL_HTTP_RETRY_DELAY": "5",
}.items():
    if gdal.GetConfigOption(_k) is None:
        gdal.SetConfigOption(_k, _v)


def _pixels_sha256(ds) -> str:
    """The checksum of a raster's pixels: its size, then each row's values (little-endian f32), in order."""
    band = ds.GetRasterBand(1)
    w = ds.RasterXSize
    h = hashlib.sha256(f"{w}x{ds.RasterYSize}:".encode())
    for top in range(0, ds.RasterYSize, STRIP_ROWS):
        rows = min(STRIP_ROWS, ds.RasterYSize - top)
        strip = band.ReadAsArray(0, top, w, rows).astype("<f4")
        for r in range(rows):
            h.update(strip[r].tobytes())
    return h.hexdigest()


# England's LiDAR is the Environment Agency's WCS ("wcs:<endpoint>#<coverage id>"): it gives a few km square a
# request (2 km: yes; 4 km: refused), so a window comes in pieces this size (metres), several at once.
WCS_PIECE = 2000
WCS_AT_ONCE = 2  # (8 at once, and over hours 4, the Environment Agency answers "too many requests")


def _wcs_get(endpoint: str, coverage: str, box: tuple[int, int, int, int]) -> bytes:
    """One piece of a WCS coverage (E0, N0, E1, N1, British National Grid), as GeoTIFF bytes."""
    import urllib.parse
    import urllib.request

    e0, n0, e1, n1 = box
    query = urllib.parse.urlencode(
        [("service", "WCS"), ("version", "2.0.1"), ("request", "GetCoverage"), ("CoverageId", coverage), ("format", "image/tiff"), ("subset", f"E({e0},{e1})"), ("subset", f"N({n0},{n1})")]
    )
    import urllib.error

    tries = 10
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(f"{endpoint}?{query}", timeout=300) as r:
                data = r.read()
            if not data.startswith((b"II*\0", b"MM\0*")):
                raise OSError(f"WCS {coverage} {box}: not a GeoTIFF ({data[:80]!r})")
            return data
        except Exception as e:  # (anything: a dropped connection, a read cut short, a refusal, a page not a TIFF)
            if attempt == tries - 1:
                raise
            # waited for before asking again: as long as it says (too many requests), else longer each time
            after = e.headers.get("Retry-After") if isinstance(e, urllib.error.HTTPError) and e.headers else None
            time.sleep(float(after) if after and after.isdigit() else min(120.0, 2.0 * 2**attempt))
    raise AssertionError("unreachable")


def _wcs_window(url: str, window: tuple[int, int, int, int], dest: Path) -> Path:
    """`window` of a WCS coverage ("wcs:<endpoint>#<coverage id>") written to `dest`: in pieces, at once, joined."""
    from concurrent.futures import ThreadPoolExecutor

    endpoint, coverage = url[len("wcs:") :].split("#", 1)
    e0, n0, e1, n1 = window
    boxes = [(e, n, min(e + WCS_PIECE, e1), min(n + WCS_PIECE, n1)) for n in range(n0, n1, WCS_PIECE) for e in range(e0, e1, WCS_PIECE)]
    tmp = dest.with_name(f".{dest.name}.pieces")
    tmp.mkdir(parents=True, exist_ok=True)
    files = [tmp / f"{k}.tif" for k in range(len(boxes))]

    def one(k: int) -> None:
        # (a piece kept from a run that stopped part way isn't asked for again: written whole, then named)
        if files[k].exists():
            if _whole(files[k]):
                return
            files[k].unlink()  # (kept by a run that stopped, but not whole: fetched again)
        half = files[k].with_name(files[k].name + ".part")
        for attempt in range(10):
            half.write_bytes(_wcs_get(endpoint, coverage, boxes[k]))
            if _whole(half):
                break
            half.unlink()
            if attempt == 9:
                raise OSError(f"WCS {coverage} {boxes[k]}: never came whole")
            time.sleep(min(120.0, 2.0 * 2**attempt))
        os.replace(half, files[k])

    with ThreadPoolExecutor(WCS_AT_ONCE) as pool:
        list(pool.map(one, range(len(boxes))))
    mosaic = gdal.BuildVRT(str(tmp / "all.vrt"), [str(f) for f in files])
    part = dest.with_name(f".{dest.name}.part")
    out = gdal.Translate(str(part), mosaic, format="GTiff", outputType=gdal.GDT_Float32, projWin=(e0, n1, e1, n0), creationOptions=["COMPRESS=DEFLATE", "TILED=YES", "BIGTIFF=IF_SAFER"])
    out.FlushCache()
    out = mosaic = None
    os.replace(part, dest)
    _clear(tmp)
    return dest


def _whole(path: Path) -> bool:
    """Whether a GeoTIFF written reads whole: opened, and every row of it read (a file cut short isn't)."""
    try:
        ds = gdal.Open(str(path))
        if ds is None:
            return False
        band = ds.GetRasterBand(1)
        for top in range(0, ds.RasterYSize, STRIP_ROWS):
            if band.ReadAsArray(0, top, ds.RasterXSize, min(STRIP_ROWS, ds.RasterYSize - top)) is None:
                return False
        return True
    except Exception:
        return False


def _clear(tmp: Path) -> None:
    """A download's pieces, let go once it's whole (kept till then: a run that stops resumes from them)."""
    for f in tmp.iterdir():
        f.unlink()
    tmp.rmdir()


def download_window(raster: str | Path, window: tuple[int, int, int, int], dest: Path, parts: int = 16) -> Path:
    """`window` of `raster` written to `dest` (GeoTIFF), read as `parts` bands of rows at once: the LiDAR's server
    gives each connection half a MB a second, a county's window is tens of GB, and connections add up."""
    from concurrent.futures import ThreadPoolExecutor

    if str(raster).startswith("wcs:"):
        return _wcs_window(str(raster), window, dest)
    e0, n0, e1, n1 = window
    step = max(1, math.ceil((n1 - n0) / parts))
    bands = [(e0, max(n0, n1 - (i + 1) * step), e1, n1 - i * step) for i in range(parts) if n1 - i * step > n0]
    tmp = dest.with_name(f".{dest.name}.bands")
    tmp.mkdir(parents=True, exist_ok=True)
    files = [tmp / f"{i}.tif" for i in range(len(bands))]

    def one(k: int) -> None:
        # (a band kept from a run that stopped part way isn't read again; one that fails is tried again, a while on)
        if files[k].exists():
            if _whole(files[k]):
                return
            files[k].unlink()  # (kept by a run that stopped, but not whole: fetched again)
        half = files[k].with_name(files[k].name + ".part")
        for attempt in range(5):
            try:
                ds = _read_window(raster, bands[k], str(half))
                ds.FlushCache()
                ds = None
                if not _whole(half):
                    raise OSError(f"band {bands[k]} written short")
                break
            except Exception:
                if attempt == 4:
                    raise
                time.sleep(min(120.0, 5.0 * 2**attempt))
        os.replace(half, files[k])

    with ThreadPoolExecutor(len(bands)) as pool:
        list(pool.map(one, range(len(bands))))
    mosaic = gdal.BuildVRT(str(tmp / "all.vrt"), [str(f) for f in files])
    part = dest.with_name(f".{dest.name}.part")
    out = gdal.Translate(str(part), mosaic, format="GTiff", projWin=(e0, n1, e1, n0), creationOptions=["COMPRESS=DEFLATE", "TILED=YES", "BIGTIFF=IF_SAFER"])
    out.FlushCache()
    out = mosaic = None
    os.replace(part, dest)
    _clear(tmp)
    return dest


def window_sha256(raster: str | Path, window: tuple[int, int, int, int]) -> str:
    """Checksum of the pixel values inside `window`, independent of file encoding."""
    if str(raster).startswith("wcs:"):
        import tempfile

        with tempfile.TemporaryDirectory() as d:
            return _pixels_sha256(gdal.Open(str(_wcs_window(str(raster), window, Path(d) / "w.tif"))))
    return _pixels_sha256(_read_window(raster, window))


def _fetch_window(source: Source, cache_dir: Path) -> Path:
    dest = cache_dir / f"{source.name}.tif"
    if dest.exists():
        try:
            intact = _pixels_sha256(gdal.Open(str(dest))) == source.sha256
        except Exception:
            intact = False  # unreadable or truncated: fetch it again
        if intact:
            return dest
        dest.unlink()
    part = dest.with_name(f".{dest.name}.part")
    try:
        if str(source.url).startswith(("http://", "https://", "wcs:")):
            download_window(source.url, source.window, part)  # (in bands at once: see download_window)
        else:
            ds = _read_window(source.url, source.window, str(part))
            ds.FlushCache()
            ds = None
        got = _pixels_sha256(gdal.Open(str(part)))
        if got != source.sha256:
            raise ChecksumError(
                f"source {source.name}: sha256 {got} does not match expected {source.sha256}"
            )
        os.replace(part, dest)
    except ChecksumError:
        part.unlink(missing_ok=True)
        raise
    except Exception as exc:
        part.unlink(missing_ok=True)
        raise FetchError(f"source {source.name}: download failed: {exc}") from exc
    return dest


def cached_path(source: Source, cache_dir: Path) -> Path:
    suffix = "".join(Path(urlparse(source.url).path).suffixes[-1:])
    return cache_dir / f"{source.name}{suffix}"


def fetch(source: Source, cache_dir: Path) -> Path:
    """Return the cached file for `source`, downloading it if needed."""
    if "://" not in source.url and source.window is None:
        # A file kept in the repository: verify it where it is, never delete it.
        local = Path(source.url)
        if not local.exists():
            raise FetchError(f"source {source.name}: {local} does not exist")
        got = _sha256(local)
        if got != source.sha256:
            raise ChecksumError(
                f"source {source.name}: sha256 {got} does not match expected {source.sha256}"
            )
        return local
    cache_dir.mkdir(parents=True, exist_ok=True)
    if source.window is not None:
        return _fetch_window(source, cache_dir)
    dest = cached_path(source, cache_dir)
    if dest.exists():
        if _sha256(dest) == source.sha256:
            return dest
        dest.unlink()
    part = dest.with_name(f".{dest.name}.part")
    # asked again, a while on, whatever goes wrong: a dropped connection, a timeout, a download cut short (its
    # checksum then wrong: tried 3 times, as an upstream file that's really changed would never match)
    tries, mismatches = 8, 0
    for attempt in range(tries):
        try:
            req = urllib.request.Request(source.url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=300) as resp, open(part, "wb") as out:
                while chunk := resp.read(1 << 20):
                    out.write(chunk)
            got = _sha256(part)
            if got != source.sha256:
                raise ChecksumError(f"source {source.name}: sha256 {got} does not match expected {source.sha256}")
            os.replace(part, dest)
            return dest
        except ChecksumError:
            part.unlink(missing_ok=True)
            mismatches += 1
            if mismatches == 3:
                raise
        except Exception as exc:
            part.unlink(missing_ok=True)
            if attempt == tries - 1:
                raise FetchError(f"source {source.name}: download failed: {exc}") from exc
        time.sleep(min(120.0, 5.0 * 2**attempt))
    raise FetchError(f"source {source.name}: download failed")


def build_vrt(kind: str, files: list[Path], out: Path) -> Path:
    """Mosaic `files` (sorted by name) into a VRT in EPSG:27700."""
    ordered = [str(p) for p in sorted(files, key=lambda p: str(p))]
    if not ordered:
        raise ValueError(f"no files of kind {kind} to assemble")
    ds = gdal.BuildVRT(str(out), ordered, outputSRS="EPSG:27700")
    ds.FlushCache()
    ds = None
    return out


def terrain50_members(zip_path: Path, cfg) -> list[str]:
    """GDAL paths of the OS Terrain 50 grids under the backdrop and the region's bounds, read in place."""
    import io
    import zipfile

    from .grid import grid_ref_10km

    half = (cfg.backdrop_samples - 1) // 2 * cfg.backdrop_spacing
    # the backdrop's square and the region's bounds both (a county reaches past the backdrop: its far ground)
    e0, e1 = min(cfg.origin_e - half, cfg.bounds_e[0]), max(cfg.origin_e + half, cfg.bounds_e[1])
    n0, n1 = min(cfg.origin_n - half, cfg.bounds_n[0]), max(cfg.origin_n + half, cfg.bounds_n[1])
    wanted = {grid_ref_10km(e10 * 10000, n10 * 10000) for e10 in range(e0 // 10000, e1 // 10000 + 1) for n10 in range(n0 // 10000, n1 // 10000 + 1)}
    out = []
    with zipfile.ZipFile(zip_path) as outer:
        for member in sorted(outer.namelist()):
            name = Path(member).name
            if not name.endswith(".zip") or name.split("_")[0] not in wanted:
                continue
            with zipfile.ZipFile(io.BytesIO(outer.read(member))) as inner:
                for asc in sorted(n for n in inner.namelist() if n.lower().endswith(".asc")):
                    out.append(f"/vsizip/{{/vsizip/{{{zip_path}}}/{member}}}/{asc}")
    return out
