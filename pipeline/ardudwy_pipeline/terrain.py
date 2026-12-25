"""Height encoding, raster sampling, void filling and terrain tile building."""

import hashlib
import math
from functools import lru_cache
from pathlib import Path

import numpy as np
from osgeo import gdal

from .config import WorldConfig
from .geometry import inside, inside_area
from .grid import tile_origin_bng

gdal.UseExceptions()

HEIGHT_SCALE = 0.02
HEIGHT_OFFSET = -100.0
SEA_LEVEL = 0.0
# OS Terrain 50 flattens tidal water to an arbitrary constant per 10 km square
# (e.g. +0.6 m off Harlech). Anything filled from it at or below this height is
# water, and is put on the sea bed so it sits below the sea surface and below
# the seaward edge of the LiDAR.
TIDAL_MAX = 1.5
SEA_BED = -3.0


def encode_heights(metres: np.ndarray) -> np.ndarray:
    v = np.rint((np.asarray(metres, dtype=np.float64) - HEIGHT_OFFSET) / HEIGHT_SCALE)
    return np.clip(v, 0, 65535).astype(np.uint16)


def decode_heights(values: np.ndarray) -> np.ndarray:
    return (np.asarray(values, dtype=np.float64) * HEIGHT_SCALE + HEIGHT_OFFSET).astype(np.float32)


def sample_grid(
    raster: Path,
    e0: float,
    n0: float,
    spacing: float,
    cols: int,
    rows: int,
    resample: str = "bilinear",
    held=None,
) -> np.ndarray:
    """Samples of `raster`; (j, i) is at E = e0 + i*spacing, N = n0 - j*spacing.

    Bilinear by default; `resample="min"` gives the lowest value in the
    spacing-sized cell centred on each sample. NaN where the raster has no
    data or does not reach. A region's mosaics come with its ease added (ease.py).
    `held`: the raster's own cells round here, already read (held_cells), to sample in its place.
    """
    half = spacing / 2.0
    bounds = (
        e0 - half,
        n0 - (rows - 1) * spacing - half,
        e0 + (cols - 1) * spacing + half,
        n0 + half,
    )
    ds = gdal.Warp(
        "",
        held or str(raster),
        format="MEM",
        outputBounds=bounds,
        width=cols,
        height=rows,
        resampleAlg=resample,
        outputType=gdal.GDT_Float32,
        dstNodata=float("nan"),
    )
    out = ds.GetRasterBand(1).ReadAsArray().astype(np.float32)
    ds = None
    ease = _ease_of(str(raster))
    if ease is not None:
        path, (e_lo, n_lo, e_hi, n_hi), _ = ease
        if bounds[0] < e_hi and bounds[2] > e_lo and bounds[1] < n_hi and bounds[3] > n_lo:
            lift = gdal.Warp("", path, format="MEM", outputBounds=bounds, width=cols, height=rows, resampleAlg="bilinear", dstNodata=float("nan"))
            out += np.nan_to_num(lift.GetRasterBand(1).ReadAsArray().astype(np.float32), nan=0.0)
    return out


def held_cells(raster: Path, box: tuple[float, float, float, float]):
    """A raster's own cells over a box (e, n lowest, then highest) and three either side, in memory, for sample_grid to
    sample in its place; None where it has none there."""
    ds = gdal.Open(str(raster))
    e, de, _, n, _, dn = ds.GetGeoTransform()
    i0, i1 = max(0, math.floor((box[0] - e) / de) - 3), min(ds.RasterXSize, math.ceil((box[2] - e) / de) + 3)
    j0, j1 = max(0, math.floor((box[3] - n) / dn) - 3), min(ds.RasterYSize, math.ceil((box[1] - n) / dn) + 3)
    return gdal.Translate("", ds, format="MEM", srcWin=[i0, j0, i1 - i0, j1 - j0]) if i1 > i0 and j1 > j0 else None


def ease_path(raster: Path) -> Path:
    """Where a region's ease (ease.py) is kept, for its mosaics (`<region>.<kind>.vrt`)."""
    return Path(raster).with_name(Path(raster).name.split(".")[0] + ".ease.tif")


@lru_cache(maxsize=None)
def _ease_of(raster: str) -> tuple[str, tuple[float, float, float, float], str] | None:
    """A mosaic's ease, where its region has one: its path, bounds (e, n lowest, then highest) and checksum."""
    path = ease_path(Path(raster))
    if not raster.endswith(".vrt") or not path.exists():
        return None
    ds = gdal.Open(str(path))
    e, de, _, n, _, dn = ds.GetGeoTransform()
    bounds = (e, n + dn * ds.RasterYSize, e + de * ds.RasterXSize, n)
    return str(path), bounds, hashlib.sha256(path.read_bytes()).hexdigest()


