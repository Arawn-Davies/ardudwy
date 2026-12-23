import json

import pytest

from ardudwy_pipeline.osm import load_snapshot, normalise, overpass_query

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


def test_normalise_keeps_water_tags():
    raw = {"elements": [{"type": "way", "id": 1, "tags": {"natural": "water", "water": "reservoir"},
                         "geometry": [{"lat": 1.0, "lon": 2.0}]}]}  # fmt: skip
    assert normalise(raw, fake_to_bng, "2026-12-12")["ways"][0]["tags"] == {
        "natural": "water",
        "water": "reservoir",
    }


def test_normalise_keeps_land_cover_tags():
    raw = {"elements": [{"type": "way", "id": 1, "tags": {"leisure": "golf_course", "golf": "bunker", "fixme": "x"},
                         "geometry": [{"lat": 1.0, "lon": 2.0}]}]}  # fmt: skip
    assert normalise(raw, fake_to_bng, "2026-12-12")["ways"][0]["tags"] == {"golf": "bunker", "leisure": "golf_course"}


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


def fake_batch(lonlats):
    return [fake_to_bng(lon, lat) for lon, lat in lonlats]


def test_overpass_query_asks_for_highways_and_castles_in_the_box():
    from ardudwy_pipeline.osm import overpass_query

    q = overpass_query(52.1, -4.2, 52.3, -4.0)
    assert 'way["highway"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["historic"="castle"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["building"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["landuse"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["natural"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["leisure"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["golf"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["barrier"](52.10000,-4.20000,52.30000,-4.00000)' in q
    assert 'way["aeroway"](52.10000,-4.20000,52.30000,-4.00000)' in q  # Llanbedr airfield
    assert 'way["amenity"="hospital"](52.10000,-4.20000,52.30000,-4.00000)' in q  # Ysbyty Alltwen
    assert q.endswith("out geom;")


def test_refresh_writes_a_snapshot_with_its_coverage(tmp_path):
    from ardudwy_pipeline.osm import refresh

    p = tmp_path / "snap.json"
    snap = refresh(p, RAW, "2026-12-12", (100, 200, 300, 400), convert=fake_batch)
    assert load_snapshot(p) == snap
    assert snap["coverage_bng"] == [100, 200, 300, 400]
    assert [w["id"] for w in snap["ways"]] == [10, 20]
    assert p.read_text().endswith("\n")


def test_refresh_is_byte_stable(tmp_path):
    from ardudwy_pipeline.osm import refresh

    a, b = tmp_path / "a.json", tmp_path / "b.json"
    refresh(a, RAW, "2026-12-12", (1, 2, 3, 4), convert=fake_batch)
    refresh(b, RAW, "2026-12-12", (1, 2, 3, 4), convert=fake_batch)
    assert a.read_bytes() == b.read_bytes()


def test_coverage_for_config_is_the_tile_extent_plus_a_margin(cfg):
    from ardudwy_pipeline.osm import coverage_for

    # tiles span E 256564-259380, N 329970-332530
    assert coverage_for(cfg, margin=50) == (256514, 329920, 259430, 332580)


def test_update_source_sha_rewrites_only_the_named_source(tmp_path):
    from ardudwy_pipeline.osm import update_source_sha

    p = tmp_path / "sources.toml"
    p.write_text(
        '[[source]]\nname = "a"\nsha256 = "' + "1" * 64 + '"\n\n'
        '[[source]]\nname = "osm-harlech"\nurl = "x"\nsha256 = "' + "2" * 64 + '"\n'
    )
    update_source_sha(p, "osm-harlech", "3" * 64)
    text = p.read_text()
    assert "1" * 64 in text and "3" * 64 in text and "2" * 64 not in text


def test_update_source_sha_fails_for_an_unknown_source(tmp_path):
    from ardudwy_pipeline.osm import update_source_sha

    p = tmp_path / "sources.toml"
    p.write_text('[[source]]\nname = "a"\nsha256 = "' + "1" * 64 + '"\n')
    with pytest.raises(ValueError, match="osm-harlech"):
        update_source_sha(p, "osm-harlech", "3" * 64)


