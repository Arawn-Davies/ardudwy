import pytest
from types import SimpleNamespace

from ardudwy_pipeline.railway import build_railway, chain, chain_with_loops, normalise_railway, railway_query

# detailed tiles over everything these tests draw (E 900-2200, N 1400-2600)
CFG = SimpleNamespace(beside=(), joined=(), origin_e=1000, origin_n=2000, tile_size=256, areas=((900, 1400, 2200, 2600),), bounds_e=(900, 2200), bounds_n=(1400, 2600))


def test_the_query_asks_for_the_line_its_stations_platforms_and_crossings():
    q = railway_query(52.8, -4.2, 52.9, -4.0)
    for want in ('way["railway"="rail"]', '"station|halt"', '"platform"', "level_crossing", "out geom"):
        assert want in q


def test_pieces_of_line_join_end_to_end_whichever_way_round_they_were_drawn():
    pieces = [[[2, 0], [3, 0]], [[0, 0], [1, 0], [2, 0]], [[5, 0], [4, 0], [3, 0]]]
    assert chain(pieces) == [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [5, 0]]


RAW = {
    "osm3s": {"timestamp_osm_base": "t"},
    "elements": [
        {"type": "way", "id": 2, "tags": {"railway": "rail", "name": "Cambrian Line"}, "geometry": [{"lat": 1, "lon": 1}, {"lat": 2, "lon": 2}]},
        {"type": "way", "id": 1, "tags": {"railway": "rail"}, "geometry": [{"lat": 0, "lon": 0}, {"lat": 1, "lon": 1}]},
        {"type": "node", "id": 9, "lat": 1, "lon": 1, "tags": {"railway": "station", "name": "Harlech"}},
        {"type": "node", "id": 8, "lat": 0.5, "lon": 0.5, "tags": {"railway": "level_crossing"}},
        {"type": "way", "id": 3, "tags": {"railway": "platform"}, "geometry": [{"lat": 1, "lon": 0.9}, {"lat": 1, "lon": 1.1}]},
        {"type": "way", "id": 4, "tags": {"railway": "rail", "service": "siding"}, "geometry": [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 1}]},
    ],
}


def to_bng(lon, lat):
    return (1000 + lon * 100, 2000 + lat * 100)


def test_the_snapshot_keeps_running_lines_stations_platforms_and_crossings_in_bng():
    snap = normalise_railway(RAW, to_bng, "2026-12-13")
    assert snap["crs"] == "EPSG:27700"
    assert [w["id"] for w in snap["rails"]] == [1, 2]  # sidings left out
    assert snap["stations"] == [{"id": 9, "name": "Harlech", "point": [1100.0, 2100.0]}]
    assert snap["crossings"] == [[1050.0, 2050.0]]
    assert snap["platforms"][0]["points"] == [[1090.0, 2100.0], [1110.0, 2100.0]]


def test_the_world_file_has_one_continuous_line_in_world_metres():
    out = build_railway(normalise_railway(RAW, to_bng, "x"), CFG)
    assert out["line"] == [0.0, 0.0, 100.0, -100.0, 200.0, -200.0]
    assert out["stations"] == [{"name": "Harlech", "x": 100.0, "z": -100.0}]
    assert out["crossings"] == [[50.0, -50.0]]
    assert out["platforms"] == [[90.0, -100.0, 110.0, -100.0]]


def test_stretches_of_line_on_bridges_are_kept_so_trains_cross_them():
    raw = {
        "elements": [
            {"type": "way", "id": 1, "tags": {"railway": "rail"}, "geometry": [{"lat": 0, "lon": 0}, {"lat": 1, "lon": 1}]},
            {"type": "way", "id": 2, "tags": {"railway": "rail", "bridge": "yes"}, "geometry": [{"lat": 1, "lon": 1}, {"lat": 2, "lon": 2}]},
        ]
    }
    snap = normalise_railway(raw, to_bng, "x")
    assert [r.get("bridge", False) for r in snap["rails"]] == [False, True]
    assert build_railway(snap, CFG)["bridges"] == [[100.0, -100.0, 200.0, -200.0]]