def forget_eases() -> None:
    """After one's written or taken away."""
    _ease_of.cache_clear()


def ease_under(raster: Path, e0: float = -np.inf, n0: float = -np.inf, e1: float = np.inf, n1: float = np.inf) -> str | None:
    """The checksum of the ease that alters this mosaic's heights in a box (anywhere), if one does."""
    ease = _ease_of(str(raster))
    if ease is None:
        return None
    e_lo, n_lo, e_hi, n_hi = ease[1]
    return ease[2] if e0 < e_hi and e1 > e_lo and n0 < n_hi and n1 > n_lo else None


FEATHER = 16  # metres over which a void's fill eases from the LiDAR's height to Terrain 50's


def _feathered(primary: np.ndarray, fallback: np.ndarray) -> np.ndarray:
    """The fallback, shifted near the LiDAR by the LiDAR's difference from it there, the shift fading over
    FEATHER metres (1 m samples): no step where the 1 m LiDAR stops and Terrain 50 takes over (up to 7 m
    at the edges of the windows)."""
    void = np.isnan(primary)
    offset = np.where(void, np.nan, primary - fallback)
    have = ~np.isnan(offset)
    shift = np.zeros_like(fallback, dtype=np.float64)
    for d in range(1, FEATHER + 1):
        p = np.pad(np.where(have, offset, 0.0), 1)
        c = np.pad(have.astype(np.float64), 1)
        total = p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]
        count = c[:-2, 1:-1] + c[2:, 1:-1] + c[1:-1, :-2] + c[1:-1, 2:]
        grow = ~have & (count > 0)
        if not grow.any():
            break
        offset = np.where(grow, total / np.maximum(count, 1), offset)
        shift = np.where(grow, (1 - d / (FEATHER + 1)), shift)
        have = have | grow
    return fallback + np.where(void & ~np.isnan(offset), np.nan_to_num(offset) * shift, 0.0)


def fill_voids(primary: np.ndarray, fallback: np.ndarray, feather: bool = False) -> np.ndarray:
    void = np.isnan(primary)
    if feather and void.any() and (~void).any():
        # (on land only: by the shore, easing the beach's height out over the sea would move the coast)
        eased = _feathered(primary, fallback)
        fallback = np.where(fallback >= TIDAL_MAX, eased, fallback)
    out = np.where(void, fallback, primary)
    out = np.where(np.isnan(out), SEA_LEVEL, out)
    return np.where(void & (out < TIDAL_MAX), SEA_BED, out).astype(np.float32)


WATER_DEPTH = 0.3  # metres of bed carved below a water surface


def build_tile(
    tx: int, tz: int, cfg: WorldConfig, dtm: Path, fallback: Path, water=None
) -> np.ndarray:
    """Heights for one tile. `water` is [(closed BNG outline, level)]: the ground
    inside each outline is lowered to just under its water level, never raised."""
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    n = cfg.tile_size + 1
    heights = sample_grid(dtm, e0, n0, 1.0, n, n)
    if np.isnan(heights).any():
        # sampled with a FEATHER margin, so two tiles ease their shared edge alike
        m = FEATHER
        big = sample_grid(dtm, e0 - m, n0 + m, 1.0, n + 2 * m, n + 2 * m)
        filled = fill_voids(big, sample_grid(fallback, e0 - m, n0 + m, 1.0, n + 2 * m, n + 2 * m), feather=True)
        heights = filled[m : m + n, m : m + n]
    for outline, level, *rest in water or []:
        holes = rest[0] if rest else []  # (islands: not carved)
        es = [p[0] for p in outline]
        ns = [p[1] for p in outline]
        if max(es) < e0 or min(es) > e0 + n - 1 or min(ns) > n0 or max(ns) < n0 - (n - 1):
            continue
        ee, nn = np.meshgrid(e0 + np.arange(n, dtype=np.float64), n0 - np.arange(n, dtype=np.float64))
        heights = np.where(inside_area(outline, holes, ee, nn), np.minimum(heights, level - WATER_DEPTH), heights)
    return encode_heights(heights)


def tile_void_percent(tx: int, tz: int, cfg: WorldConfig, dtm: Path) -> float:
    """Percentage of the tile's samples with no DTM data, before any filling."""
    e0, n0 = tile_origin_bng(tx, tz, cfg)
    n = cfg.tile_size + 1
    return round(float(np.isnan(sample_grid(dtm, e0, n0, 1.0, n, n)).mean()) * 100.0, 1)