def test_normalise_turns_a_multipolygons_outer_rings_into_ways():
    # a wood mapped as a relation: its outer boundary in two member ways that meet end to end
    raw = {"elements": [{
        "type": "relation", "id": 77, "tags": {"type": "multipolygon", "natural": "wood", "name": "Coed"},
        "members": [
            {"type": "way", "role": "outer", "geometry": [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 1}, {"lat": 1, "lon": 1}]},
            {"type": "way", "role": "outer", "geometry": [{"lat": 0, "lon": 0}, {"lat": 1, "lon": 0}, {"lat": 1, "lon": 1}]},
        ],
    }]}  # fmt: skip
    ways = normalise(raw, lambda lon, lat: (lon, lat), "2026-12-14")["ways"]
    assert len(ways) == 1
    w = ways[0]
    assert w["tags"] == {"natural": "wood", "name": "Coed"}
    assert w["points"][0] == w["points"][-1] and len(w["points"]) == 5  # one closed ring of the four corners


def test_normalise_leaves_out_a_building_with_a_courtyard():
    # Harlech Castle is a building relation with its ward as an inner ring: filled, it would be a solid box
    ring = [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 1}, {"lat": 1, "lon": 1}, {"lat": 1, "lon": 0}, {"lat": 0, "lon": 0}]
    hole = [{"lat": 0.4, "lon": 0.4}, {"lat": 0.6, "lon": 0.4}, {"lat": 0.6, "lon": 0.6}, {"lat": 0.4, "lon": 0.4}]
    def rel(tags, roles):
        return {"type": "relation", "id": 9, "tags": {"type": "multipolygon", **tags},
                "members": [{"type": "way", "role": r, "geometry": g} for r, g in roles]}  # fmt: skip
    walled = rel({"building": "yes", "historic": "castle"}, [("outer", ring), ("inner", hole)])
    plain = rel({"building": "yes"}, [("outer", ring)])
    assert normalise({"elements": [walled]}, lambda lon, lat: (lon, lat), "2026-12-14")["ways"] == []
    assert len(normalise({"elements": [plain]}, lambda lon, lat: (lon, lat), "2026-12-14")["ways"]) == 1


def test_normalise_keeps_a_multipolygons_holes():
    # a lake with an island, a wood with a clearing: the inner ring goes with the outer, as a hole
    ring = [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 1}, {"lat": 1, "lon": 1}, {"lat": 1, "lon": 0}, {"lat": 0, "lon": 0}]
    hole = [{"lat": 0.4, "lon": 0.4}, {"lat": 0.6, "lon": 0.4}, {"lat": 0.6, "lon": 0.6}, {"lat": 0.4, "lon": 0.4}]
    lake = {"type": "relation", "id": 5, "tags": {"type": "multipolygon", "natural": "water"},
            "members": [{"type": "way", "role": "outer", "geometry": ring}, {"type": "way", "role": "inner", "geometry": hole}]}  # fmt: skip
    [way] = normalise({"elements": [lake]}, lambda lon, lat: (lon, lat), "2026-12-14")["ways"]
    assert way["tags"] == {"natural": "water"}
    assert len(way["holes"]) == 1 and way["holes"][0][0] == [0.4, 0.4]


def test_load_snapshot_adds_the_hand_mapped_additions(tmp_path):
    (tmp_path / "osm-x.json").write_text(json.dumps({"crs": "EPSG:27700", "ways": [{"id": 1, "points": [[0, 0], [1, 1]], "tags": {"highway": "path"}}]}))
    (tmp_path / "osm-additions.json").write_text(json.dumps({"crs": "EPSG:27700", "ways": [{"id": -1, "points": [[0, 0], [5, 0], [5, 5], [0, 0]], "tags": {"amenity": "parking"}}]}))
    snap = load_snapshot(tmp_path / "osm-x.json")
    assert [w["id"] for w in snap["ways"]] == [1, -1]


def test_load_snapshot_carries_the_hand_mapped_place_names(tmp_path):
    (tmp_path / "osm-x.json").write_text(json.dumps({"crs": "EPSG:27700", "ways": []}))
    (tmp_path / "osm-additions.json").write_text(json.dumps({"crs": "EPSG:27700", "ways": [], "places": [{"id": -2, "name": "Tygwyn", "place": "hamlet", "point": [260264, 334944]}]}))
    assert [p["name"] for p in load_snapshot(tmp_path / "osm-x.json")["places"]] == ["Tygwyn"]


