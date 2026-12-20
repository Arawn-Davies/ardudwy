from types import SimpleNamespace

from ardudwy_pipeline.places import build_places, normalise_places, places_query

CFG = SimpleNamespace(origin_e=258100, origin_n=331250)

RAW = {
    "osm3s": {"timestamp_osm_base": "2026-12-12T19:00:00Z"},
    "elements": [
        {"type": "node", "id": 2, "lat": 52.89, "lon": -4.08, "tags": {"place": "village", "name": "Ynys"}},
        {"type": "node", "id": 1, "lat": 52.85, "lon": -4.10, "tags": {"place": "town", "name": "Harlech", "wikidata": "Q1"}},
        {"type": "node", "id": 3, "lat": 52.8, "lon": -4.0, "tags": {"place": "village"}},  # no name: dropped
        {"type": "node", "id": 4, "lat": 52.8, "lon": -4.0, "tags": {"place": "city", "name": "Somewhere"}},  # not a place we use
    ],
}


def fake_to_bng(lon, lat):
    return (258100 + (lon + 4.1) * 1000, 331250 + (lat - 52.85) * 1000)


def test_the_query_asks_for_place_nodes_in_the_box():
    q = places_query(52.8, -4.2, 52.9, -4.0)
    assert 'node["place"]' in q and "52.80000,-4.20000,52.90000,-4.00000" in q


def test_places_are_named_settlements_and_localities_in_bng_sorted_by_id():
    snap = normalise_places(RAW, fake_to_bng, "2026-12-12")
    assert snap["crs"] == "EPSG:27700" and snap["licence"] == "ODbL-1.0"
    assert [p["name"] for p in snap["places"]] == ["Harlech", "Ynys"]
    assert snap["places"][0] == {"id": 1, "name": "Harlech", "place": "town", "point": [258100.0, 331250.0]}


def ring(e0, n0, e1, n1):
    return [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]]


def test_named_areas_and_places_come_out_in_world_metres():
    places = normalise_places(RAW, fake_to_bng, "2026-12-12")
    osm = {
        "ways": [
            {"id": 7, "tags": {"landuse": "residential", "name": "Cae Du"}, "points": ring(258100, 331200, 258200, 331250)},
            {"id": 8, "tags": {"natural": "beach", "name": "Traeth Harlech"}, "points": ring(257000, 330000, 257500, 332000)},
            {"id": 9, "tags": {"landuse": "residential"}, "points": ring(0, 0, 1, 1)},  # no name: dropped
            {"id": 10, "tags": {"highway": "residential", "name": "Stryd Fawr"}, "points": [[0, 0], [5, 5]]},  # a street, not an area
            {"id": 11, "tags": {"landuse": "residential", "name": "Open"}, "points": [[0, 0], [5, 0], [5, 5]]},  # not closed
        ]
    }
    out = build_places(places, osm, CFG)
    assert out["licence"] == "ODbL-1.0"
    assert out["places"][0] == {"name": "Harlech", "kind": "town", "x": 0.0, "z": 0.0}
    names = [a["name"] for a in out["areas"]]
    assert names == ["Cae Du", "Traeth Harlech"]
    cae = out["areas"][0]
    assert cae["kind"] == "residential"
    assert cae["points"][:4] == [0.0, 50.0, 100.0, 50.0]  # world x, z: z runs south


def test_a_hospital_comes_out_as_a_named_area():
    places = normalise_places(RAW, fake_to_bng, "2026-12-13")
    osm = {"ways": [{"id": 12, "tags": {"amenity": "hospital", "name": "Ysbyty Alltwen"}, "points": ring(255600, 340300, 255700, 340400)}]}
    out = build_places(places, osm, CFG)
    assert [(a["name"], a["kind"]) for a in out["areas"]] == [("Ysbyty Alltwen", "hospital")]


def test_the_unnamed_health_centre_on_ffordd_morfa_is_named():
    places = normalise_places(RAW, fake_to_bng, "2026-12-13")
    osm = {"ways": [{"id": 1559238425, "tags": {"building": "civic"}, "points": ring(258080, 331710, 258110, 331740)}]}
    out = build_places(places, osm, CFG)
    assert [(a["name"], a["kind"]) for a in out["areas"]] == [("Ardudwy Health Centre", "health_centre")]


def test_the_airfield_comes_out_as_a_named_area_and_a_place_on_the_map():
    places = normalise_places(RAW, fake_to_bng, "2026-12-13")
    osm = {"ways": [{"id": 273873117, "tags": {"aeroway": "aerodrome", "name": "Llanbedr Airfield"}, "points": ring(256600, 336000, 257600, 337000)}]}
    out = build_places(places, osm, CFG)
    assert [(a["name"], a["kind"]) for a in out["areas"]] == [("Llanbedr Airfield", "aerodrome")]
    field = [p for p in out["places"] if p["kind"] == "aerodrome"]
    assert [p["name"] for p in field] == ["Llanbedr Airfield"]
    assert (field[0]["x"], field[0]["z"]) == (256600 + 500 - 258100, 331250 - (336000 + 500))