def test_stations_off_the_line_are_left_out():
    raw = {
        "elements": [
            {"type": "way", "id": 1, "tags": {"railway": "rail"}, "geometry": [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 10}]},
            {"type": "node", "id": 5, "lat": 0.03, "lon": 5, "tags": {"railway": "station", "name": "On the line"}},
            {"type": "node", "id": 6, "lat": 5, "lon": 5, "tags": {"railway": "station", "name": "Narrow gauge, miles off"}},
            # (another railway's, beside the main line: Fairbourne's miniature railway 59 m off it, the Welsh
            # Highland Heritage Railway's Porthmadog 11 m; every real stop on the Cambrian line is within 6 m)
            {"type": "node", "id": 7, "lat": 0.59, "lon": 8, "tags": {"railway": "station", "name": "Fairbourne (FR)"}},
            {"type": "node", "id": 8, "lat": -0.11, "lon": 2, "tags": {"railway": "station", "name": "Porthmadog (WHHR)"}},
        ]
    }
    out = build_railway(normalise_railway(raw, to_bng, "x"), CFG)
    assert [s["name"] for s in out["stations"]] == ["On the line"]


def test_a_passing_loop_doesnt_end_the_line_and_is_kept():
    # Porthmadog's station loop: two tracks between the same two points, then the line carries on west
    a, b, c, d = [0.0, 0.0], [100.0, 0.0], [200.0, 0.0], [300.0, 0.0]
    line, loops = chain_with_loops([[d, c], [c, [150.0, 5.0], b], [c, [150.0, -5.0], b], [b, a]])
    assert line[0] == d and line[-1] == a
    assert chain([[d, c], [c, [150.0, 5.0], b], [c, [150.0, -5.0], b], [b, a]]) == line
    assert len(loops) == 1 and loops[0][0] in (b, c) and loops[0][-1] in (b, c)
    assert [150.0, 5.0] in line or [150.0, 5.0] in loops[0]
    assert [150.0, -5.0] in line or [150.0, -5.0] in loops[0]


def test_loops_keep_their_track_ref_and_sidings_stay_off_the_line():
    def way(i, tags, pts):
        return {"type": "way", "id": i, "tags": {"railway": "rail", **tags}, "geometry": [{"lat": la, "lon": lo} for la, lo in pts]}

    raw = {
        "elements": [
            way(1, {}, [(0, 0), (0, 1)]),
            way(2, {"railway:track_ref": "Up Loop"}, [(0, 1), (0.0001, 1.5), (0, 2)]),
            way(3, {"railway:track_ref": "Down Loop"}, [(0, 1), (-0.0001, 1.5), (0, 2)]),
            way(4, {}, [(0, 2), (0, 3)]),
            way(5, {"service": "siding"}, [(0, 2.5), (0.001, 3)]),
            way(6, {"service": "yard"}, [(0, 2.6), (0.002, 3)]),
        ]
    }
    snap = normalise_railway(raw, to_bng, "x")
    assert [r.get("ref", "") for r in snap["rails"]] == ["", "Up Loop", "Down Loop", ""]
    out = build_railway(snap, CFG)
    assert len(out["loops"]) == 1 and out["loops"][0]["ref"] in ("Up Loop", "Down Loop")
    assert len(out["loops"][0]["points"]) == 6
    assert len(out["sidings"]) == 1  # (the siding: not the yard)
    assert len(out["line"]) // 2 == 5  # (the through route: 0, 1, the loop's middle, 2, 3)