def test_the_repo_additions_name_glan_y_wern_and_tygwyn_by_the_a496():
    from pathlib import Path

    more = json.loads((Path(__file__).parents[2] / "regions" / "gogledd-cymru" / "osm" / "osm-additions.json").read_text(encoding="utf-8"))
    at = {p["name"]: p["point"] for p in more["places"]}
    assert abs(at["Glan-y-Wern"][0] - 260760) < 100 and abs(at["Glan-y-Wern"][1] - 334900) < 100  # (the B4573's junction with the A496)
    assert abs(at["Tygwyn"][0] - 260264) < 100 and abs(at["Tygwyn"][1] - 334944) < 100  # (by its halt)
    assert abs(at["Glyn-Cywarch"][0] - 260863) < 100 and abs(at["Glyn-Cywarch"][1] - 334285) < 100  # (the estate's middle, on the B4573)
    assert all(p["id"] < 0 for p in more["places"])


def test_load_snapshot_without_additions_is_the_snapshot(tmp_path):
    (tmp_path / "osm-x.json").write_text(json.dumps({"crs": "EPSG:27700", "ways": [{"id": 1, "points": [[0, 0], [1, 1]], "tags": {}}]}))
    assert [w["id"] for w in load_snapshot(tmp_path / "osm-x.json")["ways"]] == [1]


def test_the_repo_additions_hold_penyrhwylfas_car_park():
    from pathlib import Path

    more = json.loads((Path(__file__).parents[2] / "regions" / "gogledd-cymru" / "osm" / "osm-additions.json").read_text(encoding="utf-8"))
    assert more["crs"] == "EPSG:27700"
    park = [w for w in more["ways"] if w["tags"].get("amenity") == "parking"]
    assert park and all(w["id"] < 0 for w in more["ways"])
    e = sum(p[0] for p in park[0]["points"]) / len(park[0]["points"])
    n = sum(p[1] for p in park[0]["points"]) / len(park[0]["points"])
    assert abs(e - 258248) < 30 and abs(n - 331900) < 30


def test_area_coverages_are_each_detailed_areas_own_box_plus_a_margin(cfg):
    # the map's places far apart (Harlech and Bala): asked of the map one at a time, not as one box over the miles
    # of open hill between them
    from dataclasses import replace

    from ardudwy_pipeline.osm import area_coverages

    two = replace(cfg, areas=((256800, 330200, 257300, 332400), (291000, 335000, 292000, 336000)))
    assert area_coverages(two, margin=50) == [(256750, 330150, 257350, 332450), (290950, 334950, 292050, 336050)]
    # no areas: the bounds' tiles, as before
    assert area_coverages(replace(cfg, areas=()), margin=50) == [coverage_for_all(cfg)]


def coverage_for_all(cfg):
    from ardudwy_pipeline.osm import coverage_for

    return coverage_for(cfg, margin=50)


def test_merging_responses_keeps_each_element_once():
    from ardudwy_pipeline.osm import merge_responses

    a = {"elements": [{"type": "way", "id": 1}, {"type": "way", "id": 2}, {"type": "relation", "id": 2}]}
    b = {"elements": [{"type": "way", "id": 2}, {"type": "way", "id": 3}]}
    merged = merge_responses([a, b])
    assert [(e["type"], e["id"]) for e in merged["elements"]] == [("way", 1), ("way", 2), ("relation", 2), ("way", 3)]


