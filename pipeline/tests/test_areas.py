import tomllib

import pytest

from ardudwy_pipeline.areas import add_area
from ardudwy_pipeline.config import load_config
from ardudwy_pipeline.fetch import load_sources
from ardudwy_pipeline.starter import new_region


def fake_checksum(url, window):
    return f"sha-of-{url.rsplit('/', 1)[-1]}-{window[0]}"


def test_an_area_added_is_in_the_regions_areas_and_bounds_with_its_lidar(tmp_path):
    pack = new_region("test-dolgellau", (271500, 317000, 274000, 319000), None, tmp_path, checksum=fake_checksum)
    add_area(pack, "cadair", (269000, 310500, 275500, 319500), checksum=fake_checksum)
    cfg = load_config(pack / "region.toml")
    assert (269000, 310500, 275500, 319500) in cfg.areas and (271500, 317000, 274000, 319000) in cfg.areas
    assert cfg.bounds_e == (269000, 275500) and cfg.bounds_n == (310500, 319500)
    sources = {s.name: s for s in load_sources(pack / "sources.toml")}
    assert sources["wales-dtm-1m-cadair"].window == (269000, 310500, 275500, 319500)
    assert sources["wales-dtm-1m-cadair"].sha256 == "sha-of-wales_dtm_32bit_cog.tif-269000"
    assert sources["wales-dsm-1m-cadair"].kind == "dsm"
    # the rest of the file as it was (the region's own section kept)
    assert tomllib.loads((pack / "region.toml").read_text())["region"]["id"] == "test-dolgellau"


def test_an_area_named_twice_or_across_the_border_is_refused_and_nothing_written(tmp_path):
    pack = new_region("test-dolgellau", (271500, 317000, 274000, 319000), None, tmp_path, checksum=fake_checksum)
    add_area(pack, "cadair", (269000, 310500, 275500, 319500), checksum=fake_checksum)
    before = (pack / "region.toml").read_text(), (pack / "sources.toml").read_text()
    with pytest.raises(ValueError, match="already"):
        add_area(pack, "cadair", (269000, 310500, 270000, 311000), checksum=fake_checksum)
    with pytest.raises(ValueError, match="border"):
        add_area(pack, "offa", (335000, 300000, 345000, 305000), checksum=fake_checksum)

    def broken(url, window):
        raise OSError("down")

    with pytest.raises(OSError):
        add_area(pack, "bala", (290000, 333000, 292000, 335000), checksum=broken)
    assert ((pack / "region.toml").read_text(), (pack / "sources.toml").read_text()) == before