def test_stations_beyond_the_detailed_tiles_are_left_out():
    # the line runs on past the map's end (over Barmouth Bridge, towards Llwyngwril): its stations there aren't
    # stops in the game, whose trains turn at the last station on the map
    near = SimpleNamespace(beside=(), joined=(), origin_e=1000, origin_n=2000, tile_size=256, areas=((900, 1900, 1500, 2100),), bounds_e=(900, 1500), bounds_n=(1900, 2100))
    raw = {
        "elements": [
            {"type": "way", "id": 1, "tags": {"railway": "rail"}, "geometry": [{"lat": 0, "lon": 0}, {"lat": 0, "lon": 10}]},
            {"type": "node", "id": 5, "lat": 0.03, "lon": 2, "tags": {"railway": "station", "name": "On the map"}},
            {"type": "node", "id": 6, "lat": 0.03, "lon": 9, "tags": {"railway": "station", "name": "Off the map"}},
        ]
    }
    out = build_railway(normalise_railway(raw, to_bng, "x"), near)
    assert [s["name"] for s in out["stations"]] == ["On the map"]


def test_the_line_runs_on_a_little_past_its_last_stations_on_the_map_and_no_further():
    # trains run at the real speed under the game's quick clock, so miles of line off the map (towards Criccieth,
    # beyond Fairbourne) are hours of a run nobody sees: the line stops RUN_ON past the end stations
    from ardudwy_pipeline.railway import RUN_ON

    wide = SimpleNamespace(beside=(), joined=(), origin_e=1000, origin_n=2000, tile_size=256, areas=((5500, 1400, 26500, 2600),), bounds_e=(5500, 26500), bounds_n=(1400, 2600))
    raw = {
        "elements": [
            # 30 km of line east-west through N 2000 (lon is 100 m: E 1000 to 31000)
            {"type": "way", "id": 1, "tags": {"railway": "rail"}, "geometry": [{"lat": 0, "lon": k} for k in range(0, 301)]},
            {"type": "node", "id": 5, "lat": 0, "lon": 50, "tags": {"railway": "station", "name": "West"}},
            {"type": "node", "id": 6, "lat": 0, "lon": 250, "tags": {"railway": "station", "name": "East"}},
        ]
    }
    out = build_railway(normalise_railway(raw, to_bng, "x"), wide)
    xs = out["line"][0::2]
    assert min(xs) == pytest.approx(5000 - RUN_ON, abs=1) and max(xs) == pytest.approx(25000 + RUN_ON, abs=1)


def test_a_region_with_no_railway_snapshot_gets_no_railway_not_a_failed_build(tmp_path, cfg):
    """A terrain-only region (no OpenStreetMap: the county-scale test region) has no railway snapshot: its railway
    is none, as a region whose snapshot holds no line is."""
    from ardudwy_pipeline.railway import railway_from

    out = railway_from(tmp_path / "osm" / "osm-railway.json", cfg)
    assert out["line"] == [] and out["stations"] == []


def test_disconnected_running_tracks_survive_without_duplicate_edges():
    snap = dict(rails=[{"points": [[1000, 2000], [1100, 2000], [1200, 2000]]},
                       {"points": [[1300, 2100], [1400, 2100]]},
                       {"points": [[1400, 2100], [1300, 2100]]}],
                platforms=[], stations=[], crossings=[])
    result = build_railway(snap, CFG)
    assert result["branches"] == [[300, -100, 400, -100]]


def test_the_line_is_one_that_calls_here_not_the_first_in_the_snapshot():
    """Among many railways the snapshot's first piece can be one that never calls on the map (the Marches': a line at
    Warrington, and no station at Welshpool or Shrewsbury): the line is the one through most of the map's stations."""
    def line(i, lat, *lons):
        return {"type": "way", "id": i, "tags": {"railway": "rail"}, "geometry": [{"lat": lat, "lon": x} for x in lons]}

    def stop(i, lat, lon, name):
        return {"type": "node", "id": i, "lat": lat, "lon": lon, "tags": {"railway": "station", "name": name}}

    raw = {"elements": [
        line(1, 3, 0, 1),
        line(2, 2, 0, 4),
        line(3, 1, 0, 2), line(4, 1, 2, 4),
        stop(10, 2, 1, "One call"), stop(11, 1, 1, "Y Trallwng"), stop(12, 1, 3, "Amwythig"),
    ]}  # fmt: skip
    out = build_railway(normalise_railway(raw, to_bng, "x"), CFG)
    assert [s["name"] for s in out["stations"]] == ["Y Trallwng", "Amwythig"]
