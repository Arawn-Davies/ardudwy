import json

import pytest

from ardudwy_pipeline.osm import load_snapshot, normalise

RAW = {
    "osm3s": {"timestamp_osm_base": "2026-12-12T19:00:00Z"},
    "elements": [
        {
            "type": "way",
            "id": 20,
            "tags": {"highway": "residential", "name": "Stryd Fawr", "source": "survey"},
            "geometry": [{"lat": 52.0, "lon": -4.0}, {"lat": 52.5, "lon": -4.5}],
        },
        {
            "type": "way",
            "id": 10,
            "tags": {"historic": "castle", "name:cy": "Castell Harlech"},
            "geometry": [{"lat": 1.0, "lon": 2.0}],
        },
        {"type": "node", "id": 5, "lat": 1.0, "lon": 2.0},
    ],
}


def fake_to_bng(lon, lat):
    return (lon * 10 + 0.004, lat * 100 + 0.006)


def test_normalise_sorts_ways_and_converts_points():
    snap = normalise(RAW, fake_to_bng, "2026-12-12")
    assert [w["id"] for w in snap["ways"]] == [10, 20]
    assert snap["ways"][1]["points"] == [[-40.0, 5200.01], [-45.0, 5250.01]]


def test_normalise_keeps_only_allowed_tags():
    snap = normalise(RAW, fake_to_bng, "2026-12-12")
    assert snap["ways"][1]["tags"] == {"highway": "residential", "name": "Stryd Fawr"}
    assert snap["ways"][0]["tags"] == {"historic": "castle", "name:cy": "Castell Harlech"}


def test_normalise_records_provenance():
    snap = normalise(RAW, fake_to_bng, "2026-12-12")
    assert snap["crs"] == "EPSG:27700"
    assert snap["licence"] == "ODbL-1.0"
    assert snap["retrieved"] == "2026-12-12"
    assert snap["osm_base"] == "2026-12-12T19:00:00Z"


def test_normalise_ignores_non_ways():
    assert all("points" in w for w in normalise(RAW, fake_to_bng, "2026-12-12")["ways"])


def test_load_snapshot_round_trip(tmp_path):
    snap = normalise(RAW, fake_to_bng, "2026-12-12")
    p = tmp_path / "s.json"
    p.write_text(json.dumps(snap))
    assert load_snapshot(p) == snap


def test_load_snapshot_rejects_wrong_crs(tmp_path):
    p = tmp_path / "s.json"
    p.write_text(json.dumps({"crs": "EPSG:4326", "ways": []}))
    with pytest.raises(ValueError, match="EPSG:27700"):
        load_snapshot(p)
