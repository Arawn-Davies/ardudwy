from pathlib import Path

import numpy as np
import pytest

from ardudwy_pipeline.config import load_config
from fixtures import write_geotiff


@pytest.fixture(scope="session")
def cfg():
    return load_config(Path("world.toml"))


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