def test_hand_mapped_places_from_the_additions_are_named_too():
    # (Glan-y-Wern and Tygwyn: on the map, not OSM place nodes)
    places = {"places": [{"id": 1, "name": "Harlech", "place": "town", "point": [258100, 331250]}]}
    osm = {"ways": [], "places": [{"id": -1, "name": "Glan-y-Wern", "place": "hamlet", "point": [260760, 334900]}]}
    out = build_places(places, osm, CFG)
    assert out["places"][1] == {"name": "Glan-y-Wern", "kind": "hamlet", "x": 2660.0, "z": -3650.0}


FEATURES = {
    "elements": [
        {"type": "node", "id": 10, "lat": 52.86, "lon": -4.0, "tags": {"natural": "peak", "name": "Rhinog Fawr", "ele": "720"}},
        {"type": "node", "id": 11, "lat": 52.86, "lon": -4.0, "tags": {"natural": "peak"}},  # no name: dropped
        {"type": "way", "id": 12, "center": {"lat": 52.87, "lon": -4.05}, "tags": {"natural": "water", "name": "Llyn Cwm Bychan"}},
        {"type": "relation", "id": 13, "center": {"lat": 52.9, "lon": -3.6}, "tags": {"natural": "water", "water": "lake", "name": "Llyn Tegid"}},
        {"type": "way", "id": 14, "center": {"lat": 52.88, "lon": -4.07}, "tags": {"waterway": "river", "name": "Afon Artro"}},
        {"type": "node", "id": 15, "lat": 52.9, "lon": -4.1, "tags": {"place": "island", "name": "Ynys Gifftan"}},
        {"type": "node", "id": 16, "lat": 52.84, "lon": -4.09, "tags": {"place": "farm", "name": "Maes-y-garnedd"}},
        {"type": "way", "id": 17, "center": {"lat": 52.8, "lon": -4.05}, "tags": {"landuse": "forest", "name": "Coed y Brenin"}},
        {"type": "node", "id": 18, "lat": 52.95, "lon": -4.12, "tags": {"natural": "bay", "name": "Tremadog Bay"}},
        {"type": "node", "id": 19, "lat": 52.83, "lon": -3.98, "tags": {"natural": "saddle", "name": "Bwlch Tyddiad"}},
        {"type": "node", "id": 20, "lat": 52.83, "lon": -3.98, "tags": {"natural": "peak", "name": "Moel Ysgyfarnogod", "ele": "623 m"}},
    ]
}


def test_the_query_asks_for_named_peaks_water_rivers_woods_and_farms_with_their_middles():
    q = places_query(52.8, -4.2, 52.9, -4.0)
    for want in ['natural"~"^(peak|hill|bay|cape|saddle|valley)$"', 'natural"="water"', 'waterway"="river"', 'landuse"="forest"', "out center"]:
        assert want in q, want


def test_named_features_come_out_as_places_of_their_own_kinds_at_their_middles():
    snap = normalise_places(FEATURES, fake_to_bng, "2026-12-20")
    got = {p["name"]: p for p in snap["places"]}
    assert got["Rhinog Fawr"]["place"] == "peak" and got["Rhinog Fawr"]["ele"] == 720
    assert got["Moel Ysgyfarnogod"]["ele"] == 623
    assert "ele" not in got["Ynys Gifftan"]
    assert got["Llyn Cwm Bychan"]["place"] == "water" and got["Llyn Tegid"]["place"] == "water"
    assert got["Llyn Cwm Bychan"]["point"] == [round(258100 + 0.05 * 1000, 2), round(331250 + 0.02 * 1000, 2)]
    assert got["Afon Artro"]["place"] == "river"
    assert got["Ynys Gifftan"]["place"] == "island"
    assert got["Maes-y-garnedd"]["place"] == "farm"
    assert got["Coed y Brenin"]["place"] == "wood"
    assert got["Tremadog Bay"]["place"] == "bay"
    assert got["Bwlch Tyddiad"]["place"] == "pass"
    assert len(snap["places"]) == 10  # (the nameless peak left out)


def test_every_point_to_convert_includes_the_middles_of_lakes_rivers_and_woods():
    from ardudwy_pipeline.places import lonlats_of

    got = lonlats_of(FEATURES)
    assert (-4.05, 52.87) in got and (-3.6, 52.9) in got and (-4.0, 52.86) in got
    snap = normalise_places(FEATURES, {p: fake_to_bng(*p) for p in got}.__getitem__ and (lambda lon, lat: fake_to_bng(lon, lat)), "x")
    assert len(snap["places"]) == 10
