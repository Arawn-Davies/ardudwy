"""The ground eased into a joined world's along the edge they share (region.toml's [[joined]]).

Two places set side by side that aren't neighbours don't meet at the same height: Shropshire's last field is 60 m up
where Leicestershire's first is 85. So the last REACH metres of this world's ground, and all that stands on it, are
raised or lowered toward the other's: by the difference along the edge, smoothed along it, fading out with the distance
from it; and in the last CLOSE metres by what's left of the difference too, so the two edges meet exactly.

It's one raster beside the region's mosaics, added wherever their heights are read (terrain.sample_grid): the ground,
the buildings' floors and roofs, the trees and the water all move together."""

from pathlib import Path

import numpy as np

from .config import Joined, WorldConfig
from .grid import joined_tiles, slice_tiles
from .terrain import ease_path, fill_voids, forget_eases, sample_grid

REACH = 1536  # metres from the edge the ground is eased over (and past the other world's ends, along it)
CLOSE = 96  # metres from the edge the two are fitted exactly
SMOOTH = 200  # metres along the edge the difference is smoothed over
ACROSS = 4  # metres between samples away from the edge (along it, 1)
PAST = 64  # metres beyond the edge it's carried on: what's read there for the last tile


def fade(u: np.ndarray) -> np.ndarray:
    """1 at 0, 0 from 1 on, level at both."""
    t = np.clip(u, 0.0, 1.0)
    return 1.0 - t * t * (3.0 - 2.0 * t)


def smoothed(values: np.ndarray, over: float) -> np.ndarray:
    """A run of values (1 m apart) averaged over about `over` metres either side, its ends carried on."""
    half = int(over * 2)
    k = np.exp(-0.5 * (np.arange(-half, half + 1) / over) ** 2)
    return np.convolve(np.pad(values, half, mode="edge"), k / k.sum(), "valid")


def lift(differences: np.ndarray) -> np.ndarray:
    """How much to raise the ground: rows 1 m apart along the edge (REACH more than `differences` at each end), columns
    ACROSS metres apart toward it, the last ones PAST metres beyond it."""
    whole = smoothed(differences, SMOOTH)
    n = len(differences)
    along = np.arange(-REACH, n + REACH)
    at = np.clip(along, 0, n - 1)
    ends = fade(np.maximum(-along, along - (n - 1)) / REACH)
    away = np.maximum(REACH - ACROSS * np.arange((REACH + PAST) // ACROSS + 1), 0)
    broad = np.outer(whole[at] * ends, fade(away / REACH))
    exact = np.where((along >= 0) & (along < n), (differences - whole)[at], 0.0)
    return (broad + np.outer(exact, fade(away / CLOSE))).astype(np.float32)


def shared_edge(cfg: WorldConfig, j: Joined) -> tuple[int, int, int]:
    """The edge this world shares with one joined to its east: its tile column, and the first and last rows."""
    own, other = set(slice_tiles(cfg)), joined_tiles(j, cfg.tile_size)
    met = sorted((tx, tz) for tx, tz in own if (tx + 1, tz) in other)
    columns = {tx for tx, _ in met}
    rows = [tz for _, tz in met]
    if len(columns) != 1 or rows != list(range(rows[0], rows[-1] + 1)):
        raise ValueError(f"{j.region} must meet this world along one straight edge, on its east")
    return columns.pop(), rows[0], rows[-1]


def other_heights(j: Joined, world: Path, cfg: WorldConfig, tx: int, first: int, last: int) -> np.ndarray:
    """The joined world's built ground along its west edge, every metre from north to south."""
    from .build import _read_heights

    s = cfg.tile_size
    out = []
    for tz in range(first, last + 1):
        name = f"{tx + 1 - j.east // s}_{tz - j.south // s}"
        out.append(_read_heights(world / "tiles" / name / "height.bin", s + 1)[:, 0][: None if tz == last else s])
    return np.concatenate(out)


def write_ease(cfg: WorldConfig, dtm: Path, terrain50: Path, world_of) -> Path | None:
    """The region's ease written beside its mosaics, from the joined world as it's built (`world_of(region)`, its
    folder); none (and any old one taken away) where nothing's joined."""
    from osgeo import gdal, osr

    path = ease_path(dtm)
    path.unlink(missing_ok=True)
    forget_eases()
    if not cfg.joined:
        return None
    if len(cfg.joined) > 1:
        raise ValueError("one world can be eased into, so far")
    j = cfg.joined[0]
    tx, first, last = shared_edge(cfg, j)
    s = cfg.tile_size
    e, n = cfg.origin_e + (tx + 1) * s, cfg.origin_n - first * s
    theirs = other_heights(j, world_of(j.region), cfg, tx, first, last)
    rows = len(theirs)
    ours = fill_voids(sample_grid(dtm, e, n, 1.0, 1, rows), sample_grid(terrain50, e, n, 1.0, 1, rows))[:, 0]
    grid = lift(theirs - ours)
    ds = gdal.GetDriverByName("GTiff").Create(str(path), grid.shape[1], grid.shape[0], 1, gdal.GDT_Float32, ["COMPRESS=DEFLATE", "TILED=YES", "PREDICTOR=3"])
    # (a sample's the middle of its cell: the edge's own column lies on the edge)
    ds.SetGeoTransform((e - REACH - ACROSS / 2, ACROSS, 0.0, n + REACH + 0.5, 0.0, -1.0))
    srs = osr.SpatialReference()
    srs.ImportFromEPSG(27700)
    ds.SetProjection(srs.ExportToWkt())
    ds.GetRasterBand(1).WriteArray(grid)
    ds.FlushCache()
    ds = None
    forget_eases()
    d = theirs - ours
    print(f"eased into {j.region} over {rows / 1000:.1f} km: {d.min():+.0f} to {d.max():+.0f} m at the edge, {np.abs(d).mean():.0f} m on average")
    return path