def test_fetching_from_overpass_tries_again_when_it_is_busy(monkeypatch):
    # asked for one area after another, Overpass sometimes answers 502 or 429 (busy): try again after a pause
    import io
    import urllib.error

    from ardudwy_pipeline import osm

    calls = []

    def urlopen(req, timeout):
        calls.append(1)
        if len(calls) < 3:
            raise urllib.error.HTTPError(req.full_url, 502 if len(calls) == 1 else 429, "busy", {}, io.BytesIO(b""))
        return io.BytesIO(b'{"elements": [{"type": "way", "id": 7}]}')

    monkeypatch.setattr(osm.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(osm.time, "sleep", lambda s: None)
    assert osm.fetch_overpass(52.0, -4.0, 52.1, -3.9) == {"elements": [{"type": "way", "id": 7}]}
    assert len(calls) == 3


def test_a_county_sized_area_is_asked_of_overpass_in_pieces_no_bigger_than_8_km():
    from types import SimpleNamespace

    from ardudwy_pipeline.osm import OSM_PIECE, area_coverages

    cfg = SimpleNamespace(areas=((213000, 295000, 296000, 374000), (256800, 330200, 259200, 332400)))
    boxes = area_coverages(cfg, margin=0)
    assert OSM_PIECE == 8000
    assert all(e1 - e0 <= 8000 and n1 - n0 <= 8000 for e0, n0, e1, n1 in boxes)
    # the big one covered exactly, the small one as it was
    big = [b for b in boxes if b != (256800, 330200, 259200, 332400)]
    assert sum((e1 - e0) * (n1 - n0) for e0, n0, e1, n1 in big) == 83000 * 79000
    assert (256800, 330200, 259200, 332400) in boxes


def test_overpass_failing_any_way_is_asked_again(monkeypatch):
    import http.client
    import io
    import urllib.error

    from ardudwy_pipeline import osm

    answers = [urllib.error.URLError("no route"), TimeoutError(), http.client.IncompleteRead(b"{"), b"not json", b'{"elements": []}']
    waits = []

    class Reply(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def urlopen(req, timeout=0):
        a = answers.pop(0)
        if isinstance(a, BaseException):
            raise a
        return Reply(a)

    monkeypatch.setattr(osm.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(osm.time, "sleep", waits.append)
    assert osm.fetch_overpass(52.8, -4.2, 52.9, -4.1) == {"elements": []}
    assert answers == [] and len(waits) == 4


def test_a_refresh_stopped_part_way_resumes_from_the_answers_it_kept(tmp_path, monkeypatch):
    import json

    from ardudwy_pipeline import osm

    asked = []

    def fetch(s, w, n, e):
        asked.append((s, w, n, e))
        if len(asked) == 2 and not hasattr(fetch, "mended"):
            raise OSError("down")
        return {"elements": [{"type": "node", "id": len(asked)}]}

    monkeypatch.setattr(osm, "fetch_overpass", fetch)
    # The cache test uses fake requests. Keep it independent of PROJ grid downloads too.
    monkeypatch.setattr(osm, "bbox_lonlat", lambda box: box)
    boxes = [(258000, 331000, 259000, 332000), (259000, 331000, 260000, 332000), (260000, 331000, 261000, 332000)]
    import pytest

    with pytest.raises(OSError):
        osm.fetch_areas(boxes, tmp_path / "pieces")
    (tmp_path / "pieces" / f"{boxes[2][0]}_{boxes[2][1]}_{boxes[2][2]}_{boxes[2][3]}.json").write_text("{cut sh")
    fetch.mended = True
    first = len(asked)
    got = osm.fetch_areas(boxes, tmp_path / "pieces")
    assert len(got) == 3 and all("elements" in g for g in got)
    assert asked[first:] == boxes[1:]  # (the one that failed, and the one kept broken; not the one kept whole)
    assert json.loads((tmp_path / "pieces" / f"{boxes[0][0]}_{boxes[0][1]}_{boxes[0][2]}_{boxes[0][3]}.json").read_text())["elements"]


def test_a_snapshot_too_big_for_the_repository_is_kept_gzipped_and_read_the_same(tmp_path):
    """Leicestershire's is 171 MB (GitHub refuses a file over 100 MB): kept as .json.gz, read as the plain one."""
    from ardudwy_pipeline.osm import write_snapshot

    snap = {"crs": "EPSG:27700", "ways": [{"id": 1, "tags": {"highway": "primary"}, "points": [[1.0, 2.0], [3.0, 4.0]]}]}
    plain, packed = tmp_path / "osm.json", tmp_path / "osm.json.gz"
    write_snapshot(snap, plain)
    write_snapshot(snap, packed)
    assert packed.read_bytes()[:2] == b"\x1f\x8b"  # (gzip's magic)
    assert load_snapshot(packed) == load_snapshot(plain)


def test_paved_ground_tags_are_kept_and_fetched():
    # the paved land cover's squares and pedestrian areas (landcover.py) need place= and area= kept, and asked for
    raw = {"elements": [{"type": "way", "id": 1, "tags": {"highway": "pedestrian", "area": "yes", "place": "square"},
                         "geometry": [{"lat": 1.0, "lon": 2.0}]}]}  # fmt: skip
    assert normalise(raw, fake_to_bng, "2026-12-12")["ways"][0]["tags"] == {
        "area": "yes",
        "highway": "pedestrian",
        "place": "square",
    }
    q = overpass_query(1, 2, 3, 4)
    assert 'way["place"="square"]' in q
    assert 'way["amenity"="marketplace"]' in q
