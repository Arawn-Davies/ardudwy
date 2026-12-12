"""Synthetic GeoTIFF fixtures for pipeline tests."""

from pathlib import Path

import numpy as np
from osgeo import gdal, osr

gdal.UseExceptions()


def write_geotiff(
    path: Path,
    e_west: float,
    n_north: float,
    pixel: float,
    data: np.ndarray,
    nodata: float = -9999.0,
) -> Path:
    """EPSG:27700 GeoTIFF whose top-left pixel edge is at (e_west, n_north)."""
    rows, cols = data.shape
    ds = gdal.GetDriverByName("GTiff").Create(str(path), cols, rows, 1, gdal.GDT_Float32)
    ds.SetGeoTransform((e_west, pixel, 0.0, n_north, 0.0, -pixel))
    srs = osr.SpatialReference()
    srs.ImportFromEPSG(27700)
    ds.SetProjection(srs.ExportToWkt())
    band = ds.GetRasterBand(1)
    band.SetNoDataValue(nodata)
    band.WriteArray(data.astype(np.float32))
    ds.FlushCache()
    ds = None
    return path
