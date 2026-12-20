import tomllib

import pytest

from ardudwy_pipeline.config import load_config
from ardudwy_pipeline.fetch import load_sources
from ardudwy_pipeline.starter import new_region

DOLGELLAU = (271500, 317000, 274000, 319000)


def fake_checksum(url, window):
    return f"sha-of-{url.rsplit('/', 1)[-1]}-{window[0]}"


def test_a_new_region_has_its_box_as_one_detailed_area_and_welsh_lidar(tmp_path):
    pack = new_region("test-dolgellau", DOLGELLAU, None, tmp_path, checksum=fake_checksum)
    assert pack == tmp_path / "test-dolgellau"
    cfg = load_config(pack / "region.toml")
    # its origin the box's middle, to the 100 m; tiles over the box
    assert (cfg.origin_e, cfg.origin_n) == (272700, 318000)
    assert cfg.areas == (DOLGELLAU,)
    assert (cfg.bounds_e, cfg.bounds_n) == ((271500, 274000), (317000, 319000))
    region = tomllib.loads((pack / "region.toml").read_text())["region"]
    assert region["id"] == "test-dolgellau" and region["languages"] == ["en"]
    sources = {s.kind: s for s in load_sources(pack / "sources.toml")}
    assert set(sources) == {"dtm", "dsm", "terrain50", "osm"}
    assert "wales_dtm" in sources["dtm"].url and sources["dtm"].sha256 == "sha-of-wales_dtm_32bit_cog.tif-271500"
    assert sources["osm"].url == f"{tmp_path}/test-dolgellau/osm/osm.json"
    # and the game's side: a region with its start in the box's middle, no content of its own
    index = (pack / "index.ts").read_text()
    assert 'id: "test-dolgellau"' in index and 'worldPath: "regions/test-dolgellau/"' in index
    assert "start: { x: 50, z: 0," in index


def test_an_origin_can_be_given(tmp_path):
    pack = new_region("test-x", DOLGELLAU, (272000, 318500), tmp_path, checksum=fake_checksum)
    assert (load_config(pack / "region.toml").origin_e, load_config(pack / "region.toml").origin_n) == (272000, 318500)


def test_a_region_id_must_be_lower_case_letters_digits_and_dashes(tmp_path):
    with pytest.raises(ValueError, match="region id"):
        new_region("Test_X", DOLGELLAU, None, tmp_path, checksum=fake_checksum)


def test_an_existing_pack_is_never_overwritten(tmp_path):
    new_region("test-x", DOLGELLAU, None, tmp_path, checksum=fake_checksum)
    with pytest.raises(FileExistsError):
        new_region("test-x", DOLGELLAU, None, tmp_path, checksum=fake_checksum)


def test_a_box_in_england_has_the_environment_agencys_lidar(tmp_path):
    from ardudwy_pipeline.starter import EA_DSM, EA_DTM

    pack = new_region("test-leicester", (455000, 300000, 462000, 307000), None, tmp_path, checksum=fake_checksum)
    sources = {s.kind: s for s in load_sources(pack / "sources.toml")}
    assert sources["dtm"].url == EA_DTM and sources["dsm"].url == EA_DSM
    assert EA_DTM.startswith("wcs:https://environment.data.gov.uk/") and "#" in EA_DTM
    assert "Environment Agency" in sources["dtm"].attribution


def test_a_box_across_the_border_is_refused(tmp_path):
    with pytest.raises(ValueError, match="border"):
        new_region("test-border", (330000, 300000, 350000, 307000), None, tmp_path, checksum=fake_checksum)


def test_new_region_from_the_command_line_needs_an_id_and_a_box(capsys):
    from ardudwy_pipeline.__main__ import main

    assert main(["new-region"]) == 2
    assert main(["new-region", "test-x"]) == 2
    assert main(["new-region", "test-x", "--bounds", "1", "2"]) == 2
    assert "usage" in capsys.readouterr().err


def test_a_checksum_that_fails_leaves_no_pack_behind(tmp_path):
    def broken(url, window):
        raise OSError("the LiDAR server went away")

    with pytest.raises(OSError):
        new_region("test-dolgellau", DOLGELLAU, None, tmp_path, checksum=broken)
    assert not (tmp_path / "test-dolgellau").exists()
