from pathlib import Path

from ardudwy_pipeline.__main__ import world_out


def test_a_regions_world_is_written_under_its_own_path():
    assert world_out("gogledd-cymru") == Path("public/regions/gogledd-cymru")
