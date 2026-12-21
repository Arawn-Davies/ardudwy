from pathlib import Path

import numpy as np
import pytest

from ardudwy_pipeline.config import WorldConfig
from fixtures import write_geotiff


@pytest.fixture(scope="session")
def cfg():
    # Harlech on its own, as the world was first built (fixed, so the tests don't follow world.toml)
    return WorldConfig(
        origin_e=258100, origin_n=331250, tile_size=256,
        bounds_e=(256800, 259200), bounds_n=(330200, 332400),
        backdrop_spacing=100, backdrop_samples=801,
    )


@pytest.fixture
def plane(tmp_path):
    """1 m raster, E 257900-258500, N 331100-331400, value 0.1 * (E - 258100)."""
    cols, rows = 600, 300
    e_centres = 257900 + np.arange(cols) + 0.5
    data = np.tile(0.1 * (e_centres - 258100), (rows, 1))
    return write_geotiff(tmp_path / "plane.tif", 257900, 331400, 1.0, data)


@pytest.fixture
def flat50(tmp_path):
    """50 m raster, E 257800-258700, N 330800-331500, value 7.0."""
    data = np.full((14, 18), 7.0)
    return write_geotiff(tmp_path / "flat50.tif", 257800, 331500, 50.0, data)


@pytest.fixture(autouse=True)
def _no_waiting(monkeypatch):
    """The pipeline's waits between tries (a busy server, a dropped download) are skipped in tests: the tries are
    still made, at once."""
    from ardudwy_pipeline import fetch, osm

    monkeypatch.setattr(fetch.time, "sleep", lambda s: None)
    monkeypatch.setattr(osm.time, "sleep", lambda s: None)
